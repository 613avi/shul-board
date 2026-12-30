import { json, bad, requireAuth, SECTIONS, DEFAULTS } from '../../_shared.js';
import { normalize } from '../../_migrations.js';
import { saveSection, StoreError } from '../../_store.js';

// קריאה/כתיבה של מקטע הגדרות אחד של בית הכנסת המחובר.

export async function onRequestGet({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  const section = String(params.section);
  if (!SECTIONS.includes(section)) return bad('מקטע לא מוכר', 404);

  const row = await env.DB.prepare(
    'SELECT json, updated_at, updated_by FROM settings WHERE shul_id = ? AND section = ?'
  ).bind(auth.shul.id, section).first();

  return json({
    ok: true,
    section,
    data: normalize(section, row ? JSON.parse(row.json) : DEFAULTS[section]),
    updatedAt: row?.updated_at ?? null,
    updatedBy: row?.updated_by ?? null,
  });
}

export async function onRequestPut({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  const { shul, session } = auth;

  const section = String(params.section);
  if (!SECTIONS.includes(section)) return bad('מקטע לא מוכר', 404);

  let data;
  try { data = await request.json(); } catch { return bad('JSON לא תקין'); }
  if (data === null || typeof data !== 'object') return bad('המקטע חייב להיות אובייקט');
  try {
    const { updatedAt } = await saveSection(env, { shul, gabbai: session.gabbai, section, data, request });
    return json({ ok: true, section, updatedAt, updatedBy: session.gabbai });
  } catch (e) {
    if (e instanceof StoreError) return bad(e.message, e.status);
    throw e;
  }
}
