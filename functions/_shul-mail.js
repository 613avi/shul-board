// תיבת המייל של בית הכנסת: כל בית כנסת שולח מהכתובת שלו, עם סיסמת אפליקציה.
// (המיילים של המערכת עצמה, כמו שחזור סיסמה, יוצאים ב-_mail.js ולא מכאן.)
//
// הסיסמה נשמרת מוצפנת ב-AES-GCM, במפתח שנגזר מהסוד MAIL_KEY שיושב רק ב-Pages ולא
// במסד. מזהה בית הכנסת, השרת והמשתמש חתומים יחד איתה, כך שאי אפשר להפנות סיסמה
// שמורה לשרת אחר. היא לא חוזרת לדפדפן, לא חלק ממקטעי הלוח, ולכן גם לא זמינה לעוזרי AI.
// בלי MAIL_KEY התכונה כולה כבויה.

import { now, isEmail } from './_shared.js';

export const MAX_RECIPIENTS = 5;
export const DAILY_SENDS = 20;       // הודעות ביממה לבית כנסת, כולל מיילי ניסיון
export const CONNECT_TRIES = 10;     // ניסיונות חיבור בשעה — שלא נשמש לניחוש סיסמאות

export const mailAvailable = (env) => String(env.MAIL_KEY || '').length >= 32;

export async function ensureMailTable(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS shul_mail (
    shul_id TEXT PRIMARY KEY, host TEXT NOT NULL, port INTEGER NOT NULL,
    username TEXT NOT NULL, email TEXT NOT NULL, from_name TEXT,
    recipients TEXT NOT NULL DEFAULT '[]', secret TEXT NOT NULL,
    created_by TEXT, created_at INTEGER NOT NULL, last_sent INTEGER)`).run();
}

const enc = new TextEncoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function keyOf(env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`shul-mail:${env.MAIL_KEY}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const boundTo = (c) => enc.encode(JSON.stringify([c.shul_id, c.host, Number(c.port), c.username]));

export async function seal(env, conn, password) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: boundTo(conn) }, await keyOf(env), enc.encode(password));
  return `${toB64(iv)}.${toB64(data)}`;
}
export async function unseal(env, conn) {
  const [iv, data] = conn.secret.split('.').map(fromB64);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: boundTo(conn) }, await keyOf(env), data));
}

export const getConnection = (env, shulId) =>
  env.DB.prepare('SELECT * FROM shul_mail WHERE shul_id = ?').bind(shulId).first();

const safeJson = (s) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; } };
// מה שהממשק מקבל. בלי secret.
export const publicConnection = (c) => c && ({
  email: c.email, host: c.host, port: c.port, fromName: c.from_name || '', recipients: safeJson(c.recipients),
  createdBy: c.created_by, createdAt: c.created_at, lastSent: c.last_sent,
});
export const recipientsOf = (c) => safeJson(c.recipients);

// כתובת שנכנסת כמו שהיא לפקודות SMTP — רק תווים רגילים, בלי רווחים, סוגריים או מירכאות
export const isPlainEmail = (v) => isEmail(v) && /^[A-Za-z0-9._%+\-=&'*!#$?^`{|}~/]+@[A-Za-z0-9.-]+$/.test(v) && v.length <= 254;
export const isHost = (h) => h.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(h);

export async function countRecent(env, shulId, actions, ms) {
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM audit WHERE shul_id = ? AND created_at > ? AND action IN (${actions.map(() => '?').join(',')})`
  ).bind(shulId, now() - ms, ...actions).first();
  return r?.n || 0;
}

// ---------- טקסט → HTML ----------
// הגבאי עורך טקסט פשוט, ומה שהוא רואה הוא מה שנשלח. שורה של "תפילה: 16:20" הופכת
// לשורת טבלה, והשורה הראשונה לכותרת.
const esc = (s) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function textToHtml(text) {
  const rtl = /[א-ת]/.test(text), side = rtl ? 'right' : 'left', other = rtl ? 'left' : 'right';
  const out = [];
  let rows = [];
  const flush = () => { if (rows.length) out.push(`<table role="presentation" dir="${rtl ? 'rtl' : 'ltr'}" cellspacing="0" cellpadding="0" style="width:100%;max-width:420px;border-collapse:collapse">${rows.join('')}</table>`); rows = []; };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim(), m = line.match(/^(.+?):\s+(\d{1,2}:\d{2}(?:\s?[AP]M)?)$/i);
    if (m && i) {
      rows.push(`<tr><td style="padding:6px 0;border-bottom:1px solid #e5e5e5;text-align:${side}">${esc(m[1])}</td><td style="padding:6px 0;border-bottom:1px solid #e5e5e5;text-align:${other};font-weight:bold;white-space:nowrap" dir="ltr">${esc(m[2])}</td></tr>`);
      return;
    }
    flush();
    if (!line) out.push('<div style="height:14px"></div>');
    else out.push(i ? `<div>${esc(line)}</div>` : `<div style="font-size:20px;font-weight:bold;margin-bottom:8px">${esc(line)}</div>`);
  });
  flush();
  return `<!DOCTYPE html><html><body style="margin:0"><div dir="${rtl ? 'rtl' : 'ltr'}" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a1a1a;padding:16px;text-align:${side}">${out.join('\n')}</div></body></html>`;
}

// ---------- הודעות שגיאה לגבאי ----------
export function mailErrorText(e, host) {
  const gmail = host === 'smtp.gmail.com';
  if (e.kind === 'auth') {
    if (e.code === 454 || e.code === 421) return 'שרת המייל דוחה כרגע התחברויות. נסו שוב בעוד כמה דקות';
    return gmail
      ? 'Google לא קיבלה את הכתובת או את סיסמת האפליקציה. בדקו שהאימות הדו-שלבי פעיל ושהסיסמה היא סיסמת אפליקציה, לא הסיסמה הרגילה של החשבון'
      : 'שרת המייל לא קיבל את שם המשתמש או הסיסמה';
  }
  if (e.kind === 'recipient') return 'שרת המייל לא קיבל את כתובת הנמען';
  if (e.kind === 'sender') return 'שרת המייל לא מאפשר לשלוח מהכתובת הזאת';
  if (e.kind === 'refused') return 'שרת המייל סירב לשלוח את ההודעה. ייתכן שהתיבה הגיעה למכסה היומית שלה';
  return 'לא הצלחנו להתחבר לשרת המייל. בדקו את שם השרת ואת הפורט ונסו שוב';
}
