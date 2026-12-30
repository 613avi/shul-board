import { json, bad, requireAuth } from '../../_shared.js';
import { storeMedia, StoreError, MAX_FILE, MAX_PER_SHUL } from '../../_store.js';

const ALLOWED = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image',
  'image/gif': 'image', 'image/svg+xml': 'image', 'application/pdf': 'pdf',
};

// גופנים מזוהים לפי תחילת הקובץ: הדפדפן שולח להם סוג ריק או שונה בכל מערכת
const FONT_NAME = /\.(ttf|otf|woff2?|ttc)$/i;
const FONT_MAGIC = {
  '00010000': 'font/ttf', '74727565': 'font/ttf', '4f54544f': 'font/otf',
  '774f4646': 'font/woff', '774f4632': 'font/woff2',
};
async function fontType(file) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return FONT_MAGIC[[...head].map(b => b.toString(16).padStart(2, '0')).join('')] || '';
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;

  const rows = await env.DB.prepare(
    `SELECT id, filename, content_type, size, kind, created_at, created_by
     FROM media WHERE shul_id = ? ORDER BY created_at DESC`
  ).bind(auth.shul.id).all();

  const items = (rows.results || []).map(r => ({ ...r, url: `/m/${r.id}` }));
  const used = items.reduce((s, r) => s + r.size, 0);

  return json({ ok: true, items, quota: { used, limit: MAX_PER_SHUL, maxFile: MAX_FILE } });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  const { shul, session } = auth;

  let form;
  try { form = await request.formData(); } catch { return bad('לא התקבל קובץ'); }

  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('לא התקבל קובץ');

  let type = file.type || 'application/octet-stream';
  let kind = ALLOWED[type];
  if (!kind && FONT_NAME.test(file.name || '')) {
    type = await fontType(file);
    if (!type) return bad('זה לא קובץ גופן תקין. מתאימים: TTF, OTF, WOFF או WOFF2 (לא אוסף TTC)', 415);
    kind = 'font';
  }
  if (!kind) return bad(`סוג קובץ לא נתמך: ${type}. מותר: תמונות, PDF וגופנים`, 415);
  // בודקים את הגודל לפני שקוראים את הקובץ לזיכרון
  if (file.size > MAX_FILE) {
    return bad(`הקובץ גדול מדי (${(file.size / 1048576).toFixed(1)}MB). המקסימום הוא 5MB`, 413);
  }
  try {
    const item = await storeMedia(env, {
      shul, gabbai: session.gabbai, filename: file.name || 'file', type, kind, bytes: await file.arrayBuffer(), request,
    });
    return json({ ok: true, item }, { status: 201 });
  } catch (e) {
    if (e instanceof StoreError) return bad(e.message, e.status);
    throw e;
  }
}
