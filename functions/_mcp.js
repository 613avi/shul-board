// גישה של עוזרי AI ללוח: קודי חיבור, והיסטוריה לביטול שינויים.
//
// הקוד מוצג לגבאי פעם אחת; במסד נשמר רק ה-SHA-256 שלו, כמו אסימוני השחזור. קוד
// נותן גישה לתוכן הלוח בלבד — לא לסיסמה, לגבאים, לשיוך Google או לקודים אחרים.
// הטבלאות נוצרות בעצלות, כדי שפריסה לא תדרוש הרצת סכימה.

import { now, uuid } from './_shared.js';

export const MAX_TOKENS = 10;
const HISTORY_KEEP = 30;

export async function ensureMcpTables(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS mcp_tokens (
      id TEXT PRIMARY KEY, shul_id TEXT NOT NULL, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
      created_by TEXT, created_at INTEGER NOT NULL, last_used INTEGER)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS mcp_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, shul_id TEXT NOT NULL, section TEXT NOT NULL,
      before TEXT NOT NULL, summary TEXT, who TEXT, created_at INTEGER NOT NULL)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_mcp_history ON mcp_history(shul_id, id DESC)'),
  ]);
}

const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const hashToken = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));

export async function createToken(env, { shulId, name, gabbai }) {
  const token = `sbm_${hex(crypto.getRandomValues(new Uint8Array(32)))}`;
  const row = { id: uuid(), name, created_by: gabbai, created_at: now(), last_used: null };
  await env.DB.prepare(
    'INSERT INTO mcp_tokens (id, shul_id, name, hash, created_by, created_at) VALUES (?,?,?,?,?,?)'
  ).bind(row.id, shulId, name, await hashToken(token), gabbai, row.created_at).run();
  return { token, row };
}

export async function listTokens(env, shulId) {
  const r = await env.DB.prepare(
    'SELECT id, name, created_by, created_at, last_used FROM mcp_tokens WHERE shul_id = ? ORDER BY created_at DESC'
  ).bind(shulId).all();
  return r.results || [];
}

// שינוי סיסמה מנתק את כולם, וגם את העוזרים שחוברו
export async function revokeAllTokens(env, shulId) {
  await env.DB.prepare('DELETE FROM mcp_tokens WHERE shul_id = ?').bind(shulId).run().catch(() => {});
}

export async function readMcpToken(env, token) {
  if (!/^sbm_[0-9a-f]{64}$/.test(String(token || ''))) return null;
  const row = await env.DB.prepare(
    `SELECT t.id AS token_id, t.name AS token_name, t.last_used, s.* FROM mcp_tokens t
     JOIN shuls s ON s.id = t.shul_id WHERE t.hash = ?`
  ).bind(await hashToken(token)).first().catch(() => null);
  if (!row || row.status !== 'active') return null;
  // שעה בין עדכונים — לא כתיבה למסד על כל בקשה
  if (!row.last_used || now() - row.last_used > 3600_000) {
    await env.DB.prepare('UPDATE mcp_tokens SET last_used = ? WHERE id = ?').bind(now(), row.token_id).run().catch(() => {});
  }
  return { shul: { id: row.id, slug: row.slug, name: row.name }, who: `AI · ${row.token_name}` };
}

// ---------- היסטוריה ----------
export async function remember(env, { shulId, section, before, summary, who }) {
  await env.DB.prepare(
    'INSERT INTO mcp_history (shul_id, section, before, summary, who, created_at) VALUES (?,?,?,?,?,?)'
  ).bind(shulId, section, JSON.stringify(before), summary || '', who, now()).run();
  await env.DB.prepare(
    `DELETE FROM mcp_history WHERE shul_id = ?1 AND id NOT IN
       (SELECT id FROM mcp_history WHERE shul_id = ?1 ORDER BY id DESC LIMIT ${HISTORY_KEEP})`
  ).bind(shulId).run();
}

export async function history(env, shulId) {
  const r = await env.DB.prepare(
    'SELECT id, section, summary, who, created_at FROM mcp_history WHERE shul_id = ? ORDER BY id DESC'
  ).bind(shulId).all();
  return r.results || [];
}

export async function historyEntry(env, shulId, id) {
  return env.DB.prepare(
    id ? 'SELECT * FROM mcp_history WHERE shul_id = ? AND id = ?' : 'SELECT * FROM mcp_history WHERE shul_id = ? ORDER BY id DESC LIMIT 1'
  ).bind(...(id ? [shulId, id] : [shulId])).first();
}
export const forget = (env, shulId, id) =>
  env.DB.prepare('DELETE FROM mcp_history WHERE shul_id = ? AND id = ?').bind(shulId, id).run();
