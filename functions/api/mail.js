import { connect } from 'cloudflare:sockets';
import { json, bad, now, requireAuth, logAudit } from '../_shared.js';
import { openSmtp, buildMessage, SmtpError } from '../_smtp.js';
import {
  mailAvailable, ensureMailTable, getConnection, publicConnection, recipientsOf, seal, unseal, isPlainEmail, isHost,
  countRecent, textToHtml, mailErrorText, MAX_RECIPIENTS, DAILY_SENDS, CONNECT_TRIES,
} from '../_shul-mail.js';

// שליחה מתיבת המייל של בית הכנסת. שולחים רק לכתובות שהגבאי שמר מראש ורק בלחיצה שלו.

const DAY = 86_400_000;
const str = (v, max) => String(v ?? '').trim().slice(0, max);

async function gate(request, env) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth;
  if (!mailAvailable(env)) return { error: bad('שליחת מייל לא זמינה כרגע', 503) };
  await ensureMailTable(env);
  return auth;
}
const readBody = (request) => request.json().catch(() => null);

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth.error;
  if (!mailAvailable(env)) return json({ ok: true, available: false, connection: null });
  await ensureMailTable(env);
  return json({ ok: true, available: true, connection: publicConnection(await getConnection(env, auth.shul.id)), maxRecipients: MAX_RECIPIENTS });
}

// חיבור תיבה. מתחברים לשרת לפני השמירה, כך שנשמר רק חיבור שעובד.
export async function onRequestPut({ request, env }) {
  const auth = await gate(request, env);
  if (auth.error) return auth.error;
  const { shul, session } = auth;
  const body = await readBody(request);
  if (!body) return bad('בקשה לא תקינה');

  const gmail = body.provider !== 'other';
  const email = str(body.email, 254);
  if (!isPlainEmail(email)) return bad('כתובת המייל לא תקינה');
  const conn = {
    shul_id: shul.id, email,
    host: gmail ? 'smtp.gmail.com' : str(body.host, 253).toLowerCase(),
    port: gmail ? 465 : Number(body.port),
    username: (gmail ? '' : str(body.username, 254)) || email,
  };
  if (!isHost(conn.host)) return bad('שם השרת לא תקין. לדוגמה: smtp.example.com');
  if (![465, 587].includes(conn.port)) return bad('הפורט חייב להיות 465 או 587');
  // Google מציגה את סיסמת האפליקציה ברווחים, ורבים מעתיקים אותה איתם
  const password = gmail ? String(body.password || '').replace(/\s+/g, '') : String(body.password || '');
  if (!password || password.length > 500 || /[\r\n\0]/.test(password)) return bad('חסרה סיסמת אפליקציה');

  if (await countRecent(env, shul.id, ['mail-connect', 'mail-connect-fail'], 3_600_000) >= CONNECT_TRIES) {
    return bad('יותר מדי ניסיונות חיבור. נסו שוב בעוד שעה', 429);
  }
  const log = (action) => logAudit(env, { shulId: shul.id, gabbai: session.gabbai, action, detail: email, request });
  try {
    const smtp = await openSmtp(connect, { ...conn, password });
    await smtp.quit();
  } catch (e) {
    if (!(e instanceof SmtpError)) throw e;
    console.warn(e.message);
    await log('mail-connect-fail');
    return bad(mailErrorText(e, conn.host));
  }

  await env.DB.prepare(
    `INSERT INTO shul_mail (shul_id, host, port, username, email, from_name, secret, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(shul_id) DO UPDATE SET host = excluded.host, port = excluded.port, username = excluded.username,
       email = excluded.email, from_name = excluded.from_name, secret = excluded.secret,
       created_by = excluded.created_by, created_at = excluded.created_at`
  ).bind(shul.id, conn.host, conn.port, conn.username, email, str(body.fromName, 80) || shul.name,
    await seal(env, conn, password), session.gabbai, now()).run();
  await log('mail-connect');
  return json({ ok: true, connection: publicConnection(await getConnection(env, shul.id)) });
}

