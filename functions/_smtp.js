// לקוח SMTP קטן מעל cloudflare:sockets — לשליחה מתיבת המייל של בית הכנסת עצמו.
// פורט 25 חסום ב-Workers; 465 (TLS מההתחלה) ו-587 (STARTTLS) פתוחים.
// connect מועבר מבחוץ, כדי שאפשר יהיה להריץ את המודול מול שרת בדיקה ב-Node.

const enc = new TextEncoder(), dec = new TextDecoder();

export const b64 = (v) => {
  const bytes = typeof v === 'string' ? enc.encode(v) : v;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

// code — קוד התשובה של השרת (0 = לא הייתה תשובה). kind קובע מה מציגים לגבאי.
export class SmtpError extends Error {
  constructor(kind, code = 0, detail = '') {
    super(`smtp ${kind} ${code}: ${detail.slice(0, 200)}`);
    this.kind = kind; this.code = code;
  }
}

const TIMEOUT = 15_000;
function inTime(promise) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, no) => { t = setTimeout(() => no(new SmtpError('connect', 0, 'timeout')), TIMEOUT); }),
  ]).finally(() => clearTimeout(t));
}

export async function openSmtp(connect, { host, port, username, password }) {
  let socket, reader, writer, buf = '';
  const attach = (s) => { socket = s; reader = s.readable.getReader(); writer = s.writable.getWriter(); buf = ''; };

  // תשובה יכולה להתפרס על כמה שורות (250-...) ומסתיימת בשורה עם רווח אחרי הקוד
  async function reply() {
    for (;;) {
      const m = buf.match(/^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/);
      if (m) { buf = buf.slice(m[0].length); return { code: Number(m[1]), text: m[0] }; }
      const { value, done } = await inTime(reader.read());
      if (done) throw new SmtpError('connect', 0, 'closed');
      buf += dec.decode(value, { stream: true });
      if (buf.length > 65_536) throw new SmtpError('protocol', 0, 'reply too long');
    }
  }
  async function cmd(line, ok, kind = 'protocol') {
    await inTime(writer.write(enc.encode(`${line}\r\n`)));
    const r = await reply();
    if (!ok.includes(r.code)) throw new SmtpError(kind, r.code, r.text);
    return r;
  }
  const close = async () => { try { await socket.close(); } catch { /* כבר נסגר */ } };

  try {
    attach(connect({ hostname: host, port }, { secureTransport: port === 465 ? 'on' : 'starttls', allowHalfOpen: false }));
    const hi = await reply();
    if (hi.code !== 220) throw new SmtpError('connect', hi.code, hi.text);
    let caps = await cmd('EHLO shul-board.pages.dev', [250]);
    if (port !== 465) {
      // בלי STARTTLS לא ממשיכים: הסיסמה לעולם לא נשלחת בלי הצפנה
      await cmd('STARTTLS', [220], 'connect');
      reader.releaseLock(); writer.releaseLock();
      attach(socket.startTls());
      caps = await cmd('EHLO shul-board.pages.dev', [250]);
    }
    if (/^250[- ]AUTH\b.*\bPLAIN\b/im.test(caps.text)) {
      await cmd(`AUTH PLAIN ${b64(`\0${username}\0${password}`)}`, [235], 'auth');
    } else {
      await cmd('AUTH LOGIN', [334], 'auth');
      await cmd(b64(username), [334], 'auth');
      await cmd(b64(password), [235], 'auth');
    }
  } catch (e) {
    if (socket) await close();
    throw e instanceof SmtpError ? e : new SmtpError('connect', 0, String(e?.message || e));
  }

  return {
    async send(from, to, message) {
      try {
        await cmd(`MAIL FROM:<${from}>`, [250], 'sender');
        await cmd(`RCPT TO:<${to}>`, [250, 251], 'recipient');
        await cmd('DATA', [354], 'refused');
        await cmd(`${message}\r\n.`, [250], 'refused');
      } catch (e) {
        if (!(e instanceof SmtpError)) throw new SmtpError('connect', 0, String(e?.message || e));
        // מנקים את ההודעה שנדחתה, כדי שהנמען הבא באותו חיבור לא ייפגע
        if (e.code) await cmd('RSET', [250]).catch(() => {});
        throw e;
      }
    },
    async quit() { await cmd('QUIT', [221]).catch(() => {}); await close(); },
  };
}

// ---------- בניית ההודעה ----------
const oneLine = (s) => String(s || '').replace(/[\r\n\t\0]+/g, ' ').trim();
const fold = (s) => s.replace(/.{76}(?=.)/g, '$&\r\n');

// RFC 2047: מילה מקודדת עד 75 תווים, ובלי לחתוך תו עברי באמצע
export function encodeHeader(value) {
  const text = oneLine(value);
  if (/^[\x20-\x7e]*$/.test(text) && !text.includes('=?')) return text;
  const words = [];
  let cur = '';
  for (const ch of text) {
    if (enc.encode(cur + ch).length > 42) { words.push(cur); cur = ''; }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map(w => `=?UTF-8?B?${b64(w)}?=`).join('\r\n ');
}

export function buildMessage({ from, fromName, to, subject, text, html, date = new Date() }) {
  const id = crypto.randomUUID(), boundary = `sb-${id}`;
  const name = oneLine(fromName);
  const shown = /^[\x20-\x7e]*$/.test(name) ? `"${name.replace(/["\\]/g, '')}"` : encodeHeader(name);
  const part = (type, body) => [
    `--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', fold(b64(body)),
  ].join('\r\n');
  return [
    `From: ${name ? `${shown} ` : ''}<${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '', part('text/plain', text.replace(/\r?\n/g, '\r\n')), part('text/html', html), `--${boundary}--`,
  ].join('\r\n');
}
