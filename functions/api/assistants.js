import { json, bad, requireAuth, logAudit } from '../_shared.js';
import { saveSection, StoreError } from '../_store.js';
import {
  ensureMcpTables, createToken, listTokens, history, historyEntry, forget, MAX_TOKENS,
} from '../_mcp.js';

// חיבור עוזרי AI מממשק הניהול: יצירת קוד, ביטול קוד, ורשימת השינויים שלהם עם שחזור.

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  await ensureMcpTables(env);
  return json({ ok: true, tokens: await listTokens(env, auth.shul.id), history: await history(env, auth.shul.id) });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  const { shul, session } = auth;
  let body;
  try { body = await request.json(); } catch { return bad('בקשה לא תקינה'); }
  await ensureMcpTables(env);

  if (body.restore) {
    const entry = await historyEntry(env, shul.id, Number(body.restore));
    if (!entry) return bad('השינוי לא נמצא', 404);
    try {
      await saveSection(env, { shul, gabbai: session.gabbai, section: entry.section, data: JSON.parse(entry.before), request, action: 'ai-undo' });
    } catch (e) { if (e instanceof StoreError) return bad(e.message, e.status); throw e; }
    await forget(env, shul.id, entry.id);
    return json({ ok: true });
  }

  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) return bad('תנו שם לחיבור, למשל "Claude שלי"');
  if ((await listTokens(env, shul.id)).length >= MAX_TOKENS) return bad(`אפשר לחבר עד ${MAX_TOKENS} עוזרים. נתקו אחד ונסו שוב`);
  const { token, row } = await createToken(env, { shulId: shul.id, name, gabbai: session.gabbai });
  await logAudit(env, { shulId: shul.id, gabbai: session.gabbai, action: 'ai-connect', detail: name, request });
  const url = `${new URL(request.url).origin}/api/mcp`;
  return json({ ok: true, token, row, url, urlWithToken: `${url}/${token}` }, { status: 201 });
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  await ensureMcpTables(env);
  const id = new URL(request.url).searchParams.get('id') || '';
  const res = await env.DB.prepare('DELETE FROM mcp_tokens WHERE id = ? AND shul_id = ?').bind(id, auth.shul.id).run();
  if (!res.meta?.changes) return bad('החיבור לא נמצא', 404);
  await logAudit(env, { shulId: auth.shul.id, gabbai: auth.session.gabbai, action: 'ai-disconnect', detail: null, request });
  return json({ ok: true });
}