// הכתובות שאליהן שולחים
export async function onRequestPatch({ request, env }) {
  const auth = await gate(request, env);
  if (auth.error) return auth.error;
  const body = await readBody(request);
  if (!Array.isArray(body?.recipients)) return bad('בקשה לא תקינה');
  const list = [...new Set(body.recipients.map(r => str(r, 254)).filter(Boolean))];
  if (list.length > MAX_RECIPIENTS) return bad(`אפשר לשמור עד ${MAX_RECIPIENTS} כתובות. לקהילה שלמה השתמשו בכתובת של קבוצה`);
  const wrong = list.find(r => !isPlainEmail(r));
  if (wrong) return bad(`הכתובת לא תקינה: ${wrong}`);
  const res = await env.DB.prepare('UPDATE shul_mail SET recipients = ? WHERE shul_id = ?').bind(JSON.stringify(list), auth.shul.id).run();
  if (!res.meta?.changes) return bad('קודם מחברים תיבת מייל', 409);
  return json({ ok: true, recipients: list });
}

// { test: true } — מייל ניסיון לתיבה עצמה; { subject, text } — לכתובות השמורות
export async function onRequestPost({ request, env }) {
  const auth = await gate(request, env);
  if (auth.error) return auth.error;
  const { shul, session } = auth;
  const body = await readBody(request);
  if (!body) return bad('בקשה לא תקינה');
  const conn = await getConnection(env, shul.id);
  if (!conn) return bad('קודם מחברים תיבת מייל', 409);

  const test = body.test === true;
  const to = test ? [conn.email] : recipientsOf(conn);
  const subject = test ? 'מייל ניסיון מלוח בית הכנסת' : str(body.subject, 200);
  const text = test
    ? `החיבור עובד\n\nהמייל הזה נשלח מהלוח של ${shul.name}. אם הוא הגיע אליכם, אפשר לשלוח מכאן את זמני השבת.`
    : String(body.text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!to.length) return bad('הוסיפו כתובת אחת לפחות ושמרו אותה');
  if (!subject) return bad('חסר נושא');
  if (!text) return bad('ההודעה ריקה');
  if (text.length > 20_000) return bad('ההודעה ארוכה מדי', 413);
  if (await countRecent(env, shul.id, ['mail-send', 'mail-test'], DAY) >= DAILY_SENDS) {
    return bad(`אפשר לשלוח עד ${DAILY_SENDS} הודעות ביממה`, 429);
  }

  let password;
  try { password = await unseal(env, conn); } catch { return bad('צריך לחבר את תיבת המייל מחדש', 409); }

  const sent = [], failed = [];
  try {
    const smtp = await openSmtp(connect, { ...conn, password });
    const html = textToHtml(text);
    // נמען אחד בכל הודעה: כתובת אחת לא רואה את האחרות, וכישלון באחת לא עוצר את השאר
    for (const addr of to) {
      try {
        await smtp.send(conn.email, addr, buildMessage({ from: conn.email, fromName: conn.from_name, to: addr, subject, text, html }));
        sent.push(addr);
      } catch (e) {
        console.warn(e.message);
        failed.push({ to: addr, error: mailErrorText(e, conn.host) });
        if (e.kind === 'connect') break;
      }
    }
    await smtp.quit();
  } catch (e) {
    if (!(e instanceof SmtpError)) throw e;
    console.warn(e.message);
    return bad(mailErrorText(e, conn.host), 502);
  }
  if (!sent.length) return bad(failed[0].error, 502);

  await logAudit(env, { shulId: shul.id, gabbai: session.gabbai, action: test ? 'mail-test' : 'mail-send', detail: test ? null : `${subject} (${sent.length})`, request });
  if (!test) await env.DB.prepare('UPDATE shul_mail SET last_sent = ? WHERE shul_id = ?').bind(now(), shul.id).run();
  return json({ ok: true, sent, failed });
}

export async function onRequestDelete({ request, env }) {
  const auth = await gate(request, env);
  if (auth.error) return auth.error;
  await env.DB.prepare('DELETE FROM shul_mail WHERE shul_id = ?').bind(auth.shul.id).run();
  await logAudit(env, { shulId: auth.shul.id, gabbai: auth.session.gabbai, action: 'mail-disconnect', detail: null, request });
  return json({ ok: true });
}
