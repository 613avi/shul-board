// כתיבה של תוכן בית הכנסת — משותפת לממשק הניהול (הדפדפן) ולשרת ה-MCP,
// כדי ששניהם יעברו בדיוק את אותם ניקוי, מגבלות ויומן.

import { now, uuid, logAudit, SECTIONS, DEFAULTS } from './_shared.js';
import { prepareForSave, upgradeAll } from './_migrations.js';

export class StoreError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// ---------- מקטעי ההגדרות ----------
export async function loadSections(env, shulId) {
  const rows = await env.DB.prepare(
    'SELECT section, json, updated_at, updated_by FROM settings WHERE shul_id = ?'
  ).bind(shulId).all();
  const raw = {}, meta = {};
  for (const section of SECTIONS) {
    const row = (rows.results || []).find(r => r.section === section);
    try { raw[section] = row ? JSON.parse(row.json) : DEFAULTS[section]; }
    catch { raw[section] = DEFAULTS[section]; }
    meta[section] = row ? { updatedAt: row.updated_at, updatedBy: row.updated_by } : null;
  }
  return { data: upgradeAll(raw), meta };
}

export async function saveSection(env, { shul, gabbai, section, data, request, action = 'save' }) {
  if (!SECTIONS.includes(section)) throw new StoreError('מקטע לא מוכר', 404);
  if (data === null || typeof data !== 'object') throw new StoreError('המקטע חייב להיות אובייקט');
  // מנקים וחותמים גרסה לפני הכתיבה — למסד נכנס רק מבנה שהצג יודע לקרוא
  const clean = prepareForSave(section, data);
  const text = JSON.stringify(clean);
  if (text.length > 1_000_000) throw new StoreError('המקטע גדול מדי (מעל 1MB)', 413);

  const t = now();
  await env.DB.prepare(
    `INSERT INTO settings (shul_id, section, json, updated_at, updated_by)
     VALUES (?,?,?,?,?)
     ON CONFLICT(shul_id, section) DO UPDATE SET
       json = excluded.json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).bind(shul.id, section, text, t, gabbai).run();

  // שם בית הכנסת מוצג בעמוד הבית — משכפלים אותו לטבלת shuls
  if (section === 'config' && typeof clean.synagogueName === 'string' && clean.synagogueName.trim()) {
    await env.DB.prepare('UPDATE shuls SET name = ?, updated_at = ? WHERE id = ?')
      .bind(clean.synagogueName.trim(), t, shul.id).run();
  }
  await logAudit(env, { shulId: shul.id, gabbai, action, detail: section, request });
  return { data: clean, updatedAt: t };
}

// ---------- קבצים ----------
// אחסון הבייטים ב-KV (הפלטפורמה נשארת במסלול החינמי — בלי R2, בלי כרטיס אשראי).
// KV מגביל ערך ל-25MB; אנחנו מגבילים ל-5MB לקובץ ו-60MB לבית כנסת.
export const MAX_FILE = 5 * 1024 * 1024;
export const MAX_PER_SHUL = 60 * 1024 * 1024;

export async function storeMedia(env, { shul, gabbai, filename, type, kind, bytes, request }) {
  const size = bytes.byteLength;
  if (size > MAX_FILE) {
    throw new StoreError(`הקובץ גדול מדי (${(size / 1048576).toFixed(1)}MB). המקסימום הוא 5MB`, 413);
  }
  const usedRow = await env.DB.prepare(
    'SELECT COALESCE(SUM(size), 0) AS used FROM media WHERE shul_id = ?'
  ).bind(shul.id).first();
  if ((usedRow?.used || 0) + size > MAX_PER_SHUL) {
    throw new StoreError('חרגתם ממכסת האחסון. מחקו קבצים ישנים ונסו שוב', 413);
  }
  const id = uuid(), blobKey = `m:${shul.id}:${id}`, t = now();
  await env.MEDIA.put(blobKey, bytes, { metadata: { contentType: type, filename, shulId: shul.id } });
  await env.DB.prepare(
    `INSERT INTO media (id, shul_id, blob_key, filename, content_type, size, kind, created_at, created_by)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).bind(id, shul.id, blobKey, filename || 'file', type, size, kind, t, gabbai).run();
  await logAudit(env, { shulId: shul.id, gabbai, action: 'upload', detail: filename, request });
  return { id, filename, content_type: type, size, kind, created_at: t, created_by: gabbai, url: `/m/${id}` };
}
