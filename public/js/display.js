// Smart Zmanim - display logic
// Loads data/*.json, renders a kiosk-style synagogue board (always all-rooms).

(() => {
  const _offline = (() => { try { return window.SHUL_OFFLINE || null; } catch { return null; } })();
  const { HDate, GeoLocation, Zmanim, HebrewCalendar, flags, Locale, gematriya, Location } = window.hebcal;
  // תרגום עם נפילה לאחור: בעברית, ובכל מפתח שאין לו תרגום, מוחזר הטקסט שכבר
  // כתוב כאן. כך מחרוזת חדשה אף פעם לא מופיעה כמפתח חשוף על הצג.
  const T = (key, heb, vars) => (window.SB_I18N?.has(key) ? window.SB_I18N.t(key, vars) : heb);
  const P = window.SB_PRESETS || null;
  const stripNikud = (t) => String(t || '').replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '');
  const FLAG_PARSHA = (flags && flags.PARSHA_HASHAVUA) || 1024;
  const FLAG_CHAG = (flags && flags.CHAG) || 1;

  const hebMonth = (hdate) => {
    try { return Locale.gettext(hdate.getMonthName(), 'he'); }
    catch { return hdate.getMonthName(); }
  };
  const hebDay = (n) => {
    try { return gematriya(Number(n) || 0); }
    catch { return String(n); }
  };
  // שעון בית הכנסת. hebcal ו-Date עובדים בשעון הדפדפן, אז מי שפותח צג של בית כנסת
  // באזור זמן אחר (לוח ההדגמה בניו ג׳רזי, מישראל) ראה זריחה ב-14:10. כל הקוד כאן
  // עובד ב"שעון קיר" מוזז: now() ותוצאות hebcal זזים באותו הפרש, וההשוואות ביניהם
  // נשארות נכונות. בצג שעומד בבית הכנסת עצמו ההפרש הוא אפס.
  let _shift = 0, _shiftAt = 0;
  function tzShift() {
    const t = Date.now();
    if (t - _shiftAt < 10 * 60000) return _shift;
    _shiftAt = t;
    _shift = 0;
    const tz = state.config?.location?.timezone;
    if (!tz) return 0;
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
      const wall = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
      const local = new Date(t);
      const browser = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(),
        local.getHours(), local.getMinutes(), local.getSeconds());
      _shift = Math.round((wall - browser) / 60000) * 60000;
    } catch {}
    return _shift;
  }
  const now = () => new Date(Date.now() + tzShift());
  const shifted = (d) => (d instanceof Date && !isNaN(d) ? new Date(d.getTime() + tzShift()) : d);
  // Zmanim שכל זמן שהוא מחזיר כבר בשעון בית הכנסת
  const zmanimFor = (geo, date, useElevation = false) => {
    const z = new Zmanim(geo, date, useElevation);
    return new Proxy(z, {
      get: (t, k) => (typeof t[k] === 'function' ? (...a) => shifted(t[k](...a)) : t[k]),
    });
  };
  const localDateStr = (d = now()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const makeGeo = (elevation = 0) => {
    const { latitude, longitude, timezone } = state.config.location;
    return new GeoLocation(
      state.config.synagogueName || 'site',
      Number(latitude), Number(longitude),
      elevation,
      timezone || 'Asia/Jerusalem'
    );
  };

  // ארץ ישראל או חוץ לארץ: יום טוב שני, הפרשה כשהן נפרדות, ותן טל ומטר וההלל.
  // הגבאי קובע בניהול; לוח ישן שלא נקבע בו — לפי אזור הזמן.
  const inIsrael = () => {
    const loc = state.config?.location || {};
    if (typeof loc.israel === 'boolean') return loc.israel;
    return !loc.timezone || loc.timezone === 'Asia/Jerusalem';
  };

  // ---------- שיטת החישוב: עתים לבינה או hebcal (ZMAN_CALC ב-presets.js) ----------
  // מעבר לזמני היום, בעתים לבינה גם הדלקת נרות מעוגלת לדקה, וצום מסתיים בארץ ב-4.61°
  // ובחו״ל לפי מנהג העיר. מיגרציה 6 משאירה כל בית כנסת שנרשם לפני השינוי על
  // 'classic', כך שהזמנים בצג שלו לא זזים בלי שביקש.
  const MOLAD = window.SB_MOLAD;
  const { ALOT72, FAST_END_IL, byDeg } = P.ZMAN_CALC;
  const itimMethod = () => state.config?.location?.zmanimMethod !== 'classic';

  // הגובה של בית הכנסת, לשקיעה הנראית בארץ. הניהול שומר אותו עם המיקום; לוח שאין
  // לו (כתובת שהוזנה ידנית) שואל את Open-Meteo פעם אחת ושומר בדפדפן.
  const _elevFetching = new Set();
  function elevation() {
    const loc = state.config?.location || {};
    if (loc.elevation !== '' && loc.elevation != null && Number.isFinite(Number(loc.elevation))) return Number(loc.elevation);
    const lat = Number(loc.latitude), lon = Number(loc.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 0;
    const key = `sb_elev_${lat.toFixed(3)},${lon.toFixed(3)}`;
    try { const v = localStorage.getItem(key); if (v != null && Number.isFinite(Number(v))) return Number(v); } catch {}
    if (!_elevFetching.has(key)) {
      _elevFetching.add(key);
      fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`)
        .then(r => r.json())
        .then(j => {
          const m = Number(j?.elevation?.[0]);
          if (!Number.isFinite(m)) return;
          try { localStorage.setItem(key, String(Math.round(m))); } catch {}
          _zmCache = null;
          lightRefresh();
        })
        .catch(() => {});
    }
    return 0;
  }

  // מנהג העיר מלוח עתים לבינה (presets.js): דקות הדלקת נרות ומעלות סוף הצום
  const cityCustom = () => {
    const loc = state.config?.location || {};
    return (P && P.luachCustom) ? P.luachCustom(Number(loc.latitude), Number(loc.longitude), inIsrael()) : { candle: 18, fast: 7.1 };
  };

  // היום בשיטה שנבחרה (presets.js): z בגובה פני הים (השעות הזמניות והנץ), ו-sunset() —
  // השקיעה שמוצגת, שבעתים לבינה בארץ היא לפי הגובה
  const dayZmanim = (date) => P.ZMAN_CALC.day(state.config?.location, inIsrael(),
    itimMethod() && inIsrael() ? elevation() : 0,
    (elev, useElev) => zmanimFor(makeGeo(elev), date, useElev), tzShift());
  const roundMinute = (d) => new Date(Math.round(d.getTime() / 60000) * 60000);

  const HEB_DOW = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
  const dowName = (i) => T(`display.dow.${i}`, HEB_DOW[i]);
  const uiLang = () => (window.SB_I18N?.lang === 'en' ? 'en' : 'he');
  const uiLocale = () => (uiLang() === 'en' ? 'en-US' : 'he-IL');
  // באנגלית "כ״ו אֱלוּל תשפ״ו" לא אומר כלום; hebcal יודע להחזיר 26th of Elul, 5786
  // שמות החודשים כפי שהגבאי בחר אותם בניהול (בעברית), בהגייה אשכנזית לצג באנגלית
  const MONTH_EN = {
    'ניסן': 'Nissan', 'אייר': 'Iyar', 'סיון': 'Sivan', 'תמוז': 'Tammuz', 'אב': 'Av', 'אלול': 'Elul',
    'תשרי': 'Tishrei', 'חשון': 'Cheshvan', 'כסלו': 'Kislev', 'טבת': 'Teves', 'שבט': 'Shevat',
    'אדר': 'Adar', 'אדר א׳': 'Adar I', 'אדר ב׳': 'Adar II',
  };
  // שם אירוע של hebcal בשפת הצג. בעברית השנה נכתבת באותיות.
  const evText = (ev) => (uiLang() === 'en'
    ? (ev.getFlags() & flags.SHABBAT_MEVARCHIM   // hebcal משאיר כאן את שם החודש בעברית
      ? `Shabbos Mevorchim ${new HDate(1, nextHebMonth(ev.getDate())[1], nextHebMonth(ev.getDate())[0]).getMonthName()}`
      : ev.render('ashkenazi').trim())
    : stripNikud(ev.render('he')).replace(/\b5\d{3}\b/, y => hebDay(Number(y) % 1000)).trim());
  const hebDateText = (hd) => (uiLang() === 'en' ? hd.render('ashkenazi') : hd.renderGematriya());

  const state = {
    config: null,
    rooms: [],
    memorial: [],
    announcements: [],
    specialEvents: [],
    zmanimCalendar: {}, // { "YYYY-MM-DD": { key: "HH:MM" } }
    dedications: [],
    shiurim: [],
    texts: [],
    shabbatot: {},
    members: [],
    needs: [],
    graphics: [],
  };

  // דגלי תצוגה (config.display). ברירת המחדל כאן היא לבתי כנסת שאין להם את השדה בכלל.
  const flag = (key, def = false) => {
    const d = state.config && state.config.display;
    return d && d[key] !== undefined ? !!d[key] : def;
  };

  // ---------- helpers ----------
  const qs = (sel) => document.querySelector(sel);
  const fmtTime = (d) => {
    if (!d || !(d instanceof Date) || isNaN(d)) return '';
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  };
  // "18:24" → "6:24 PM" כשבית הכנסת בחר שעון 12 שעות (מקובל בחו״ל). כל שעה
  // שמוצגת על הצג עוברת כאן; החישובים וההשוואות נשארים ב-24 שעות.
  const time12 = () => flag('time12');
  const showT = (v, { suffix = true } = {}) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    if (!m || !time12()) return v;
    const h = Number(m[1]);
    const h12 = h % 12 || 12;
    return suffix ? `${h12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}` : `${h12}:${m[2]}`;
  };
  const parseTime = (s) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
    if (!m) return NaN;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const addMinutes = (date, mins) => new Date(date.getTime() + mins * 60000);
  const asArr = (v) => Array.isArray(v) ? v.filter(x => x !== '' && x != null) : (v ? [v] : []);

  // Effective Hebrew date: after sunset at current location we're already on the next Hebrew day.
  function getEffectiveHDate() {
    const now = new Date(Date.now() + tzShift());
    let hd = new HDate(now);
    if (state.config && state.config.location) {
      try {
        const sunset = dayZmanim(now).sunset();
        if (sunset && now >= sunset) hd = hd.next();
      } catch {}
    }
    return hd;
  }

  // רשומת זמן היא מחרוזת פשוטה או אובייקט (זמן יחסי / מוגבל לימים).
  // חשוב לא להמיר למחרוזת — זה היה מוחק את ההגדרות המורכבות.
  const keepEntry = (v) => (v && typeof v === 'object') ? v : String(v);
  // מנחה ערב שבת וערבית מוצ״ש נשמרו פעם כמספרים (דקות מהדלקת נרות / מצאת השבת)
  const offsetEntry = (base) => (v) => (v && typeof v === 'object')
    ? v : { type: 'relative', base, offset: Number(v) || 0, round: 0, days: [] };

  function normalizeRoom(room) {
    const wk = room.weekday || {};
    const sh = room.shabbat || {};
    room.weekday = {
      shacharit: [...asArr(wk.shacharit), ...asArr(wk.shacharit2)].map(keepEntry),
      mincha:    asArr(wk.mincha).map(keepEntry),
      arvit:     asArr(wk.arvit).map(keepEntry),
    };
    room.shabbat = {
      kabbalat:            asArr(sh.kabbalat).map(keepEntry),
      arvitLeil:           asArr(sh.arvitLeil).map(keepEntry),
      minchaErevOffsets:   asArr(sh.minchaErevOffsets ?? sh.minchaErevOffset).map(offsetEntry('candle')),
      shacharit:           asArr(sh.shacharit).map(keepEntry),
      mincha:              asArr(sh.mincha).map(keepEntry),
      arvitMotzashOffsets: asArr(sh.arvitMotzashOffsets ?? sh.arvitMotzashOffset).map(offsetEntry('havdalah')),
    };
    // תפילות בשם חופשי שהגבאי הוסיף (שיעור, ותיקין, סליחות...). כל אחת עם רשימת
    // רשומות זמן רגילות — קבוע/יחסי ובורר ימים — ונבדקת בכל יום בשבוע.
    room.custom = (Array.isArray(room.custom) ? room.custom : [])
      .filter(c => c && typeof c === 'object')
      .map((c, i) => ({ id: String(c.id || `c${i + 1}`), name: String(c.name || ''), entries: asArr(c.entries).map(keepEntry) }));
    return room;
  }

  // Normalize special-times to event-grouped format.
  function migrateSpecialTimes(arr) {
    if (!Array.isArray(arr)) return [];
    if (arr.length === 0) return [];
    if (arr[0] && (Array.isArray(arr[0].times) || arr[0].name != null || arr[0].dateType)) {
      // Already events format — ensure shape
      return arr.map(ev => ({
        id: ev.id || String(Math.random()).slice(2),
        name: ev.name || '',
        dateType: ev.dateType === 'hebrew' ? 'hebrew' : 'gregorian',
        date: ev.date || '',
        hebrewDay: ev.hebrewDay || 0,
        hebrewMonth: ev.hebrewMonth || '',
        times: Array.isArray(ev.times) ? ev.times : [],
      }));
    }
    // Flat rows (legacy): group by date
    const groups = new Map();
    for (const r of arr) {
      const key = r.date || '';
      if (!groups.has(key)) groups.set(key, {
        id: String(Math.random()).slice(2),
        name: '',
        dateType: 'gregorian',
        date: key,
        hebrewDay: 0,
        hebrewMonth: '',
        times: [],
      });
      groups.get(key).times.push({ roomId: r.roomId || '', label: r.label || '', time: r.time || '' });
    }
    return [...groups.values()];
  }

  // מזהה בית הכנסת מוזרק על ידי ה-Function שמגיש את הדף (functions/s/[slug].js).
  // נפילה לאחור: חילוץ מהנתיב, כדי שגם פתיחה ישירה תעבוד.
  function currentSlug() {
    if (_offline && _offline.slug) return _offline.slug;
    if (window.SHUL && window.SHUL.slug) return window.SHUL.slug;
    const m = location.pathname.match(/^\/s\/([^/]+)/);
    return m ? m[1] : '';
  }

  // ---------- מצב אופליין ----------
  // קובץ הייצוא (js/export-offline.js) מזריק window.SHUL_OFFLINE ובו המנה הציבורית
  // כפי שהייתה ברגע הייצוא, והמדיה כ-data URI. הצג רץ אז מ-file:// בלי שרת:
  // אין דופק, אין בדיקת עדכונים, ואין טעינה עצלה של ספריות מ-CDN.
  // מה שמחושב מקומית (זמנים, תאריך עברי, פרשה, יארצייט) ממשיך להיות נכון כל יום.

  function dataUriToBlob(uri) {
    const [head, b64] = String(uri).split(',');
    const type = (head.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
    const bin = atob(b64 || '');
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return new Blob([buf], { type });
  }

  // המדיה נשמרה בקובץ כ-data URI. דפדפנים לא מרנדרים PDF מ-data: בתוך iframe,
  // ולכן כל קובץ הופך ל-blob URL פעם אחת, וכל הופעה של הכתובת המקורית במנה
  // (חלון מודעות, לוגו, תמונת רקע) מוחלפת בו.
  let _offlineBundle = null;
  function offlineBundle() {
    if (_offlineBundle) return _offlineBundle;
    const map = new Map();
    for (const [url, uri] of Object.entries(_offline.media || {})) {
      try { map.set(url, URL.createObjectURL(dataUriToBlob(uri))); } catch {}
    }
    const swap = (v) => {
      if (typeof v === 'string') return map.get(v) || v;
      if (Array.isArray(v)) return v.map(swap);
      if (v && typeof v === 'object') {
        const out = {};
        for (const k of Object.keys(v)) out[k] = swap(v[k]);
        return out;
      }
      return v;
    };
    _offlineBundle = swap(_offline.bundle || {});
    return _offlineBundle;
  }

  let _version = null;
  let _appVersion = null;     // גרסת הקוד בשרת — שינוי בה = טעינה מחדש של הדף
  let _previewMode = false;   // נדלק כשהצג רץ בתוך ה-iframe של הניהול

  // ---------- זהות המסך — ל"מסכים בלייב" בניהול ----------
  // בתוך iframe (התצוגה המקדימה של הניהול) הצג לא נספר כמסך.
  const _embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
  const LS_SCREEN = 'sb_screen_id';

  const hashStr = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  };

  // שם שניתן בכתובת: /s/<slug>?screen=שם — המתקין שם שם את שם המחשב
  function screenLabel() {
    try { return (new URLSearchParams(location.search).get('screen') || '').trim().slice(0, 60); }
    catch { return ''; }
  }

  // טביעת אצבע של המכשיר: מאחדת בניהול מסך שהופעל מחדש במצב "גלישה בסתר",
  // שבו המזהה השמור בדפדפן אובד בכל הפעלה.
  function fingerprint() {
    try {
      const n = navigator;
      return hashStr([
        n.userAgent, screen.width, screen.height, screen.colorDepth, window.devicePixelRatio,
        n.hardwareConcurrency, n.language, Intl.DateTimeFormat().resolvedOptions().timeZone,
      ].join('|'));
    } catch { return ''; }
  }

  let _screenId = null;
  function screenId() {
    if (_screenId) return _screenId;
    const label = screenLabel();
    if (label) return (_screenId = `n:${hashStr(label)}`);
    let stored = null;
    try { stored = localStorage.getItem(LS_SCREEN); } catch {}
    if (!stored || stored.length < 4) {
      stored = `d:${fingerprint()}-${Math.random().toString(36).slice(2, 8)}`;
      try { localStorage.setItem(LS_SCREEN, stored); } catch {}
    }
    return (_screenId = stored);
  }

  // דופק לשרת: "אני כאן, וזה מה שאני מציג". התשובה כוללת את חותמת הגרסה
  // הנוכחית, כך שהדופק הוא גם בדיקת העדכונים — בלי בקשה נוספת.
  async function sendHeartbeat() {
    if (_offline) return { ok: true, version: _version, appVersion: _appVersion };
    const slug = currentSlug();
    if (!slug) throw new Error('לא זוהה בית כנסת');
    const res = await fetch(`/api/heartbeat/${encodeURIComponent(slug)}`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: screenId(),
        fp: fingerprint(),
        label: screenLabel(),
        width: screen.width,
        height: screen.height,
        appVersion: _appVersion,
        dataVersion: _version,
      }),
    });
    if (!res.ok) throw new Error(`heartbeat: ${res.status}`);
    if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('תשובה לא צפויה מהשרת');
    const body = await res.json();
    if (!body.ok) throw new Error(body.error || 'heartbeat');
    return body;
  }

  const DEMO_SLUG = 'demo-shul';
  const DEMO_KEY = 'sb_demo_data';

  async function fetchBundle() {
    if (_offline) return offlineBundle();
    const slug = currentSlug();
    if (!slug) throw new Error('לא זוהה בית כנסת');
    // חותמת דקה: מסכים באותה דקה חולקים תשובה אחת מהקצה (חוסך במכסה),
    // אבל תשובה שגויה לא יכולה להינעל במטמון ליותר מדקה.
    const bucket = Math.floor(Date.now() / 60000);
    const res = await fetch(`/api/public/${encodeURIComponent(slug)}?t=${bucket}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`bundle: ${res.status}`);

    // אם הגיע HTML במקום JSON — סימן שה-Function לא נותב. עדיף להיכשל
    // בקול מאשר להציג לוח ריק כאילו הכל תקין.
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw new Error('תשובה לא צפויה מהשרת');

    const body = await res.json();
    if (!body.ok) throw new Error(body.error || 'שגיאה בטעינה');

    // לוח ההדגמה: מה שהמבקר "שמר" בניהול נשאר בדפדפן שלו (api.js), ונראה רק כאן
    if (body.slug === DEMO_SLUG) {
      try { body.data = { ...(body.data || {}), ...(JSON.parse(localStorage.getItem(DEMO_KEY)) || {}) }; } catch {}
    }

    // פרסנו גרסת קוד חדשה? הדף נטען מחדש כדי שקוד ישן לא ירוץ מול נתונים חדשים.
    // בתצוגה המקדימה של הניהול לא — זה היה מוחק שינויים שטרם נשמרו.
    if (body.appVersion) {
      if (_appVersion && body.appVersion !== _appVersion && !_previewMode) {
        location.reload();
        return body;
      }
      _appVersion = body.appVersion;
    }
    return body;
  }

  let _loadedRaw = '';
  async function loadData() {
    const bundle = await fetchBundle();
    _version = bundle.version;
    const d = bundle.data || {};
    // אותם נתונים כמו שכבר מוצגים: אין מה לטעון ואין מה לצייר מחדש
    const raw = JSON.stringify([bundle.name, d]);
    if (raw === _loadedRaw && !_previewMode) return false;
    _loadedRaw = raw;
    const config = d['config'] || null;
    const rooms = d['rooms'] || { rooms: [] };
    const memorial = d['memorial'] || { entries: [] };
    const announcements = d['announcements'] || { entries: [] };
    const specialTimes = d['special-times'] || { entries: [] };
    const zmanimCal = d['zmanim-calendar'] || { entries: {} };
    state.screens = d['screens'] || null;
    state.mediaPlaylist = d['media-playlist'] || { seconds: 12, entries: [] };
    state.dedications = Array.isArray(d.dedications?.entries) ? d.dedications.entries : [];
    state.shiurim = Array.isArray(d.shiurim?.entries) ? d.shiurim.entries : [];
    state.texts = Array.isArray(d.texts?.entries) ? d.texts.entries : [];
    state.shabbatot = d.shabbatot && typeof d.shabbatot === 'object' ? d.shabbatot : {};
    state.members = Array.isArray(d.members?.entries) ? d.members.entries : [];
    state.needs = Array.isArray(d.needs?.entries) ? d.needs.entries : [];
    state.graphics = Array.isArray(d.graphics?.entries) ? d.graphics.entries : [];
    if (!config) throw new Error('config missing');
    if (!config.synagogueName && bundle.name) config.synagogueName = bundle.name;
    state.config = config;
    state.config.zmanimOverrides = state.config.zmanimOverrides || {};
    state.rooms = (rooms.rooms || []).map(normalizeRoom);
    state.memorial = memorial.entries || [];
    state.announcements = announcements.entries || [];
    state.specialEvents = migrateSpecialTimes(specialTimes.entries || []);
    state.zmanimCalendar = (zmanimCal && zmanimCal.entries && typeof zmanimCal.entries === 'object') ? zmanimCal.entries : {};
    return true;
  }

  // ---------- header / omer / parasha ----------
  function findOmerText(hdate) {
    try {
      const evs = HebrewCalendar.calendar({ start: hdate, end: hdate, omer: true, locale: 'he', il: inIsrael() });
      const omerEv = evs.find(e => e.constructor && e.constructor.name === 'OmerEvent')
                  || evs.find(e => typeof e.getTodayIs === 'function');
      if (!omerEv) return '';
      if (typeof omerEv.getTodayIs === 'function') {
        const text = omerEv.getTodayIs('he');
        const sefira = typeof omerEv.sefira === 'function' ? omerEv.sefira('he') : '';
        return sefira ? `${text} · ${sefira}` : text;
      }
      return omerEv.render('he');
    } catch { return ''; }
  }

  // פרשת השבת הקרובה לתאריך העברי (היום, אם הוא שבת). שבת שחלה בחג או בחול המועד
  // קוראת בענייני החג ואין לה פרשה — מחזירים ריק, ולא את פרשת השבוע שאחריה
  // (כך הופיעה "בראשית" בשבת שמיני עצרת). התאריך העברי כבר מתקדם בשקיעה,
  // ולכן במוצאי שבת מוצגת הפרשה של השבוע החדש.
  function findParashaText(hdate) {
    try {
      const shabbat = hdate.getDay() === 6 ? hdate : hdate.onOrAfter(6);
      const events = HebrewCalendar.calendar({ start: shabbat, end: shabbat, sedrot: true, il: inIsrael(), locale: 'he' });
      const ev = events.find(e => e.getFlags && (e.getFlags() & FLAG_PARSHA));
      return ev ? ev.render(uiLang() === 'en' ? 'ashkenazi' : 'he') : '';
    } catch { return ''; }
  }

  // מה שהגבאי רשם לשבת הזאת (לשונית "שבתות"): { note, speaker }
  const shabbatInfo = (date) => state.shabbatot?.entries?.[localDateStr(date)] || {};
  const speakerText = (date) => {
    const name = String(shabbatInfo(date).speaker || '').trim();
    return name ? `${String(state.shabbatot.prefix || '').trim()} ${name}`.trim() : '';
  };

  // מה מיוחד בשבת הזאת, ליד שם הפרשה: שבת מברכים, ראש חודש, ערב ר״ח, חנוכה וכו׳
  // (display.parashaExtras), ואחריו הטקסט שהגבאי הוסיף לאותה שבת.
  function parashaExtras(hd) {
    const out = [];
    if (flag('parashaExtras')) {
      const evs = todayEvents(hd), next = hd.next();
      const rc = (h) => h.getDate() === 30 || (h.getDate() === 1 && h.getMonth() !== 7);
      const m = hd.getMonth(), d = hd.getDate();
      const chanukah = evs.some(e => /^Chanukah: ([2-8] Candles|8th Day)/.test(e.getDesc()));
      for (const e of evs) {
        const f = e.getFlags();
        if (f & (flags.SPECIAL_SHABBAT | flags.SHABBAT_MEVARCHIM | flags.ROSH_CHODESH | flags.CHAG | flags.CHOL_HAMOED)
          || /^(Erev Pesach|Purim|Shushan Purim|Purim Katan|Shushan Purim Katan|Lag BaOmer|Tu BiShvat|Tu B'Av)$/.test(e.getDesc())) out.push(evText(e));
      }
      if (chanukah || (m === 9 && d === 25)) out.push(T('display.parasha.chanukah', 'שבת חנוכה'));
      if (rc(next) && !rc(hd)) out.push(T('display.parasha.erevRC', 'ערב ראש חודש'));
    }
    const note = String(shabbatInfo(hd.greg()).note || '').trim();
    if (note) out.push(note);
    return [...new Set(out)];
  }

  function renderHeader() {
    qs('#synagogue-name').textContent = state.config.synagogueName || '';
    const now = new Date(Date.now() + tzShift());
    const hdate = getEffectiveHDate();
    qs('#hebrew-date').textContent = hebDateText(hdate);
    const dow = dowName(now.getDay());
    // בעברית "יום שני, 22 בספטמבר"; באנגלית "Monday, September 22" בלי מילת הקישור
    qs('#gregorian-date').textContent = uiLang() === 'en'
      ? `${dow}, ${now.toLocaleDateString('en-US', {day:'numeric', month:'long', year:'numeric'})}`
      : `יום ${dow}, ${now.toLocaleDateString('he-IL', {day:'numeric', month:'long', year:'numeric'})}`;

    const parashaText = [findParashaText(hdate), ...parashaExtras(hdate.getDay() === 6 ? hdate : hdate.onOrAfter(6))]
      .filter(Boolean).join(' · ');
    qs('#parasha').textContent = parashaText;
    qs('.parasha-sep').style.display = parashaText ? '' : 'none';

    const omerText = findOmerText(hdate);
    const omerEl = qs('#omer-line');
    if (omerEl) {
      omerEl.textContent = omerText;
      omerEl.style.display = omerText ? '' : 'none';
    }

    renderMentions(hdate);
    renderTodayLine(hdate);
  }

  // ---------- "היום": חגים, ראש חודש, חנוכה, צום, שבת מברכים ומולד ----------
  const MODERN_KEEP = /Yom HaShoah|Yom HaZikaron|Yom HaAtzma|Yom Yerushalayim/;
  const SKIP_DESC = /^(Shabbat Mevarchim|Molad|Havdalah|Candle lighting|Fast begins|Fast ends)/;

  function todayEvents(hdate) {
    try {
      return HebrewCalendar.calendar({
        start: hdate, end: hdate, il: inIsrael(), locale: 'he',
        sedrot: false, omer: false, candlelighting: false, molad: false, shabbatMevarchim: true,
        noMinorFast: false, noModern: false, noSpecialShabbat: false,
      });
    } catch { return []; }
  }

  // החודש העברי הבא: [שנה, חודש]. השנה מתחלפת אחרי אלול (6), לא אחרי אדר
  function nextHebMonth(hdate) {
    const m = hdate.getMonth(), y = hdate.getFullYear();
    return [m === 6 ? y + 1 : y, m === HDate.monthsInYear(y) ? 1 : m + 1];
  }

  // ---------- המולד (molad.js): מוכרז, מתורגם לשעון שלנו, ואמיתי ----------
  // "ליל שישי" / "יום שישי" / "מוצאי שבת". באנגלית הלילה נקרא על היום שלפניו: Thursday night
  function moladDay(dow, night) {
    if (uiLang() === 'en') return !night ? dowName(dow) : dow === 0 ? 'Motzei Shabbos' : `${dowName((dow + 6) % 7)} night`;
    return !night ? `יום ${dowName(dow)}` : dow === 0 ? 'מוצאי שבת' : `ליל ${dowName(dow)}`;
  }
  // שיטת התרגום: מה שהגבאי בחר, ואם לא בחר לפי שיטת הזמנים. עתים לבינה הולך לפי הגרימ״ט
  const moladMethod = () => {
    const m = state.config.display?.moladMethod;
    return MOLAD.METHODS.includes(m) ? m : itimMethod() ? 'tuk' : 'marz';
  };
  // רגע (ms) → "ליל שישי כ״ט טבת, בשעה 23:40", בשעון ובשקיעה של בית הכנסת
  function moladWhen(ms) {
    const at = shifted(new Date(ms)), day = dayZmanim(at);
    // מהשקיעה זה כבר היום העברי הבא, ועד עלות השחר עדיין "ליל"
    const evening = at >= day.sunset(), night = evening || at < byDeg(day.z, ALOT72, true);
    let hd = new HDate(at);
    if (evening) hd = hd.next();
    const time = showT(fmtTime(at)), dow = moladDay(hd.getDay(), night);
    return uiLang() === 'en' ? `${dow}, ${hd.render('ashkenazi').replace(/,.*$/, '')}, ${time}`
      : `${dow} ${hebDay(hd.getDate())} ${stripNikud(hebMonth(hd))}, בשעה ${time}`;
  }

  // כפי שמכריזים: "ליל שישי, בשעה 11, 55 דקות ו-5 חלקים"
  function moladSaid(y, m) {
    const a = MOLAD.announced(y, m), when = moladDay(a.dow, a.night);
    return T('display.moladSaid', `${when}, בשעה ${a.hour12}, ${a.minute} דקות${a.chelek === 1 ? ' וחלק אחד' : a.chelek ? ` ו-${a.chelek} חלקים` : ''}`,
      { when, hour: a.hour12, minutes: a.minute, chalakim: a.chelek });
  }

  // המולד בלוח השבת ובמייל לקהילה, שורה לכל אחד: כפי שמכריזים, בשעון שלנו, והאמיתי. רק בשבת מברכים.
  // display.moladShow: '' — שניהם, 'clock' — רק בשעון שלנו
  function moladLines(shabbatHd) {
    try {
      if (!todayEvents(shabbatHd).some(e => e.getFlags() & flags.SHABBAT_MEVARCHIM)) return [];
      const [y, m] = nextHebMonth(shabbatHd), en = uiLang() === 'en', first = new HDate(1, m, y);
      const name = en ? `Molad ${first.getMonthName()}` : `מולד ${stripNikud(hebMonth(first))}`, clock = moladWhen(MOLAD.translated(y, m, moladMethod()));
      const out = state.config.display?.moladShow === 'clock' ? [`${name}: ${clock}`]
        : [`${name}: ${moladSaid(y, m)}`, `${en ? 'On our clock' : 'בשעון שלנו'}: ${clock}`];
      if (flag('moladTrue')) out.push(`${en ? 'True molad' : 'המולד האמיתי'}: ${moladWhen(MOLAD.trueMolad(y, m))}`);
      return out;
    } catch { return []; }
  }

  // לתבניות הגרפיות ({{molad}}), בשורה אחת: "המולד של חודש שבט: ליל שישי כ״ט טבת, בשעה 23:40" — רק בשבת מברכים
  function moladText(shabbatHd) {
    try {
      if (!todayEvents(shabbatHd).some(e => e.getFlags() & flags.SHABBAT_MEVARCHIM)) return '';
      const [y, m] = nextHebMonth(shabbatHd), en = uiLang() === 'en', first = new HDate(1, m, y);
      const out = [`${en ? `Molad ${first.getMonthName()}` : `המולד של חודש ${stripNikud(hebMonth(first))}`}: ${moladWhen(MOLAD.translated(y, m, moladMethod()))}`];
      if (flag('moladTrue')) out.push(`${en ? 'True molad' : 'המולד האמיתי'}: ${moladWhen(MOLAD.trueMolad(y, m))}`);
      return out.join(' · ');
    } catch { return ''; }
  }

  // האם במוצאי השבת הזאת, בשעה hm, זמן קידוש לבנה: מ-3 או מ-7 ימים אחרי המולד
  // (display.kiddushLevana) ועד חצי החודש. לא לפני מוצאי ט׳ באב ויום הכיפורים, ולא
  // בליל יום טוב. רק במוצאי השבת הראשון שמתאים בחודש.
  function kiddushLevanaOn(saturday, hm, first = true) {
    const days = Number(state.config.display?.kiddushLevana) || 0;
    const min = parseTime(hm);
    if (!days || isNaN(min)) return false;
    try {
      const at = new Date(saturday); at.setHours(0, min, 0, 0);
      const hd = new HDate(at).next();
      const m = hd.getMonth(), d = hd.getDate();
      if ((m === 5 || m === 7) && d <= 10) return false;
      const kl = MOLAD.levana(hd.getFullYear(), m, moladMethod());
      if (at < shifted(new Date(days === 7 ? kl.from7 : kl.from3)) || at > shifted(new Date(kl.rama))) return false;
      if (todayEvents(hd).some(e => e.getFlags() & flags.CHAG)) return false;
      if (!first) return true;
      const prev = new Date(saturday); prev.setDate(prev.getDate() - 7);
      return !kiddushLevanaOn(prev, hm, false);
    } catch { return false; }
  }
  const withLevana = (note, saturday, hm) =>
    [note, kiddushLevanaOn(saturday, hm) ? T('display.kiddushLevana', 'קידוש לבנה') : ''].filter(Boolean).join(' · ');

  // מונחים: מחרוזות מוכנות להצגה
  function computeTodayItems(hdate) {
    const items = [];
    const evs = todayEvents(hdate);
    let mevarchim = null;
    for (const ev of evs) {
      const f = ev.getFlags();
      const desc = ev.getDesc ? ev.getDesc() : '';
      if (f & (flags.PARSHA_HASHAVUA | flags.OMER_COUNT | flags.HEBREW_DATE | flags.DAILY_LEARNING | flags.MOLAD)) continue;
      if ((f & flags.MODERN_HOLIDAY) && !MODERN_KEEP.test(desc)) continue;
      if (f & flags.SHABBAT_MEVARCHIM) { mevarchim = ev; continue; }
      if (SKIP_DESC.test(desc)) continue;
      const text = evText(ev);
      if (text) items.push({ text, fast: !!(f & (flags.MINOR_FAST | flags.MAJOR_FAST)), ev });
    }
    if (mevarchim) {
      items.push({ text: evText(mevarchim) });
      try {
        // המולד של החודש הבא, כפי שמכריזים
        items.push({ text: `${uiLang() === 'en' ? 'Molad' : 'המולד'}: ${moladSaid(...nextHebMonth(hdate))}` });
      } catch {}
    }
    return items;
  }

  // תחילת/סיום הצום להיום, אם היום תענית
  function fastTimesToday(hdate, force = false) {
    if (!force && !flag('fastTimes')) return null;
    try {
      const { latitude, longitude, timezone } = state.config.location;
      const loc = new Location(Number(latitude), Number(longitude), inIsrael(), timezone || 'Asia/Jerusalem');
      const evs = HebrewCalendar.calendar({ start: hdate, end: hdate, il: inIsrael(), locale: 'he', location: loc, candlelighting: true });
      const fast = evs.find(e => e.getFlags() & (flags.MINOR_FAST | flags.MAJOR_FAST));
      if (!fast) return null;
      const t = (e) => e && e.eventTime ? showT(fmtTime(shifted(e.eventTime))) : '';
      let start = t(fast.startEvent), end = t(fast.endEvent);
      // עתים לבינה: צום יום מתחיל בעלות 16.02° (תשעה באב — בשקיעה המוצגת אמש), ומסתיים
      // בארץ ב-4.61° ובחו״ל לפי מנהג העיר
      if (itimMethod()) {
        const day = dayZmanim(hdate.greg());
        const sameDay = fast.startEvent?.getDate?.().isSameDate?.(hdate);
        if (start && sameDay) start = showT(fmtTime(byDeg(day.z, ALOT72, true)));
        else if (start) start = showT(fmtTime(dayZmanim(hdate.prev().greg()).sunset()));
        if (end) end = showT(fmtTime(day.z.tzeit(day.il ? FAST_END_IL : cityCustom().fast)));
      }
      if (!start && !end) return null;
      return { name: evText(fast), start, end };
    } catch { return null; }
  }

  function renderTodayLine(hdate) {
    const line = qs('#today-line');
    if (!line) return;
    if (!flag('todayLine')) { line.style.display = 'none'; return; }
    try {
      const items = computeTodayItems(hdate).map(i => i.text);
      const fast = fastTimesToday(hdate);
      if (fast && (fast.start || fast.end)) {
        items.push(`${fast.start ? 'תחילת הצום ' + fast.start : ''}${fast.start && fast.end ? ' · ' : ''}${fast.end ? 'סיום הצום ' + fast.end : ''}`);
      }
      line.innerHTML = '';
      for (const t of items) line.appendChild(Object.assign(document.createElement('span'), { textContent: t }));
      line.style.display = items.length ? '' : 'none';
    } catch { line.style.display = 'none'; }
  }

  // ---------- tefilla mentions (winter/summer, rain request, ya'aleh v'yavo, al hanisim) ----------
  // הכלל לכל מזהה מ-P.TACHANUN_RULES. חודשים: 1=ניסן … 7=תשרי … 13=אדר ב׳.
  const TACHANUN_TESTS = {
    rc:          (t) => t.rc,
    nisan:       (t) => t.m === 1,
    pesachSheni: (t) => t.m === 2 && t.d === 14,
    lagBaomer:   (t) => t.m === 2 && t.d === 18,
    sivan:       (t) => t.m === 3 && t.d <= 12,
    tishaBav:    (t) => t.m === 5 && t.d === 9,
    tuBav:       (t) => t.m === 5 && t.d === 15,
    erevRH:      (t) => t.m === 6 && t.d === 29,
    tishrei:     (t) => t.m === 7 && t.d >= 9,
    chanukah:    (t) => t.isChanukah,
    tuBishvat:   (t) => t.m === 11 && t.d === 15,
    purim:       (t) => t.m === t.lastAdar && (t.d === 14 || t.d === 15),
    purimKatan:  (t) => t.leap && t.m === 12 && (t.d === 14 || t.d === 15),
    shabbat:     (t) => t.dow === 6,
  };

  function computeTefillaMentions(hdate) {
    const m = hdate.getMonth(); // 1=Nisan .. 7=Tishrei .. 13=Adar II
    const d = hdate.getDate();
    const out = [];

    // משיב הרוח ומוריד הגשם (Shemini Atzeret musaf through Pesach day-1 musaf)
    // Simplified by calendar day:
    // Winter: 22 Tishrei → 14 Nisan inclusive. Else "מוריד הטל".
    const isWinter =
      (m === 7 && d >= 22) ||
      (m >= 8 && m <= 13) ||
      (m === 1 && d <= 14);
    out.push(isWinter ? T('display.mention.moridHaGeshem', 'משיב הרוח ומוריד הגשם') : T('display.mention.moridHaTal', 'מוריד הטל'));

    // ותן טל ומטר: בארץ מז׳ בחשוון, בחו״ל מערבית של 4 בדצמבר (5 בדצמבר בשנה שלפני
    // שנה מעוברת לועזית) — ועד ערב פסח. hdate מתקדם בשקיעה, ולכן היום שמתחיל
    // באותה ערבית הוא 5 (או 6) בדצמבר בשעות היום.
    const il = inIsrael();
    let rainRequest =
      (m === 8 && d >= 7) ||
      (m >= 9 && m <= 13) ||
      (m === 1 && d <= 14);
    if (rainRequest && !il) {
      const g = hdate.greg(), gy = g.getFullYear(), gm = g.getMonth();
      const nextLeap = ((gy + 1) % 4 === 0 && (gy + 1) % 100 !== 0) || (gy + 1) % 400 === 0;
      if (gm === 9 || gm === 10) rainRequest = false;
      else if (gm === 11) rainRequest = g.getDate() >= (nextLeap ? 6 : 5);
    }
    out.push(rainRequest ? T('display.mention.talUmatar', 'ותן טל ומטר לברכה') : T('display.mention.veTenBracha', 'ותן ברכה'));

    // יעלה ויבוא (Rosh Chodesh or Chol Hamoed in Israel)
    let yaaleh = false;
    if (d === 1) yaaleh = true;
    else if (d === 30) {
      try {
        const daysInMonth = HDate.daysInMonth(m, hdate.getFullYear());
        if (daysInMonth === 30) yaaleh = true; // the 30th is Rosh Chodesh eve day
      } catch {}
    }
    // חול המועד: בארץ ניסן ט״ז–כ׳ ותשרי ט״ז–כ״א; בחו״ל ט״ז הוא יום טוב שני
    const cholFrom = il ? 16 : 17;
    if (m === 1 && d >= cholFrom && d <= 20) yaaleh = true;
    if (m === 7 && d >= cholFrom && d <= 21) yaaleh = true;
    if (yaaleh) out.push(T('display.mention.yaaleVeyavo', 'יעלה ויבוא'));

    // על הניסים — Chanukah (25 Kislev through 2-3 Tevet) and Purim (14-15 Adar last-Adar)
    let alHanisim = false;
    if (m === 9 && d >= 25) alHanisim = true;             // Kislev 25-30
    if (m === 10 && d <= 3) alHanisim = true;              // Tevet 1-3
    const lastAdar = (() => {
      try { return HDate.isLeapYear(hdate.getFullYear()) ? 13 : 12; }
      catch { return 12; }
    })();
    if (m === lastAdar && (d === 14 || d === 15)) alHanisim = true; // Purim + Shushan Purim
    if (alHanisim) out.push(T('display.mention.alHanisim', 'על הניסים'));

    if (flag('extendedMentions')) {
      const leap = (() => { try { return HDate.isLeapYear(hdate.getFullYear()); } catch { return false; } })();
      const lastAdar = leap ? 13 : 12;
      const isChanukah = (m === 9 && d >= 25) || (m === 10 && d <= 2) ||
        (m === 10 && d === 3 && (() => { try { return HDate.daysInMonth(9, hdate.getFullYear()) === 29; } catch { return false; } })());
      const rc = d === 1 || (d === 30);
      // הלל
      let hallel = '';
      // בחו״ל: הלל שלם גם ביום טוב שני של פסח ושל שבועות, ובשמחת תורה (כ״ג בתשרי)
      const full = il ? 15 : 16;
      if (m === 1 && d >= 15 && d <= full) hallel = T('display.mention.fullHallel', 'הלל שלם');
      else if (m === 1 && d > full && d <= (il ? 21 : 22)) hallel = T('display.mention.halfHallel', 'חצי הלל');
      else if (m === 3 && (d === 6 || (!il && d === 7))) hallel = T('display.mention.fullHallel', 'הלל שלם');
      else if (m === 7 && d >= 15 && d <= (il ? 22 : 23)) hallel = T('display.mention.fullHallel', 'הלל שלם');
      else if (isChanukah) hallel = T('display.mention.fullHallel', 'הלל שלם');
      else if (rc) hallel = T('display.mention.halfHallel', 'חצי הלל');
      if (hallel) out.push(hallel);
      // תחנון — הכללים ניתנים לכיבוי בניהול, ואפשר להוסיף ימים של הקהילה
      const t = { m, d, rc, isChanukah, leap, lastAdar, dow: hdate.getDay() };
      const tcfg = (state.config && state.config.tachanun) || {};
      const ruleOn = (id) => !tcfg.rules || tcfg.rules[id] !== false;
      let noTachanun = (P?.TACHANUN_RULES || []).some(
        r => ruleOn(r.id) && TACHANUN_TESTS[r.id] && TACHANUN_TESTS[r.id](t));
      if (!noTachanun) {
        noTachanun = (Array.isArray(tcfg.extra) ? tcfg.extra : [])
          .some(e => hebrewDateMatches(e, hdate));
      }
      if (noTachanun) out.push(T('display.mention.noTachanun', 'אין תחנון'));
    }

    return out;
  }

  function renderMentions(hdate) {
    const bar = qs('#mentions-bar');
    if (!bar) return;
    try {
      const items = computeTefillaMentions(hdate);
      if (!items.length) { bar.style.display = 'none'; return; }
      bar.innerHTML = items.map(t => `<span class="mention">${t}</span>`).join('');
      bar.style.display = '';
    } catch (e) {
      bar.style.display = 'none';
    }
  }

  function renderClock() {
    const now = new Date(Date.now() + tzShift());
    const h = String(now.getHours()).padStart(2,'0');
    const m = String(now.getMinutes()).padStart(2,'0');
    const s = String(now.getSeconds()).padStart(2,'0');
    qs('#current-time').textContent = showT(`${h}:${m}`, { suffix: false });
    qs('#current-seconds').textContent = s;
  }

  // ---------- zmanim ----------
  // החישוב עצמו ב-presets.js (ZMAN_CALC), משותף עם הניהול
  const ZMANIM_DEFS = [
    { key: 'alotHaShachar',    label: 'עלות השחר' },
    { key: 'misheyakir',       label: 'משיכיר' },
    { key: 'sunrise',          label: 'הנץ החמה' },
    { key: 'sunriseVisible',   label: 'הנץ הנראה' },
    { key: 'sofZmanShmaMGA',   label: 'סוף זמן ק״ש (מג״א)' },
    { key: 'sofZmanShma',      label: 'סוף זמן ק״ש (גר״א)' },
    { key: 'sofZmanTfillaMGA', label: 'סוף זמן תפילה (מג״א)' },
    { key: 'sofZmanTfilla',    label: 'סוף זמן תפילה (גר״א)' },
    { key: 'chatzot',          label: 'חצות היום' },
    { key: 'minchaGedola',     label: 'מנחה גדולה' },
    { key: 'minchaKetana',     label: 'מנחה קטנה' },
    { key: 'plagHaMincha',     label: 'פלג המנחה' },
    { key: 'sunset',           label: 'שקיעת החמה' },
    { key: 'tzeit',            label: 'צאת הכוכבים' },
    { key: 'tzeit72',          label: 'צאת הכוכבים (ר״ת)' },
    { key: 'tzeit72deg',       label: 'ר״ת במעלות' },
    { key: 'chatzotNight',     label: 'חצות הלילה' },
  ].map(d => ({ ...d, fn: P.ZMAN_CALC.FNS[d.key] }));

  function computeZmanim(date = now()) {
    const day = dayZmanim(date);
    const z = day.z;
    const globalOv = state.config.zmanimOverrides || {};
    const dateStr = localDateStr(date);
    const perDateOv = (state.zmanimCalendar && state.zmanimCalendar[dateStr]) || {};
    const out = {};
    const isTime = (v) => typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim());
    const padTime = (v) => {
      const [hh, mm] = v.trim().split(':');
      return `${hh.padStart(2,'0')}:${mm.padStart(2,'0')}`;
    };
    for (const def of ZMANIM_DEFS) {
      let time = '', isOverride = false;
      // priority: per-date → global → computed
      if (isTime(perDateOv[def.key])) {
        time = padTime(perDateOv[def.key]);
        isOverride = true;
      } else if (isTime(globalOv[def.key])) {
        time = padTime(globalOv[def.key]);
        isOverride = true;
      } else {
        try {
          const d = def.fn(z, day);
          time = fmtTime(d instanceof Date ? d : new Date(d));
        } catch {}
      }
      out[def.key] = { time, isOverride };
    }
    return out;
  }

  function renderZmanim() {
    const tbody = document.createElement('tbody');
    const displayed = state.config.displayedZmanim || {};
    const computed = computeZmanim();
    for (const def of ZMANIM_DEFS) {
      if (!displayed[def.key]) continue;
      const r = computed[def.key];
      if (!r.time) continue;
      const tr = document.createElement('tr');
      const mark = r.isOverride ? '<span class="ov" title="ערך מותאם אישית">*</span>' : '';
      tr.innerHTML = `<td>${T(`display.zmanim.${def.key}`, def.label)}${mark}</td><td>${showT(r.time)}</td>`;
      tbody.appendChild(tr);
    }
    commitHtml(qs('#zmanim-table tbody'), tbody, qs('.zmanim-card'));
  }

  // ---------- seamless loop scroll ----------
  // Clones the content once; animates translateY 0 -> -50% (one full content height)
  // infinitely, so as the original scrolls off the top the clone enters from the bottom.
  // מהירות הגלילה (או כיבוי) לפי block.scroll של הקובייה במסך: slow / fast / off.
  // בלי הגדרה לקובייה — ברירת המחדל של הלוח (design.scroll).
  const SCROLL_SPEED = { slower: 10, slow: 18, normal: 28, fast: 45, faster: 70 };   // פיקסלים לשנייה
  // הלוח מצויר מחדש כל דקה. כדי שהגלילה לא תקפוץ להתחלה בכל ציור, זוכרים
  // מתי התחילה, וממשיכים מאותה נקודה כל עוד הגבהים לא השתנו.
  const _scrollPhase = new Map();
  // ---------- צפיפות ----------
  // "אוטומטית" מתחילה בצפוף מאוד במסך קטן, ובמסך גדול ברגילה — ועולה רמה בכל
  // פעם שלוח כלשהו לא נכנס בקובייה שלו, במקום שהוא יגלול. הרמה נזכרת לכל מסך
  // בנפרד, כך שהציור מחדש כל כמה דקות לא מקפיץ את הלוח בין רמות.
  const DENSITY = ['normal', 'compact', 'dense'];
  const _densityFor = new Map();
  let _densityKey = 'classic', _densityBase = '', _densityBump = false;
  const densitySetting = () => (P ? P.resolveDesign(state.config?.design).density : state.config?.design?.density) || 'auto';
  // מחשב נייד, מסך קטן, או טלוויזיה ש-Windows מגדיל בה הכל ב-150%
  const smallScreen = () => Math.min(window.innerHeight, window.innerWidth * 9 / 16) < 800;
  function densityLevel() {
    const set = densitySetting();
    if (set !== 'auto') return set;
    return _densityFor.get(_densityKey) || (smallScreen() ? 'dense' : 'normal');
  }
  function applyDensity(key = _densityKey) {
    _densityKey = key;
    const base = `${densitySetting()}|${smallScreen()}`;
    if (base !== _densityBase) { _densityBase = base; _densityFor.clear(); }
    qs('#display-root')?.setAttribute('data-density', densityLevel());
  }
  // לוח שלא נכנס: באוטומטית עולים רמה אחת ומודדים מחדש את כל הלוחות. true = טופל
  function densityOverflow() {
    if (densitySetting() !== 'auto') return false;
    const i = DENSITY.indexOf(densityLevel());
    if (i < 0 || i >= DENSITY.length - 1) return false;
    if (_densityBump) return true;   // כבר עולים; המדידה מחדש תכסה גם את הלוח הזה
    _densityBump = true;
    _densityFor.set(_densityKey, DENSITY[i + 1]);
    applyDensity();
    requestAnimationFrame(() => {
      _densityBump = false;
      document.querySelectorAll('#display-root .card').forEach(c => {
        if (c.querySelector('.scroll-viewport') && !c.closest('[hidden]')) updateAutoScroll(c);
      });
    });
    return true;
  }

  // כל הלוחות נמדדים מחדש — אחרי שינוי עיצוב, גופן שנטען או שינוי גודל חלון
  function remeasure() {
    document.querySelectorAll('#display-root .card').forEach(c => {
      if (c.querySelector('.scroll-viewport') && !c.closest('[hidden]')) updateAutoScroll(c);
    });
  }

  // הלוח מחושב מחדש כל דקה, אבל הדף משתנה רק כשהתוכן השתנה: החלפת אלמנטים באמצע
  // גלילה נראית כמו קפיצה. "בעוד X דק׳" מתעדכן לבד (tickClocks) ולא נחשב שינוי.
  const htmlSig = (el) => el.innerHTML.replace(/(data-at="\d+">)[^<]*/g, '$1');
  function commitHtml(target, src, card) {
    const sig = htmlSig(src);
    if (target._sig === sig) return;
    target._sig = sig;
    target.replaceChildren(...src.childNodes);
    updateAutoScroll(card);
  }

  function updateAutoScroll(cardEl) {
    if (!cardEl) return;
    const viewport = cardEl.querySelector('.scroll-viewport');
    const inner = viewport && viewport.querySelector('.scroll-inner');
    if (!viewport || !inner) return;
    const wrap = cardEl.closest('.screen-block');
    const mode = wrap?._block?.scroll || state.config?.design?.scroll;
    const key = wrap?._block?.id || wrap?.dataset.type || cardEl.className;

    // Reset
    inner.classList.remove('scrolling');
    viewport.classList.remove('is-scrolling');
    inner.style.animationDuration = '';
    inner.style.animationDelay = '';
    inner.removeAttribute('data-cloned');
    inner.querySelectorAll(':scope > [data-clone="1"]').forEach(c => c.remove());
    // שתי קריאות באותו פריים (ציור הכרטיס + שיבוצו בקובייה) — רק האחרונה מודדת,
    // אחרת השנייה מודדת גם את השכפול ומכפילה את התוכן
    const token = inner._scrollToken = (inner._scrollToken || 0) + 1;
    if (mode === 'off') { _scrollPhase.delete(key); return; }

    requestAnimationFrame(() => {
      if (inner._scrollToken !== token) return;
      const vh = viewport.clientHeight;
      const ch = inner.scrollHeight;
      if (ch <= vh + 2) { _scrollPhase.delete(key); return; }
      if (densityOverflow()) return;
      viewport.classList.add('is-scrolling');

      // Clone current children into a single wrapper and append
      const wrap = document.createElement(inner.tagName === 'UL' ? 'li' : 'div');
      wrap.setAttribute('data-clone', '1');
      if (inner.tagName === 'UL') {
        // For a UL, the clone wrapper should be an LI whose children are clones of the original LIs.
        // Simpler: put the clones straight under the UL as additional LIs.
        const orig = Array.from(inner.children);
        for (const c of orig) {
          const clone = c.cloneNode(true);
          clone.setAttribute('data-clone', '1');
          inner.appendChild(clone);
        }
      } else {
        for (const child of Array.from(inner.children)) {
          wrap.appendChild(child.cloneNode(true));
        }
        inner.appendChild(wrap);
      }
      inner.setAttribute('data-cloned', '1');

      // המרחק המדויק מתחילת התוכן לתחילת העותק שלו — בסוף הסיבוב התמונה זהה להתחלה
      const loop = inner.querySelector(':scope > [data-clone="1"]').getBoundingClientRect().top
        - inner.firstElementChild.getBoundingClientRect().top;
      const base = SCROLL_SPEED[mode] || SCROLL_SPEED.normal;
      const duration = Math.max(loop / base, 20 * 28 / base);
      const speed = loop / duration;
      const prev = _scrollPhase.get(key);
      const now = performance.now();
      // ממשיכים מאותו פיקסל, גם אם התוכן, הגובה או המהירות השתנו מעט
      const offset = prev ? (((now - prev.start) / 1000) * prev.speed) % prev.loop : 0;
      const start = now - (offset % loop) / speed * 1000;
      _scrollPhase.set(key, { start, speed, loop });
      inner.style.setProperty('--loop', `${loop}px`);
      inner.style.animationDuration = `${duration}s`;
      inner.style.animationDelay = `-${(((now - start) / 1000) % duration).toFixed(3)}s`;
      inner.classList.add('scrolling');
    });
  }

  // ---------- tefillot (always all-rooms) ----------
  function computeShabbatContext() {
    const now = new Date(Date.now() + tzShift());
    const dow = now.getDay();
    let friday = new Date(now);
    if (dow === 6) friday.setDate(now.getDate() - 1);
    else if (dow === 5) { /* today */ }
    else {
      const daysToFri = (5 - dow + 7) % 7;
      friday.setDate(now.getDate() + daysToFri);
    }
    friday.setHours(12, 0, 0, 0);
    const saturday = new Date(friday); saturday.setDate(friday.getDate() + 1);
    const fri = dayZmanim(friday), sat = dayZmanim(saturday);
    const candleMinutes = Number(state.config.location.candleLightingMinutes) || 18;
    // עתים לבינה: מהשקיעה המוצגת (בארץ לפי הגובה), מעוגל לדקה הקרובה ולא קטוע
    let candle = addMinutes(fri.sunset(), -candleMinutes);
    if (fri.itim) candle = roundMinute(candle);
    const havdalah = sat.z.tzeit(8.5);
    let havdalahRT = null;
    try { havdalahRT = sat.itim ? addMinutes(sat.sunset(), 72) : sat.z.sunsetOffset(72); } catch {}
    return { candle, havdalah, havdalahRT, friday, saturday };
  }

  // ---------- פתרון זמן תפילה ----------
  // רשומה יכולה להיות מחרוזת "06:30" (כמו קודם), או אובייקט:
  //   { type:'fixed',    time:'06:30',                    days:[0,1,2,3,4] }
  //   { type:'relative', base:'sunset', offset:-20, round:5, days:[...] }
  // days ריק או חסר = כל הימים. 0=ראשון … 6=שבת.

  let _zmCache = null, _zmCacheKey = '';   // תאריך → זמנים; מתרוקן כשהיום מתחלף

  function zmanimOn(date = now()) {
    const today = localDateStr(), key = localDateStr(date);
    if (!_zmCache || _zmCacheKey !== today) { _zmCache = {}; _zmCacheKey = today; }
    if (!_zmCache[key]) {
      try { _zmCache[key] = computeZmanim(date); } catch { return {}; }
    }
    return _zmCache[key];
  }

  function parseHM(str) {
    const m = String(str || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const d = now();
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d;
  }

  function roundToNearest(date, minutes) {
    if (!minutes || minutes < 1) return date;
    const ms = minutes * 60000;
    return new Date(Math.round(date.getTime() / ms) * ms);
  }

  // שמות הזמנים כפי שמופיעים בטקסט "45 דק׳ לפני הנץ החמה"
  const BASE_LABELS = Object.assign(
    Object.fromEntries(ZMANIM_DEFS.map(d => [d.key, d.label])),
    { sunset: 'השקיעה', candle: 'הדלקת נרות', havdalah: 'צאת השבת' }
  );

  // הזמן הבסיסי של רשומה יחסית. הדלקת נרות וצאת השבת מגיעות מהקשר השבת,
  // כל השאר מזמני היום שבו הרשומה חלה (כולל דריסות של הגבאי). בלי date — היום.
  function baseTimeOf(base, ctx, date) {
    if (base === 'candle' || base === 'havdalah') {
      const c = ctx || computeShabbatContext();
      const d = base === 'candle' ? c.candle : c.havdalah;
      return d instanceof Date && !isNaN(d) ? parseHM(fmtTime(d)) : null;
    }
    return parseHM(zmanimOn(date)[base]?.time);
  }

  // הטקסט הגולמי של רשומה יחסית: "45 דק׳ לפני הנץ החמה", "שעה אחרי צאת השבת"
  function relativeText(entry) {
    if (uiLang() === 'en') {
      const base = { candle: T('display.shabbat.candles', ''), havdalah: T('display.shabbat.havdalah', '') }[entry.base]
        || T(`display.zmanim.${entry.base}`, entry.base || '');
      const off = Number(entry.offset) || 0, abs = Math.abs(off);
      return off ? `${abs % 60 ? `${abs} min` : `${abs / 60} hr`} ${off < 0 ? 'before' : 'after'} ${base}` : base;
    }
    const label = BASE_LABELS[entry.base] || entry.base || '';
    const off = Number(entry.offset) || 0;
    if (!off) return label;
    const abs = Math.abs(off);
    const amount = abs === 60 ? 'שעה' : abs % 60 === 0 ? `${abs / 60} שע׳` : `${abs} דק׳`;
    return `${amount} ${off < 0 ? 'לפני' : 'אחרי'} ${label}`;
  }

  // המלל שבסוגריים ליד התפילה: הטקסט של הזמן היחסי (show:'both') ומה שהגבאי כתב (note)
  const entryNote = (entry) => [
    entry.type === 'relative' && entry.show === 'both' ? relativeText(entry) : '',
    String(entry.note || '').trim(),
  ].filter(Boolean).join(' · ');
  const noteHtml = (note) => (note ? ` <span class="pnote">(${escapeText(note)})</span>` : '');

  function resolveTimeEntry(entry, dow, ctx, date) {
    if (entry == null) return null;
    if (typeof entry === 'string') return entry.trim() ? { time: entry.trim() } : null;
    if (typeof entry !== 'object') return null;

    if (Array.isArray(entry.days) && entry.days.length && !entry.days.includes(dow)) return null;

    if (entry.type === 'relative') {
      const d = baseTimeOf(entry.base, ctx, date);
      if (!d) return null;
      const shifted = roundToNearest(addMinutes(d, Number(entry.offset) || 0), Number(entry.round) || 0);
      const out = { time: fmtTime(shifted), relative: true, note: entryNote(entry) };
      // show:'text' — על הלוח מופיע הטקסט הגולמי; השעה המחושבת משמשת רק למיון ול"התפילה הבאה"
      if (entry.show === 'text') out.label = relativeText(entry);
      return out;
    }
    return entry.time ? { time: String(entry.time).trim(), note: entryNote(entry) } : null;
  }

  function pushEntries(rows, list, group, dow, ctx, extra) {
    for (const entry of (list || [])) {
      const r = resolveTimeEntry(entry, dow, ctx, extra?.date);
      if (r) rows.push({ group, time: r.time, relative: r.relative, label: r.label, note: r.note, ...extra });
    }
  }

  // תפילות בשם חופשי — נבדקות בכל יום לפי הימים שבכל רשומה. השם הוא תוכן של
  // הגבאי ולכן לא מתורגם, ומוצג אחרי התפילות הקבועות בסדר שבו הוגדרו.
  function pushCustom(rows, room, dow, ctx, date) {
    (room.custom || []).forEach((cp, i) => {
      const name = String(cp.name || '').trim();
      if (name) pushEntries(rows, cp.entries, name, dow, ctx, { order: 100 + i, day: dow, date });
    });
  }

  // date — היום שלו בונים את הרשימה; מלבד "התפילה הבאה" (שחרית של מחר) זה תמיד היום
  function buildWeekdayRows(room, date = now()) {
    const rows = [];
    const dow = date.getDay();
    pushEntries(rows, room.weekday.shacharit, T('display.prayer.shacharit', 'שחרית'), dow, null, { date });
    pushEntries(rows, room.weekday.mincha,    T('display.prayer.mincha',    'מנחה'),   dow, null, { date });
    pushEntries(rows, room.weekday.arvit,     T('display.prayer.arvit',     'ערבית'),  dow, null, { date });
    pushCustom(rows, room, dow, null, date);
    return rows;
  }

  function buildShabbatRows(room, ctx, date = now()) {
    const rows = [];
    const dow = date.getDay();
    // day: היום שבו התפילה מתקיימת (5 שישי, 6 שבת). בשישי הלוח מציג גם את תפילות
    // השבת, אבל "התפילה הבאה" והעמעום של מה שעבר נוגעים רק לתפילות של היום.
    // לכן תפילות השבת נבדקות מול יום שבת (6) ולא מול היום: רשומה שסומנה "שבת" בלבד
    // הייתה נעלמת מהלוח בשישי.
    // date: "לפני השקיעה" מחושב לפי השקיעה של יום התפילה, לא של היום.
    const FRI = { day: 5, date: ctx.friday }, SAT = { day: 6, date: ctx.saturday };
    pushEntries(rows, room.shabbat.kabbalat,            T('display.prayer.kabbalat',       'קבלת שבת'),     dow, ctx, FRI);
    pushEntries(rows, room.shabbat.arvitLeil,           T('display.prayer.arvitLeil',      'ערבית ליל שבת'), dow, ctx, FRI);
    pushEntries(rows, room.shabbat.minchaErevOffsets,   T('display.prayer.minchaErev',     'מנחה ערב שבת'), dow, ctx, FRI);
    pushEntries(rows, room.shabbat.shacharit,           T('display.prayer.shacharitShab',  'שחרית שבת'),    6, ctx, SAT);
    pushEntries(rows, room.shabbat.mincha,              T('display.prayer.minchaShab',     'מנחה שבת'),     6, ctx, SAT);
    pushEntries(rows, room.shabbat.arvitMotzashOffsets, T('display.prayer.arvitMotzash',   'ערבית מוצ״ש'),  6, ctx, SAT);
    for (const r of rows) {
      if (r.group === T('display.prayer.arvitMotzash', 'ערבית מוצ״ש')) r.note = withLevana(r.note, ctx.saturday, r.time);
    }
    pushCustom(rows, room, dow, ctx, date);
    return rows;
  }

  // תוכן השבת הקרובה: הפרשה, מה שמיוחד בה וכל הזמנים לפי הסדר. ממנו נבנית קוביית
  // "שבת קודש" וגם הטקסט של המייל לקהילה (shabbatText), כך ששניהם תמיד זהים.
  function shabbatContent() {
    const ctx = computeShabbatContext();
    const shabbatHd = new HDate(ctx.saturday);
    const par = findParashaText(shabbatHd);
    const special = [...(flag('parashaExtras') ? [] : todayEvents(shabbatHd)
      .filter(e => e.getFlags() & (flags.SPECIAL_SHABBAT | flags.CHAG | flags.ROSH_CHODESH))
      .map(e => stripNikud(e.render('he'))).slice(0, 2)), ...parashaExtras(shabbatHd).map(escapeText)];
    const rows = [];
    // השעה המלאה של רשומה ביום שישי / בשבת — להדגשת התפילה הבאה
    const at = (dow, hm) => {
      const m = String(hm || '').match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      const d = new Date(dow === 5 ? ctx.friday : ctx.saturday);
      d.setHours(Number(m[1]), Number(m[2]), 0, 0);
      return d;
    };
    // כל המניינים שחלים ביום המבוקש, מכל החדרים ולפי השעה; טקסט גולמי מוצג כמו
    // שהוא. שם החדר מופיע רק כשתפילות השבת מתפרסות על יותר מחדר אחד.
    const perRoom = new Set();
    const add = (label, key, dow) => {
      const found = [];
      for (const room of state.rooms) {
        for (const e of (room.shabbat[key] || [])) {
          const r = resolveTimeEntry(e, dow, ctx, dow === 5 ? ctx.friday : ctx.saturday);
          if (!r) continue;
          perRoom.add(room);
          const note = key === 'arvitMotzashOffsets' ? withLevana(r.note, ctx.saturday, r.time) : r.note;
          found.push({ label, note, room: room.name, shown: r.label || showT(r.time), at: at(dow, r.time) });
        }
      }
      rows.push(...found.sort((a, b) => (a.at || 0) - (b.at || 0)));
    };
    const addFixed = (label, d) => rows.push({ label, shown: showT(fmtTime(d)), at: d });
    // לפי הדקה המוצגת: שני זמנים באותה דקה נשארים בסדר שבו נוספו
    const byMinute = (a, b) => Math.floor((+a.at || 0) / 60000) - Math.floor((+b.at || 0) / 60000);
    addFixed(T('display.shabbat.candles', 'הדלקת נרות'), ctx.candle);
    add(T('display.prayer.minchaErev', 'מנחה ערב שבת'), 'minchaErevOffsets', 5);
    rows.sort(byMinute);   // יש מתפללים מנחה אחרי ההדלקה
    const speaker = speakerText(ctx.saturday);
    if (speaker) rows.push({ speaker });
    add(T('display.prayer.arvitLeil', 'ערבית ליל שבת'), 'arvitLeil', 5);
    add(T('display.prayer.shacharit', 'שחרית'), 'shacharit', 6);
    add(T('display.prayer.mincha', 'מנחה'), 'mincha', 6);
    // מוצ״ש לפי השעה: צאת השבת, הערביות ור״ת — ר״ת לא מופיע לפני ערבית שקודמת לו
    const motzash = rows.length;
    addFixed(T('display.shabbat.havdalah', 'צאת השבת'), ctx.havdalah);
    if (ctx.havdalahRT) addFixed(T('display.shabbat.havdalahRT', 'צאת השבת (ר״ת)'), ctx.havdalahRT);
    add(T('display.prayer.arvitMotzash', 'ערבית מוצ״ש'), 'arvitMotzashOffsets', 6);
    rows.push(...rows.splice(motzash).sort(byMinute));
    return { ctx, rows, perRoom, par, special, molad: flag('moladTime') ? moladLines(shabbatHd) : [] };
  }

  // פרטי בית הכנסת שמולאו: [תווית, ערך, משמאל לימין]. לקוביית "פרטי בית הכנסת" ולמייל לקהילה
  function contactRows() {
    const c = state.config.contact || {};
    return [
      [T('display.contact.address', 'כתובת'), c.address, false],
      [T('display.contact.hotline', 'קו הודעות וצינתוקים'), c.hotline, true],
      [T('display.contact.phone', 'טלפון'), c.phone, true],
      [T('display.contact.email', 'מייל'), c.email, true],
      ...(c.funds || []).map(f => [
        [T('display.contact.fund', 'נדרים פלוס'), String(f.name || '').trim()].filter(Boolean).join(' · '), f.number, true]),
    ].filter(r => String(r[1] || '').trim());
  }

  // זמני השבת כטקסט פשוט, למייל שנשלח מהניהול
  function shabbatText() {
    const plain = (html) => { const d = document.createElement('div'); d.innerHTML = String(html || ''); return d.textContent.replace(/\s+/g, ' ').trim(); };
    const { ctx, rows, perRoom, par, special, molad } = shabbatContent();
    const parasha = plain(par ? stripNikud(par) : ''), en = uiLang() === 'en';
    // "פרשת שמות" → "שבת פרשת שמות"; בשבת של חג אין פרשה, והשם מגיע מהמיוחד של השבת
    const title = `${en ? 'Shabbos' : 'שבת'} ${parasha || plain(special[0])}`.trim();
    const extra = special.map(plain).filter(x => x && !title.includes(x)).join(' · ');
    const lines = [title, ...(extra ? [extra] : []), ''];
    for (const r of rows) {
      if (r.speaker) { lines.push(plain(escapeText(r.speaker))); continue; }
      const room = r.room && perRoom.size > 1 ? ` · ${r.room}` : '';
      lines.push(`${r.label}${room}${r.note ? ` (${r.note})` : ''}: ${plain(r.shown)}`);
    }
    // סוף זמן ק״ש של השבת, לפי מה שמוצג בלוח
    const zm = zmanimOn(ctx.saturday), shma = ['sofZmanShmaMGA', 'sofZmanShma']
      .filter(k => state.config.displayedZmanim?.[k] && zm[k]?.time)
      .map(k => `${T(`display.zmanim.${k}`, ZMANIM_DEFS.find(d => d.key === k).label)}: ${plain(showT(zm[k].time))}`);
    if (shma.length) lines.push('', ...shma);
    if (molad.length) lines.push('', ...molad.map(plain));
    const name = state.config.synagogueName || '';
    lines.push('', ...(name ? [name] : []), ...contactRows().map(([label, value]) => `${label}: ${String(value).trim()}`));
    return { subject: `${en ? 'Zmanim' : 'זמני'} ${title}${name ? ` · ${name}` : ''}`, text: lines.join('\n') };
  }

  function eventAppliesToday(ev, hdateToday, gregTodayStr) {
    if (ev.dateType === 'hebrew') {
      if (!ev.hebrewDay || !ev.hebrewMonth) return false;
      return hebMonthMatches(ev.hebrewMonth, hdateToday) &&
        Number(ev.hebrewDay) === hdateToday.getDate();
    }
    return ev.date === gregTodayStr;
  }

  // date — רק כשבונים יום אחר; בלעדיו היום, עם התאריך העברי שמתחלף בשקיעה
  function applySpecialEventsToRoom(rows, room, date) {
    const hdate = date ? new HDate(date) : getEffectiveHDate();
    const gregToday = localDateStr(date);
    const dow = (date || now()).getDay();
    // זמני החג נפתרים באותו מנגנון של חדרי התפילה, ולכן "20 דק׳ לפני השקיעה"
    // עובד גם כאן. ההקשר של שבת נדרש רק לבסיסים של הדלקת נרות/צאת השבת.
    const ctx = (dow === 5 || dow === 6) ? computeShabbatContext() : null;
    for (const ev of state.specialEvents) {
      if (!eventAppliesToday(ev, hdate, gregToday)) continue;
      for (const t of (ev.times || [])) {
        if (!t || !t.label) continue;
        if (t.roomId && t.roomId !== '*' && t.roomId !== room.id) continue;
        // באירוע יש תאריך אחד, ולכן בוררי הימים של הרשומה לא רלוונטיים כאן
        const r = resolveTimeEntry(t.days ? { ...t, days: [] } : t, dow, ctx, date);
        if (!r) continue;
        const matches = rows.filter(x => x.group === t.label);
        if (matches.length) {
          rows.forEach(x => {
            if (x.group !== t.label) return;
            x.time = r.time;
            x.relative = r.relative;
            x.note = r.note;
            if (r.label) x.label = r.label; else delete x.label;
          });
        } else {
          rows.push({ group: t.label, time: r.time, relative: r.relative, label: r.label, note: r.note, eventName: ev.name });
        }
      }
    }
    return rows;
  }

  // סדר הקבוצות בלוח התפילות — לפי סדר היום: ערב שבת קודם לשבת עצמה
  // לפי המפתח, כדי שהסדר יישמר גם כשהשמות מתורגמים
  const PRAYER_ORDER = [
    ['minchaErev', 'מנחה ערב שבת'], ['kabbalat', 'קבלת שבת'], ['arvitLeil', 'ערבית ליל שבת'],
    ['shacharit', 'שחרית'], ['shacharitShab', 'שחרית שבת'],
    ['mincha', 'מנחה'], ['minchaShab', 'מנחה שבת'],
    ['arvit', 'ערבית'], ['arvitMotzash', 'ערבית מוצ״ש'],
  ].map(([k, he]) => () => T(`display.prayer.${k}`, he));
  const prayerOrderIdx = (name) => {
    const i = PRAYER_ORDER.findIndex(f => f() === name);
    return i < 0 ? 99 : i;
  };

  function currentEventName() {
    const hdate = getEffectiveHDate();
    const gregToday = localDateStr();
    const match = state.specialEvents.find(ev => eventAppliesToday(ev, hdate, gregToday) && ev.name);
    return match ? match.name : '';
  }

  function renderTefillot() {
    const container = document.createElement('div');
    const commit = () => commitHtml(qs('#tefillot-rooms'), container, qs('.tefillot-card'));
    if (!state.rooms.length) {
      container.innerHTML = '<div class="empty-state">לא הוגדרו חדרי תפילה</div>';
      commit();
      return;
    }

    const now = new Date(Date.now() + tzShift());
    const dow = now.getDay();
    const isShabbat = dow === 6;
    const isErevShabbat = dow === 5;
    const shabbatCtx = (isShabbat || isErevShabbat) ? computeShabbatContext() : null;

    let title = isShabbat || isErevShabbat
      ? T('display.card.tefillotShabbat', 'זמני תפילות שבת')
      : T('display.card.tefillot', 'זמני תפילות');
    const eventName = currentEventName();
    // שם האירוע הוא תוכן של הגבאי ולכן נשאר כמו שנכתב, בכל שפה
    if (eventName) title = `${T('display.card.tefillot', 'זמני תפילות')} — ${eventName}`;
    qs('#tefillot-title').textContent = _blockTitles.get('tefillot') || title;

    // Shared shabbat row at top
    if (shabbatCtx) {
      const shared = document.createElement('div');
      shared.className = 'shabbat-shared';
      shared.innerHTML = `
        <div><span>הדלקת נרות</span><b>${showT(fmtTime(shabbatCtx.candle))}</b></div>
        <div><span>צאת השבת</span><b>${showT(fmtTime(shabbatCtx.havdalah))}</b></div>
      `;
      container.appendChild(shared);
    }

    // Gather minyans by prayer group from every room
    const byGroup = new Map();
    for (const room of state.rooms) {
      const raw = (isShabbat || isErevShabbat) ? buildShabbatRows(room, shabbatCtx) : buildWeekdayRows(room);
      applySpecialEventsToRoom(raw, room);
      for (const r of raw) {
        const list = byGroup.get(r.group) || [];
        list.push({ ...r, roomName: room.name });
        byGroup.set(r.group, list);
      }
    }

    // צום היום — שורה משותפת כמו הדלקת נרות
    const fast = fastTimesToday(getEffectiveHDate());
    if (fast) {
      const shared = document.createElement('div');
      shared.className = 'shabbat-shared fast-line';
      shared.innerHTML =
        (fast.start ? `<div><span>תחילת הצום</span><b>${fast.start}</b></div>` : '') +
        (fast.end ? `<div><span>סיום הצום</span><b>${fast.end}</b></div>` : '');
      container.appendChild(shared);
    }

    const groupIdx = ([name, list]) => {
      const i = prayerOrderIdx(name);
      return i < 99 ? i : Math.min(99, ...list.map(m => m.order ?? 99));
    };
    const groups = [...byGroup.entries()].sort((a, b) => groupIdx(a) - groupIdx(b));
    const showRoomCol = state.rooms.length > 1;
    const next = flag('nextHighlight') ? nextMinyan() : null;
    const hidePast = flag('hidePast');
    const nowMin = now.getHours() * 60 + now.getMinutes();
    // מי דורש בליל שבת — אחרי מנחה ולפני ערבית
    let speaker = shabbatCtx ? speakerText(shabbatCtx.saturday) : '';
    const addSpeaker = () => {
      if (speaker) container.appendChild(Object.assign(document.createElement('div'), { className: 'speaker-line', textContent: speaker }));
      speaker = '';
    };
    for (const [group, minyans] of groups) {
      if (prayerOrderIdx(group) >= 2) addSpeaker();
      minyans.sort((a, b) => parseTime(a.time) - parseTime(b.time));
      const visible = hidePast ? minyans.filter(m => !(parseTime(m.time) < nowMin && (m.day == null || m.day === dow))) : minyans;
      if (!visible.length) continue;
      const block = document.createElement('div');
      block.className = 'prayer-block';
      const rowsHtml = visible.map(m => {
        const mins = parseTime(m.time);
        const isNext = next && next.group === group && next.time === m.time && next.roomName === m.roomName;
        const isPast = flag('nextHighlight') && !isNaN(mins) && mins < nowMin && (m.day == null || m.day === dow);
        const badge = isNext ? untilBadge(parseHM(next.time)) : '';
        const shown = m.label ? `<span class="ptime-text">${m.label}</span>` : (showT(m.time) || '—');
        return `<tr class="${isNext ? 'next-minyan' : isPast ? 'past-minyan' : ''}"><td class="ptime">${shown}${badge}${noteHtml(m.note)}</td>${showRoomCol ? `<td class="proom">${m.roomName}</td>` : ''}</tr>`;
      }).join('');
      block.innerHTML = `<h3>${group}</h3><table><tbody>${rowsHtml}</tbody></table>`;
      container.appendChild(block);
    }
    addSpeaker();
    if (!container.querySelector('.prayer-block')) {
      container.insertAdjacentHTML('beforeend', '<div class="empty-state">אין עוד תפילות היום</div>');
    }

    commit();
  }

  // כל המניינים של היום (או של date), שטוחים — לחישוב "התפילה הבאה".
  // הקשר השבת מחושב מהיום, ולכן date יכול להיות היום או מחר בלבד.
  function allMinyansOn(date) {
    const day = date || now();
    const dow = day.getDay();
    const shabbat = dow === 6 || dow === 5;
    const ctx = shabbat ? computeShabbatContext() : null;
    const out = [];
    for (const room of state.rooms) {
      // בשישי ובשבת רק התפילות של היום עצמו (לא שחרית שבת בשישי, ולא קבלת שבת בשבת).
      // שחרית של יום שישי היא שחרית של חול, ולכן היא נכנסת כאן אף שבלוח מוצגות תפילות שבת.
      let raw = shabbat ? buildShabbatRows(room, ctx, day).filter(r => r.day == null || r.day === dow) : buildWeekdayRows(room, day);
      if (dow === 5) {
        const fridayShacharit = [];
        pushEntries(fridayShacharit, room.weekday.shacharit, T('display.prayer.shacharit', 'שחרית'), dow, ctx, { date: day });
        raw = fridayShacharit.concat(raw);
      }
      applySpecialEventsToRoom(raw, room, date);
      for (const r of raw) if (!isNaN(parseTime(r.time))) out.push({ ...r, roomName: room.name });
    }
    return out.sort((a, b) => parseTime(a.time) - parseTime(b.time));
  }

  function nextMinyan() {
    const now = new Date(Date.now() + tzShift());
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const m = allMinyansOn().find(r => parseTime(r.time) >= nowMin);
    if (!m) return null;
    return m;
  }

  // אחרי התפילה האחרונה של היום: שחרית הראשונה של מחר (ואם לא הוגדרה — התפילה
  // הראשונה). רק לקוביית הספירה לאחור; הלוח ממשיך להדגיש תפילות של היום בלבד.
  function firstMinyanTomorrow() {
    const date = now();
    date.setDate(date.getDate() + 1);
    date.setHours(12, 0, 0, 0);
    const all = allMinyansOn(date);
    const names = [T('display.prayer.shacharit', 'שחרית'), T('display.prayer.shacharitShab', 'שחרית שבת')];
    const m = all.find(r => names.includes(r.group)) || all[0];
    return m ? { ...m, tomorrow: true } : null;
  }

  // "בעוד X דק׳" — אותן דקות שמראה שעון הספירה לאחור (מעוגל למטה, לפי השניות).
  // השעה נשמרת על התג ו-tickClocks מעדכן אותו כל שנייה, כדי ששניהם לא ייפרדו.
  function untilText(ms) {
    if (ms <= 0) return T('display.next.now', 'עכשיו');
    const minutes = Math.floor(ms / 60000);
    if (!minutes) return T('display.next.underMinute', 'פחות מדקה');
    if (minutes < 60) return T('display.next.in', `בעוד ${minutes} דק׳`, { min: minutes });
    const h = Math.floor(minutes / 60), mm = minutes % 60;
    return mm ? T('display.next.inHours', `בעוד ${h} שע׳ ו-${mm} דק׳`, { h, min: mm })
      : T('display.next.inHoursExact', `בעוד ${h} שע׳`, { h });
  }
  const untilBadge = (target) =>
    `<span class="next-in" data-at="${target.getTime()}">${untilText(target - now())}</span>`;

  // ---------- memorial ----------
  // שם החודש מהניהול הוא בלי ניקוד ("אלול"), ומ-hebcal עם ניקוד ("אֱלוּל").
  // בלי הנרמול הזה אף יארצייט לא היה מזוהה ביומו.
  const monthKey = (v) => stripNikud(String(v || ''))
    .replace(/["'\u05f3\u05f4]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

  function hebMonthMatches(value, hdate) {
    const em = monthKey(value);
    if (!em) return false;
    if (em === monthKey(hebMonth(hdate)) || em === monthKey(hdate.getMonthName())) return true;
    return Number(String(value).trim()) === hdate.getMonth();
  }

  function hebrewDateMatches(entry, hdate) {
    if (!entry.hebrewMonth || !entry.hebrewDay) return false;
    return hebMonthMatches(entry.hebrewMonth, hdate) &&
      Number(entry.hebrewDay) === hdate.getDate();
  }

  function renderMemorial() {
    const list = document.createElement('ul');
    const card = qs('#memorial-card');
    if (!state.memorial.length) { card.style.display = 'none'; return; }
    card.style.display = '';
    const today = getEffectiveHDate();
    const items = [...state.memorial]
      .map(e => ({ ...e, _today: hebrewDateMatches(e, today) }))
      .filter(e => !e.onlyOnDay || e._today);   // "רק ביום היארצייט"
    if (!items.length) { card.style.display = 'none'; return; }
    items.sort((a, b) => {
      if (a._today && !b._today) return -1;
      if (!a._today && b._today) return 1;
      return (a.name || '').localeCompare(b.name || '', 'he');
    });
    for (const entry of items.slice(0, 60)) {
      const li = document.createElement('li');
      const dateStr = entry.hebrewDay && entry.hebrewMonth
        ? (uiLang() === 'en'
          ? `${entry.hebrewDay} ${MONTH_EN[entry.hebrewMonth] || entry.hebrewMonth}`
          : `${hebDay(entry.hebrewDay)} ${entry.hebrewMonth}`)
        : '';
      li.innerHTML = `
        <span class="mem-name${entry._today ? ' mem-today' : ''}">${entry.name || ''}</span>
        <span class="mem-date">${dateStr}</span>
      `;
      list.appendChild(li);
    }
    commitHtml(qs('#memorial-list'), list, card);
  }

  function renderAnnouncements() {
    const container = qs('#announcements-container');
    const ticker = qs('#announcements-ticker');
    const today = localDateStr();
    const active = state.announcements.filter(a => {
      const startOk = !a.startDate || a.startDate <= today;
      const endOk = !a.endDate || a.endDate >= today;
      return startOk && endOk && a.text;
    });
    if (!active.length) { container.style.display = 'none'; return; }
    container.style.display = 'block';
    const text = active.map(a => a.text).join('   •   ');
    if (ticker.textContent !== text) ticker.textContent = text;
    requestAnimationFrame(() => fitTicker());
  }

  // מהירות קבועה ולא זמן קבוע: עם 30 שניות לסיבוב, כל הודעה שנוספה האיצה את הפס.
  // מילה חוצה את הפס בכ-20 שניות, וההשהיה השלילית מתחילה כשחצי הפס כבר מלא —
  // אחרת אחרי כל החלפת מסך הוא נשאר ריק עד שהטקסט נכנס מהקצה
  // restarted — הפס הועבר לקובייה אחרת והאנימציה התחילה מההתחלה: ממשיכים מאותו מקום
  const TICKER_SPEED = { slower: 0.4, slow: 0.65, normal: 1, fast: 1.5, faster: 2.2 };
  let _tickerStart = null;
  function fitTicker(restarted = false) {
    const container = qs('#announcements-container');
    const ticker = qs('#announcements-ticker');
    const cw = container && container.clientWidth;
    if (!cw) return;
    // הודעה שנכנסת כולה לא רצה. המדידה על הטקסט עצמו, בלי הריפוד של הריצה
    const range = document.createRange(); range.selectNodeContents(ticker);
    const fits = range.getBoundingClientRect().width <= cw * 0.96;
    container.classList.toggle('fits', fits);
    if (fits) return;
    const mode = container.closest('.screen-block')?._block?.scroll || state.config?.design?.tickerSpeed;
    const speed = cw / 20 * (TICKER_SPEED[mode] || 1);
    const secs = Number((ticker.scrollWidth / speed).toFixed(1)), dur = `${secs}s`;
    const changed = ticker.style.animationDuration !== dur;
    if (!changed && !restarted) return;
    const now = performance.now() / 1000;
    if (changed || _tickerStart == null) {
      _tickerStart = now - cw * 0.5 / speed;
      // אנימציה שכבר רצה ממשיכה לספור מתחילתה; מתחילים אותה מחדש כדי שההשהיה תהיה מדויקת
      ticker.style.animationName = 'none';
      void ticker.offsetWidth;
      ticker.style.animationName = '';
      ticker.style.animationDuration = dur;
    }
    ticker.style.animationDelay = `-${((now - _tickerStart) % secs).toFixed(2)}s`;
  }

  const showUpcoming = () => !state.config || !state.config.display || state.config.display.showUpcoming !== false;

  function renderUpcoming() {
    // הגדרה: "אירוע קרוב" אפשר לכבות. במצב מסכים הקובייה פשוט לא מצוירת.
    document.body.classList.toggle('no-upcoming', !showUpcoming());
    if (!showUpcoming()) { qs('#upcoming-event').textContent = ''; return; }
    try {
      const now = new Date(Date.now() + tzShift());
      const hdate = getEffectiveHDate();
      const end = new HDate(new Date(now.getTime() + 14 * 86400000));
      const loc = uiLang();
      const events = HebrewCalendar.calendar({
        start: hdate, end, il: inIsrael(), locale: loc === 'en' ? 'ashkenazi' : loc,
        candlelighting: false, sedrot: false, omer: false,
      });
      const upcoming = events.find(e => (e.getFlags() & FLAG_CHAG));
      if (!upcoming) { qs('#upcoming-event').textContent = ''; return; }
      // בעברית hebcal מחזיר למשל "רֹאשׁ הַשָּׁנָה 5787": מורידים ניקוד וכותבים
      // את השנה באותיות. באנגלית השם כבר קריא כמו שהוא.
      const name = loc === 'en'
        ? upcoming.render('ashkenazi').trim()
        : upcoming.render('he')
          .replace(/[\u0591-\u05C7]/g, '')
          .replace(/\b5\d{3}\b/, y => hebDay(Number(y) % 1000))
          .trim();
      const days = upcoming.getDate().abs() - hdate.abs();
      const line = days <= 0 ? T('display.upcoming.today', `${name} · היום`, { name })
        : days === 1 ? T('display.upcoming.tomorrow', `${name} · מחר`, { name })
        : T('display.upcoming.in', `${name} · בעוד ${days} ימים`, { name, days });
      qs('#upcoming-event').textContent = line;
    } catch { /* ignore */ }
  }

  // שפת הצג היא הגדרה של בית הכנסת ולא של הדפדפן — על מסך בקיר אין מי שילחץ.
  function applyLang() {
    const want = state.config?.display?.lang === 'en' ? 'en' : 'he';
    if (!window.SB_I18N || window.SB_I18N.lang === want) return;
    window.SB_I18N.setLang(want);
    // תוויות הזמנים, התאריך העברי והפרשה כבר צוירו בשפה הקודמת — מציירים שוב.
    // הדגל מונע לולאה: applyDesign קורא לכאן, וכאן חוזרים רק לציור.
    if (!_langSwitching && state.config) {
      _langSwitching = true;
      try { lightRefresh(); safe('upcoming', renderUpcoming); applyScreens(); } finally { _langSwitching = false; }
    }
  }
  let _langSwitching = false;

  function applyDesign() {
    if (!state.config) return;
    applyLang();
    // הקטלוג המשותף (js/presets.js) משלים כל שדה חסר מהמראה שנבחר,
    // כך שהגדרות ישנות ממשיכות לעבוד וגם design ריק מקבל מראה סביר.
    const d = window.SB_PRESETS
      ? window.SB_PRESETS.resolveDesign(state.config.design)
      : { theme: 'dark', layout: '3col', style: 'classic', font: 'classic', accent: '', scale: 1,
          backgroundImage: '', backgroundOverlay: 0.45, ...(state.config.design || {}) };

    document.body.setAttribute('data-theme', d.theme);
    document.documentElement.setAttribute('data-theme', d.theme);
    const root = qs('#display-root');
    if (root) {
      root.setAttribute('data-layout', d.layout);
      root.setAttribute('data-style', d.style);
      document.body.setAttribute('data-board-style', d.style);
      root.setAttribute('data-font', d.font || 'classic');
      // גופנים שלא נטענים מראש עם הדף (display.html) — רק למי שבחר בהם
      if (d.font === 'elegant' || d.style === 'gilded') ensureFont('elegant', 'family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600;1,700&family=Inter:wght@200;300;400;500;600');
      const P = window.SB_PRESETS;
      // ל"אלגנטי" יש כללים משלו (gilded.css); כל שאר הגופנים הנטענים — דרך --font-main
      const main = useFont(d.font);
      const webfont = !!(main?.load || main?.url) && main.id !== 'elegant';
      root.toggleAttribute('data-webfont', webfont);
      root.style.setProperty('--font-main', webfont ? main.sample : '');
      for (const part of P?.FONT_PARTS || []) {
        const f = useFont(d.fonts?.[part.id]);
        root.toggleAttribute(`data-font-${part.id}`, !!f);
        root.style.setProperty(`--font-${part.id}`, f ? f.sample : '');
      }
      root.style.setProperty('--fs', String(d.scale || 1));
      root.style.setProperty('--fs-base', String(d.scale || 1));   // לקובייה עם גודל משלה
      // כותרות הקוביות (--ts) ושם בית הכנסת (--hs), ביחס לגודל הטקסט
      for (const [v, n] of [['--ts', d.titleScale], ['--hs', d.headerScale]]) {
        root.style.setProperty(v, String(n || 1));
        root.style.setProperty(`${v}-base`, String(n || 1));
      }
    }
    applyDensity();
    let css = document.getElementById('custom-css');
    if (!css) { css = Object.assign(document.createElement('style'), { id: 'custom-css' }); document.head.appendChild(css); }
    let customCss = d.customCss || '';
    for (const [url, uri] of Object.entries(_offline?.media || {})) customCss = customCss.split(url).join(uri);
    if (css.textContent !== customCss) css.textContent = customCss;

    // לוגו בכותרת (במצב מסכים קוביית לוגו נפרדת מסתירה אותו דרך body.logo-block)
    // התמונה נוצרת רק כשיש לוגו להציג
    const logoUrl = (d.logo && d.logo.url || '').trim();
    let logoEl = qs('#header-logo');
    if (!logoUrl || !state.config.display?.headerLogo) logoEl?.remove();
    else {
      if (!logoEl) {
        logoEl = Object.assign(document.createElement('img'), { id: 'header-logo', className: 'header-logo', alt: '' });
        qs('.brand')?.prepend(logoEl);
      }
      if (logoEl.getAttribute('src') !== logoUrl) logoEl.src = logoUrl;
    }

    // צבע הדגשה מותאם: inline על ה-html גובר על הערכה, ריק = צבע הערכה
    // גם על body: הערכות מגדירות את --accent על html ועל body, וזו של body גוברת על
    // כל מה שבתוכה — בלי זה צבע ההדגשה שנבחר בניהול לא הגיע לצג בכלל
    for (const n of [document.documentElement, document.body]) {
      if (d.accent) n.style.setProperty('--accent', d.accent);
      else n.style.removeProperty('--accent');
    }

    const bgImage = (d.backgroundImage || '').trim();
    if (bgImage) {
      const safeUrl = bgImage.replace(/["'\\)]/g, '');
      const fits = {
        cover:   ['cover', 'no-repeat', 'center'],
        contain: ['contain', 'no-repeat', 'center'],
        stretch: ['100% 100%', 'no-repeat', 'center'],
        tile:    ['auto', 'repeat', 'center'],
      };
      const [size, repeat, pos] = fits[d.backgroundFit] || fits.cover;
      document.body.style.setProperty('--custom-bg-url', `url("${safeUrl}")`);
      document.body.style.setProperty('--bg-overlay', String(Math.min(0.9, Math.max(0, d.backgroundOverlay))));
      document.body.style.setProperty('--bg-size', size);
      document.body.style.setProperty('--bg-repeat', repeat);
      document.body.style.setProperty('--bg-pos', pos);
      document.body.style.setProperty('--bg-blur', `${Math.min(20, Math.max(0, d.backgroundBlur || 0))}px`);
      document.body.setAttribute('data-custom-bg', '1');
    } else {
      document.body.removeAttribute('data-custom-bg');
      for (const v of ['--custom-bg-url', '--bg-overlay', '--bg-size', '--bg-repeat', '--bg-pos', '--bg-blur'])
        document.body.style.removeProperty(v);
    }
  }

  // ================= קוביות חדשות =================
  // נבנות מחדש בכל ציור מסך. renderDynamicBlocks() מעדכן אותן כל דקה,
  // tickClocks() כל שנייה, והסבב (הקדשות/טקסטים) לפי display.textsSeconds.

  const blockTitle = (type) => (P && P.BLOCKS.find(b => b.type === type)?.name) || type;

  // כותרת מותאמת אישית לקובייה, אם הגבאי הגדיר אחת
  const _blockTitles = new Map();
  const cardTitle = (block, fallback) => {
    const t = block && typeof block.title === 'string' ? block.title.trim() : '';
    return t || fallback;
  };

  // scroll: התוכן נעטף בחלון גלילה כמו בזמני היום, ונגלל כשהוא לא נכנס בקובייה.
  // הגלילה עצמה מופעלת ב-paintScreen / rerenderBlocks אחרי שהקובייה נצבעה.
  function mkCard(type, title, extraClass = '', scroll = false) {
    const card = document.createElement('section');
    card.className = `card blk blk-${type} ${extraClass}`.trim();
    if (title) { const h = document.createElement('h2'); h.textContent = title; card.appendChild(h); }
    const body = document.createElement('div');
    body.className = 'blk-body';
    if (scroll) {
      const viewport = document.createElement('div');
      viewport.className = 'blk-viewport scroll-viewport';
      const inner = document.createElement('div');
      inner.className = 'scroll-inner';
      inner.appendChild(body);
      viewport.appendChild(inner);
      card.appendChild(viewport);
    } else {
      card.appendChild(body);
    }
    return { card, body };
  }

  // גודל טקסט לפי ממדי הקובייה — לשעונים ותאריכים שצריכים למלא את המקום
  function fitFont(el, wrap, wFrac, hFrac) {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    el.style.fontSize = `${Math.max(12, Math.min(w * wFrac, h * hFrac) * (Number(wrap._block?.scale) || 1))}px`;
  }

  // גופן נוסף שנטען רק כשקובייה צריכה אותו (למשל שעון "לד")
  function ensureFont(name, query) {
    if (_offline) return;   // הגופנים הנוספים מוטמעים בקובץ הייצוא
    const id = `font-${name}`;
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    document.head.appendChild(link);
  }

  // גופן מהקטלוג לפי מזהה, כולל טעינה אם הוא לא נטען עם הדף
  function useFont(id) {
    const P = window.SB_PRESETS;
    const f = P?.byId(P.FONTS, id);
    if (f?.load) ensureFont(f.id, f.load);
    if (f?.url) P.loadUploadedFont(f, _offline?.media?.[f.url]);
    return f;
  }

  // לוח שעון אנלוגי: classic (שנתות), numbers, roman, hebrew (אותיות), minimal, modern (נקודות)
  function analogClockSvg(face, showSec) {
    const pt = (r, i, n = 12) => { const a = i * 2 * Math.PI / n; return [50 + r * Math.sin(a), 50 - r * Math.cos(a)]; };
    const line = (cls, r1, r2, i, n, w) => { const [x1, y1] = pt(r1, i, n), [x2, y2] = pt(r2, i, n); return `<line class="${cls}" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke-width="${w}"/>`; };
    const NUMS = { numbers: [...Array(12)].map((_, i) => String(i + 1)),
      roman: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'],
      hebrew: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב'] };
    let marks = '';
    if (face === 'minimal') {
      for (let i = 0; i < 4; i++) marks += line('tick tick-big', 38, 45, i, 4, 2.4);
    } else if (face === 'modern') {
      for (let i = 0; i < 12; i++) { const [x, y] = pt(42, i); marks += `<circle class="dot ${i % 3 === 0 ? 'dot-big' : ''}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${i % 3 === 0 ? 2.4 : 1.3}"/>`; }
    } else if (NUMS[face]) {
      for (let i = 0; i < 60; i++) if (i % 5) marks += line('tick tick-min', 44, 46, i, 60, 0.6);
      for (let i = 0; i < 12; i++) { const [x, y] = pt(36, i + 1); marks += `<text class="num ${face === 'roman' ? 'num-roman' : ''}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="middle" dominant-baseline="central">${NUMS[face][i]}</text>`; }
      for (let i = 0; i < 12; i++) marks += line('tick tick-big', 43, 46, i, 12, 1.6);
    } else {
      for (let i = 0; i < 60; i++) if (i % 5) marks += line('tick', 43, 45, i, 60, 0.6);
      for (let i = 0; i < 12; i++) marks += line(`tick ${i % 3 === 0 ? 'tick-big' : ''}`, i % 3 === 0 ? 39 : 41, 45, i, 12, i % 3 === 0 ? 2.2 : 1.2);
    }
    const bold = face === 'modern' || face === 'minimal';
    return `<svg viewBox="0 0 100 100" aria-label="שעון">
      <circle class="face" cx="50" cy="50" r="47" stroke-width="${face === 'minimal' ? 0.8 : 1.5}"/>
      ${marks}
      <line class="hand hand-h" x1="50" y1="${bold ? 54 : 50}" x2="50" y2="${bold ? 28 : 26}" stroke-width="${bold ? 5 : 4}"/>
      <line class="hand hand-m" x1="50" y1="${bold ? 54 : 50}" x2="50" y2="${bold ? 17 : 16}" stroke-width="${bold ? 3.4 : 2.6}"/>
      ${showSec ? '<line class="hand hand-sec" x1="50" y1="56" x2="50" y2="12" stroke-width="1"/>' : ''}
      <circle class="pin" cx="50" cy="50" r="${bold ? 3 : 2.2}"/>
    </svg>`;
  }

  const _blockRenderers = {
    clock(block, wrap) {
      const analog = block.variant === 'analog';
      const showSec = block.seconds !== false;
      const face = String(block.face || (analog ? 'classic' : 'plain'));
      const { card, body } = mkCard('clock', cardTitle(block, ''), `clock-${analog ? 'analog' : 'digital'} face-${face}`);
      if (analog) {
        body.innerHTML = analogClockSvg(face, showSec);
      } else {
        if (face === 'seven') ensureFont('Orbitron', 'family=Orbitron:wght@700');
        const digits = face === 'flip'
          ? `<div class="big-time flip"><span class="fd" data-d="0">0</span><span class="fd" data-d="1">0</span><i>:</i><span class="fd" data-d="2">0</span><span class="fd" data-d="3">0</span>${showSec ? '<span class="fd fd-s" data-d="4">0</span><span class="fd fd-s" data-d="5">0</span>' : ''}</div>`
          : `<div class="big-time">${face === 'seven' ? '<span class="ghost">88:88</span>' : ''}<span class="bt-hm">00:00</span>${showSec ? '<small class="bt-s">00</small>' : ''}</div>`;
        const dateLine = block.showDate
          ? `<div class="bt-date">${hebDateText(getEffectiveHDate())} · ${dowName(now().getDay())}</div>` : '';
        body.innerHTML = digits + dateLine;
      }
      wrap.appendChild(card);
      if (!analog) {
        const hFrac = block.showDate ? 0.42 : 0.62;
        const bt = body.querySelector('.big-time');
        fitFont(bt, wrap, face === 'flip' ? (showSec ? 0.16 : 0.24) : (showSec ? 0.3 : 0.38), hFrac);
        // גופנים רחבים (לד, קלפים) וקוביות צרות: מכווצים עד שהשעה נכנסת ברוחב
        const avail = wrap.clientWidth * 0.9;
        if (avail && bt.scrollWidth > avail) bt.style.fontSize = `${Math.max(12, parseFloat(bt.style.fontSize) * avail / bt.scrollWidth)}px`;
        const d = body.querySelector('.bt-date'); if (d) fitFont(d, wrap, 0.065, 0.12);
      }
      tickClocks();
    },
    date(block, wrap) {
      const { card, body } = mkCard('date', cardTitle(block, ''));
      const hdate = getEffectiveHDate();
      const now = new Date(Date.now() + tzShift());
      const par = [findParashaText(hdate), ...parashaExtras(hdate.getDay() === 6 ? hdate : hdate.onOrAfter(6))]
        .filter(Boolean).map(escapeText).join(' · ');
      body.innerHTML = `<div class="d-heb">${hebDateText(hdate)}</div>
        <div class="d-greg">${dowName(now.getDay())}, ${now.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        ${par ? `<div class="d-parasha">${stripNikud(par)}</div>` : ''}`;
      wrap.appendChild(card);
      fitFont(body.querySelector('.d-heb'), wrap, 0.085, 0.3);
      fitFont(body.querySelector('.d-greg'), wrap, 0.045, 0.16);
      const p = body.querySelector('.d-parasha'); if (p) fitFont(p, wrap, 0.05, 0.18);
      // היחסים לא יודעים על מרווח השורות ועל המסגרת של הסגנון (פנינה, מעוטר) —
      // ושורת הפרשה נחתכה בתחתית. מקטינים את שלושתן יחד עד שהכל נכנס.
      const lines = [...body.children];
      for (let i = 0; i < 20 && body.scrollHeight > body.clientHeight + 1; i++) {
        for (const l of lines) l.style.fontSize = `${Math.max(10, parseFloat(l.style.fontSize) * 0.93)}px`;
      }
    },
    // הגדרות הקובייה: fixedParasha (ברירת מחדל כן) — שם השבת והפרשה נשארים ככותרת
    // מעל הגלילה; next — '' לפי "הדגשת התפילה הבאה" הכללית, 'on' / 'off';
    // rows — 'zmanim' מצייר את השורות בעיצוב של זמני היום (לפי סגנון הלוח).
    shabbat(block, wrap) {
      const { card, body } = mkCard('shabbat', cardTitle(block, T('display.card.shabbat', 'שבת קודש')), '', true);
      try {
        const { rows, perRoom, par, special, molad } = shabbatContent();

        // התפילה הבאה — רק בשישי ובשבת, כשהזמנים הם של היום עצמו
        const now = new Date(Date.now() + tzShift());
        const nextOn = block.next === 'on' || (block.next !== 'off' && flag('nextHighlight'));
        const live = nextOn && (now.getDay() === 5 || now.getDay() === 6);
        const today = now.toDateString();
        const next = live
          ? rows.filter(r => r.at && r.at.toDateString() === today && r.at >= now).sort((a, b) => a.at - b.at)[0]
          : null;
        const cls = (r) => !live ? '' : r === next ? 'next-minyan' : (r.at && r.at < now ? 'past-minyan' : '');
        const badge = (r) => r === next ? untilBadge(r.at) : '';
        const name = (r) => r.label + (r.room && perRoom.size > 1 ? ` <small class="sh-room">${escapeText(r.room)}</small>` : '') + noteHtml(r.note);

        const parLine = [par && stripNikud(par), ...special].filter(Boolean).join(' · ');
        const parHtml = (parLine ? `<div class="sh-parasha">${parLine}</div>` : '') + (molad.length ? `<div class="sh-molad">${molad.map(x => `<div>${x}</div>`).join('')}</div>` : '');
        const rowsHtml = block.rows === 'zmanim'
          ? `<table class="sh-table"><tbody>${rows.map(r => r.speaker ? `<tr class="speaker-line"><td colspan="2">${escapeText(r.speaker)}</td></tr>` : `<tr class="${cls(r)}"><td>${name(r)}${badge(r)}</td><td>${r.shown}</td></tr>`).join('')}</tbody></table>`
          : rows.map(r => r.speaker ? `<div class="speaker-line">${escapeText(r.speaker)}</div>` : `<div class="sh-row ${cls(r)}"><span>${name(r)}${badge(r)}</span><b>${r.shown}</b></div>`).join('');
        if (block.fixedParasha !== false && parHtml) {
          card.querySelector('.blk-viewport').insertAdjacentHTML('beforebegin', parHtml);
          body.innerHTML = rowsHtml;
        } else {
          body.innerHTML = parHtml + rowsHtml;
        }
      } catch { body.innerHTML = '<div class="blk-empty">—</div>'; }
      wrap.appendChild(card);
    },
    today(block, wrap) {
      const inline = block.h <= 2;
      const { card, body } = mkCard('today', inline ? '' : cardTitle(block, T('display.card.today', 'היום')), inline ? 'blk-inline' : '', true);
      const hdate = getEffectiveHDate();
      const items = computeTodayItems(hdate).map(i => i.text);
      const fast = fastTimesToday(hdate, true);
      if (fast) items.push(`${fast.start ? T('display.mention.fastStart', 'תחילת הצום') + ' ' + fast.start : ''}${fast.start && fast.end ? ' · ' : ''}${fast.end ? T('display.mention.fastEnd', 'סיום הצום') + ' ' + fast.end : ''}`);
      const omer = findOmerText(hdate);
      if (omer) items.push(omer);
      body.innerHTML = items.length
        ? items.map(t => `<div class="td-item">${t}</div>`).join('')
        : `<div class="td-item">${stripNikud(hebDateText(hdate))} · ${T('display.today.regular', 'יום רגיל')}</div>`;
      wrap.appendChild(card);
    },
    learning(block, wrap) {
      const { card, body } = mkCard('learning', cardTitle(block, T('display.card.learning', 'לימוד יומי')), '', true);
      const ids = (state.config.display && Array.isArray(state.config.display.learning) && state.config.display.learning.length)
        ? state.config.display.learning : ['dafyomi'];
      if (!window.hebcal.DailyLearning || !window.hebcal.DailyLearning.getCalendars().length) {
        body.innerHTML = `<div class="blk-empty">${escapeText(T('display.loading', 'טוען…'))}</div>`;
        ensureLearning().then(() => renderDynamicBlocks());
      } else {
        const hdate = getEffectiveHDate();
        const rows = [];
        for (const id of ids) {
          const name = T(`display.learning.${id}`, (P && P.LEARNING.find(l => l.id === id)?.name) || id);
          try {
            const ev = window.hebcal.DailyLearning.lookup(id, hdate, true);
            if (!ev) continue;
            let text = uiLang() === 'en' ? ev.render('ashkenazi') : stripNikud(ev.render('he'));
            if (id === 'dafyomi') text = text.replace(/^[^:\d]{2,20}:\s*/, '');
            // hebcal מקדים את שם הספר, שכבר כתוב בעמודה שלצדו
            if (id === 'kitzurshulchanaruch') text = text.replace(/^(?:Kitzur Shulchan Arukh|קיצור שולחן ערוך)\s*/, '');
            rows.push(`<div class="ln-row"><span class="ln-name">${name}</span><span class="ln-val">${text}</span></div>`);
          } catch {}
        }
        body.innerHTML = rows.join('') || `<div class="blk-empty">${escapeText(T('display.learning.empty', 'אין לימוד להיום'))}</div>`;
      }
      wrap.appendChild(card);
    },
    dedications(block, wrap) {
      const { card, body } = mkCard('dedications', cardTitle(block, T('display.card.dedications', 'הקדשות וברכות')), '', true);
      const items = activeDedications();
      if (!items.length) body.innerHTML = `<div class="blk-empty">${escapeText(T('display.dedications.empty', 'אין הקדשות פעילות'))}</div>`;
      else {
        const i = _rotIndex % items.length;
        const it = items[i];
        const type = (P && P.DEDICATION_TYPES.find(t => t.id === it.type)) || { name: it.type || '', icon: '' };
        body.innerHTML = `<div class="dd-fade">
          <div class="dd-type">${type.icon} ${escapeText(type.id ? T(`display.dedication.${type.id}`, type.name) : type.name)}</div>
          <div class="dd-text">${escapeText(it.text)}</div>
          ${it.from ? `<div class="dd-by">${escapeText(it.from)}</div>` : ''}
          ${items.length > 1 ? `<div class="dd-dots">${items.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>` : ''}
        </div>`;
      }
      wrap.appendChild(card);
    },
    shiurim(block, wrap) {
      const { card, body } = mkCard('shiurim', cardTitle(block, T('display.card.shiurim', 'שיעורים')), '', true);
      const now = new Date(Date.now() + tzShift());
      const dow = now.getDay();
      const ctx = (dow === 5 || dow === 6) ? computeShabbatContext() : null;
      // לשיעור מותר להיקבע גם יחסית ("רבע שעה לפני מנחה"), ולכן הוא עובר דרך
      // אותו פותר של זמני התפילה. המיון תמיד לפי השעה המחושבת.
      const list = (dayIdx, date) => state.shiurim
        .filter(s => s && s.title)
        .map(s => {
          // בוררי הימים של השיעור הם בדיוק days של רשומת זמן, ולכן s עובר כמו שהוא
          if (Array.isArray(s.days) && s.days.length && !s.days.includes(dayIdx)) return null;
          const r = resolveTimeEntry(s, dayIdx, ctx, date);
          // שיעור בלי שעה עדיין מוצג, כפי שהיה קודם — רק בלי שעה לצדו
          if (!r) return s.type === 'relative' ? null : { ...s, time: '', shown: '' };
          // שעת סיום (רשות): "09:15–13:00". לטקסט גולמי ("אחרי מנחה") מוסיפים "עד 13:00"
          const end = /^\d{1,2}:\d{2}$/.test(s.endTime || '') ? showT(s.endTime) : '';
          const start = r.label || showT(r.time);
          return { ...s, time: r.time, note: r.note, shown: !end ? start
            : r.label ? `${start} ${T('display.shiurim.until', `עד ${end}`, { time: end })}` : `${start}–${end}` };
        })
        .filter(Boolean)
        .sort((a, b) => parseTime(a.time) - parseTime(b.time));
      const row = (s) => `<div class="sr-row"><span class="sr-time">${escapeText(s.shown || '')}</span><span class="sr-title">${escapeText(s.title)}</span>
        ${(s.lecturer || s.place || s.note) ? `<span class="sr-meta">${[s.lecturer, s.place, s.note].filter(Boolean).map(escapeText).join(' · ')}</span>` : ''}</div>`;
      const nextDay = new Date(now); nextDay.setDate(now.getDate() + 1);
      const today = list(dow), tomorrow = list((dow + 1) % 7, nextDay);
      let html = '';
      if (today.length) html += `<div class="sr-day">${escapeText(T('display.shiurim.today', 'היום'))}</div>` + today.map(row).join('');
      if (tomorrow.length && (block.h >= 5 || !today.length)) html += `<div class="sr-day">${escapeText(T('display.shiurim.tomorrow', 'מחר'))}</div>` + tomorrow.map(row).join('');
      body.innerHTML = html || `<div class="blk-empty">${escapeText(T('display.shiurim.empty', 'אין שיעורים היום'))}</div>`;
      wrap.appendChild(card);
    },
    text(block, wrap) {
      const items = state.texts.filter(t => t && (t.body || t.title));
      const { card, body } = mkCard('text', cardTitle(block, ''), '', true);
      if (!items.length) body.innerHTML = `<div class="blk-empty">${escapeText(T('display.texts.empty', 'לא הוזנו טקסטים'))}</div>`;
      else {
        const it = items[_rotIndex % items.length];
        body.innerHTML = `<div class="dd-fade">${it.title ? `<div class="tx-title">${escapeText(it.title)}</div>` : ''}<div class="tx-body">${escapeText(it.body || '')}</div></div>`;
      }
      wrap.appendChild(card);
    },
    omer(block, wrap) {
      const { card, body } = mkCard('omer', cardTitle(block, ''));
      const hdate = getEffectiveHDate();
      let ev = null;
      try {
        ev = HebrewCalendar.calendar({ start: hdate, end: hdate, omer: true, locale: 'he', il: inIsrael() })
          .find(e => e.getFlags() & flags.OMER_COUNT);
      } catch {}
      if (!ev) body.innerHTML = '<div class="blk-empty">ספירת העומר — לא בימי הספירה</div>';
      else {
        const n = typeof ev.omer === 'number' ? ev.omer : (ev.getOmerDay ? ev.getOmerDay() : 0);
        const sefira = typeof ev.sefira === 'function' ? ev.sefira('he') : '';
        body.innerHTML = `<div class="om-big">${hebDay(n)}</div><div class="om-text">${stripNikud(ev.getTodayIs ? ev.getTodayIs('he') : ev.render('he'))}</div>${sefira ? `<div class="om-sefira">${stripNikud(sefira)}</div>` : ''}`;
        wrap.appendChild(card);
        fitFont(body.querySelector('.om-big'), wrap, 0.35, 0.42);
        fitFont(body.querySelector('.om-text'), wrap, 0.05, 0.12);
        const sf = body.querySelector('.om-sefira'); if (sf) fitFont(sf, wrap, 0.04, 0.1);
        return;
      }
      wrap.appendChild(card);
    },
    weather(block, wrap) {
      const { card, body } = mkCard('weather', cardTitle(block, T('display.card.weather', 'מזג אוויר')), '', true);
      const w = _weather;
      fetchWeather();   // מוגבל לפעם בחצי שעה, אלא אם היחידה השתנתה
      if (!w) { body.innerHTML = `<div class="blk-empty">${escapeText(T('display.loading', 'טוען…'))}</div>`; }
      else {
        body.innerHTML = `<div class="wx-now"><span class="wx-icon">${wmoIcon(w.code)}</span><span class="wx-temp">${Math.round(w.temp)}°</span></div>
          <div class="wx-desc">${wmoText(w.code)}</div>
          ${block.h >= 4 && w.days.length ? `<div class="wx-days">${w.days.map(d => `<div class="wx-day"><div>${d.name}</div><div class="ic">${wmoIcon(d.code)}</div><b>${Math.round(d.max)}° / ${Math.round(d.min)}°</b></div>`).join('')}</div>` : ''}`;
      }
      wrap.appendChild(card);
    },
    contact(block, wrap) {
      const inline = block.h <= 2;
      const { card, body } = mkCard('contact', inline ? '' : cardTitle(block, T('display.card.contact', 'פרטי בית הכנסת')), inline ? 'blk-inline' : '', true);
      const rows = contactRows();
      body.innerHTML = rows.map(([label, value, ltr]) =>
        `<div class="ct-row"><span class="ct-label">${escapeText(label)}</span><b${ltr ? ' dir="ltr"' : ''}>${escapeText(value)}</b></div>`).join('')
        || `<div class="blk-empty">${escapeText(T('display.contact.empty', 'לא הוזנו פרטים'))}</div>`;
      wrap.appendChild(card);
    },
    needs(block, wrap) {
      const { card, body } = mkCard('needs', cardTitle(block, T('display.card.needs', 'בקשות לתרומה')), '', true);
      const items = state.needs.filter(n => n && String(n.title || '').trim());
      body.innerHTML = items.map(n => `<div class="nd-row"><span class="nd-title">${escapeText(n.title)}</span>
        ${n.amount ? `<b class="nd-amount">${escapeText(n.amount)}</b>` : ''}${n.note ? `<span class="nd-note">${escapeText(n.note)}</span>` : ''}</div>`).join('')
        || `<div class="blk-empty">${escapeText(T('display.needs.empty', 'אין בקשות כרגע'))}</div>`;
      wrap.appendChild(card);
    },
    members(block, wrap) {
      const { card, body } = mkCard('members', cardTitle(block, T('display.card.members', 'חברי בית הכנסת')), '', true);
      const today = localDateStr(), since = now();
      since.setDate(since.getDate() - 30);
      const isNew = (m) => !!m.joined && m.joined >= localDateStr(since) && m.joined <= today;
      const items = state.members.filter(m => m && String(m.name || '').trim())
        .sort((a, b) => (isNew(b) - isNew(a)) || a.name.localeCompare(b.name, 'he'));
      body.innerHTML = items.length
        ? `<div class="mb-grid">${items.map(m => `<span class="mb-name${isNew(m) ? ' mb-new' : ''}">${escapeText(m.name)}${isNew(m) ? ` <small>${escapeText(T('display.members.new', 'חדש'))}</small>` : ''}</span>`).join('')}</div>`
        : `<div class="blk-empty">${escapeText(T('display.members.empty', 'לא הוזנו חברים'))}</div>`;
      wrap.appendChild(card);
    },
    // big: '' — הספירה לאחור בגדול והשעה מתחתיה, 'time' — השעה בגדול והספירה מתחתיה
    countdown(block, wrap) {
      const { card, body } = mkCard('countdown', cardTitle(block, ''));
      if (block.big === 'time') card.dataset.big = 'time';
      body.innerHTML = '<div class="cd-label"></div><div class="cd-name"></div><div class="cd-time"></div><div class="cd-at"></div>';
      wrap.appendChild(card);
      const time = body.querySelector('.cd-time');
      // גופן רחב עם שעות ("1:38:59") — מכווצים עד שנכנס ברוחב. tickClocks קורא שוב כשהאורך משתנה
      card._fit = () => {
        fitFont(time, wrap, 0.22, 0.4);
        const range = document.createRange(); range.selectNodeContents(time);
        const width = range.getBoundingClientRect().width, avail = wrap.clientWidth * 0.88;
        if (avail && width > avail) time.style.fontSize = `${Math.max(12, parseFloat(time.style.fontSize) * avail / width)}px`;
      };
      tickClocks();
      card._fit();
    },
  };

  const escapeText = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function activeDedications() {
    const today = localDateStr();
    return state.dedications.filter(d => d && d.text &&
      (!d.startDate || d.startDate <= today) && (!d.endDate || d.endDate >= today));
  }

  // ---------- גרפיקות חופשיות (HTML/CSS/SVG) ----------
  // רצות ב-iframe סגור בלי סקריפטים. {{candles}} וכדומה מוחלפים בערכים של הלוח,
  // והמסמך נטען מחדש רק כשהוא באמת השתנה.
  function graphicValues() {
    const hd = getEffectiveHDate(), ctx = computeShabbatContext(), sat = new HDate(ctx.saturday);
    const next = nextMinyan() || firstMinyanTomorrow();
    const c = state.config.contact || {};
    const out = {
      shul_name: state.config.synagogueName, hebrew_date: hebDateText(hd),
      gregorian_date: now().toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }),
      weekday: dowName(now().getDay()), parasha: stripNikud(findParashaText(sat)), parasha_extras: parashaExtras(sat).join(' · '),
      candles: showT(fmtTime(ctx.candle)), havdalah: showT(fmtTime(ctx.havdalah)), havdalah_rt: showT(fmtTime(ctx.havdalahRT)),
      molad: moladText(sat), speaker: speakerText(ctx.saturday), omer: stripNikud(findOmerText(hd)),
      next_prayer: next?.group, next_prayer_time: next && showT(next.time),
      address: c.address, hotline: c.hotline, phone: c.phone, email: c.email,
    };
    for (const [k, v] of Object.entries(zmanimOn())) out[`zman_${k}`] = showT(v.time);
    return out;
  }
  function refreshGraphics() {
    const frames = _stage ? _stage.querySelectorAll('.graphic-frame') : [];
    if (!frames.length) return;
    let values = {};
    try { values = graphicValues(); } catch (e) { console.error('graphic', e); }
    const cs = getComputedStyle(document.body);
    const vars = Object.fromEntries(['--bg', '--bg-card', '--text', '--text-dim', '--accent', '--accent-2', '--border'].map(v => [v, cs.getPropertyValue(v).trim()]));
    for (const f of frames) {
      const g = state.graphics.find(x => x.id === f.closest('.screen-block')?._block?.graphicId);
      let doc = P.graphicDoc(g, values, vars, uiLang() === 'en' ? 'ltr' : 'rtl');
      for (const [url, uri] of Object.entries(_offline?.media || {})) doc = doc.split(url).join(uri);
      if (f._doc !== doc) { f._doc = doc; f.srcdoc = doc; }
    }
  }

  // ---------- שעונים וספירה לאחור — כל שנייה ----------
  function tickClocks() {
    const now = new Date(Date.now() + tzShift());
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const ss = String(now.getSeconds()).padStart(2, '0');
    const hmShown = showT(hm, { suffix: false });
    document.querySelectorAll('.blk-clock .bt-hm').forEach(e => { e.textContent = hmShown; });
    document.querySelectorAll('.blk-clock .bt-s').forEach(e => { e.textContent = ss; });
    const flipDigits = hm.replace(':', '') + ss;
    document.querySelectorAll('.blk-clock .flip .fd').forEach(e => {
      const d = flipDigits[Number(e.dataset.d)] || '0';
      if (e.textContent !== d) { e.textContent = d; e.classList.remove('tick'); void e.offsetWidth; e.classList.add('tick'); }
    });
    document.querySelectorAll('.blk-clock svg').forEach(svg => {
      const h = now.getHours() % 12 + now.getMinutes() / 60, m = now.getMinutes() + now.getSeconds() / 60, s = now.getSeconds();
      svg.querySelector('.hand-h')?.setAttribute('transform', `rotate(${h * 30} 50 50)`);
      svg.querySelector('.hand-m')?.setAttribute('transform', `rotate(${m * 6} 50 50)`);
      svg.querySelector('.hand-sec')?.setAttribute('transform', `rotate(${s * 6} 50 50)`);
    });
    document.querySelectorAll('.next-in[data-at]').forEach(e => {
      const text = untilText(Number(e.dataset.at) - now);
      if (e.textContent !== text) e.textContent = text;
    });
    const cds = document.querySelectorAll('.blk-countdown');
    if (cds.length) {
      const next = nextMinyan() || firstMinyanTomorrow();
      cds.forEach(c => {
        const label = c.querySelector('.cd-label'), name = c.querySelector('.cd-name'), time = c.querySelector('.cd-time'), at = c.querySelector('.cd-at');
        if (!next) { label.textContent = T('display.countdown.next', 'התפילה הבאה'); name.textContent = T('display.countdown.none', 'אין עוד תפילות היום'); time.textContent = ''; at.textContent = ''; return; }
        const target = parseHM(next.time);
        if (next.tomorrow) target.setDate(target.getDate() + 1);
        const diff = Math.max(0, Math.floor((target - now) / 1000));
        const hh = Math.floor(diff / 3600), mm = Math.floor((diff % 3600) / 60), sec = diff % 60;
        label.textContent = T('display.countdown.next', 'התפילה הבאה');
        name.textContent = `${next.group}${state.rooms.length > 1 ? ' · ' + next.roomName : ''}`;
        const left = hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(mm).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
        // תא ברוחב קבוע לכל ספרה — בגופן שבו "1" צר, השעון היה זז כל שנייה
        const byTime = c.dataset.big === 'time', big = byTime ? showT(next.time) : left;
        if (time.textContent !== big) {
          const resize = time.textContent.length !== big.length;
          time.innerHTML = big.replace(/\d/g, '<i>$&</i>');
          if (resize) c._fit?.();
        }
        at.textContent = byTime
          ? (next.tomorrow ? T('display.countdown.leftTomorrow', `מחר, בעוד ${left}`, { left }) : T('display.countdown.left', `בעוד ${left}`, { left }))
          : next.tomorrow
          ? T('display.countdown.atTomorrow', `מחר בשעה ${showT(next.time)}`, { time: showT(next.time) })
          : T('display.countdown.at', `בשעה ${showT(next.time)}`, { time: showT(next.time) });
      });
    }
    checkSleep(now);
  }

  // ---------- סבב הקדשות/טקסטים ----------
  let _rotIndex = 0;
  let _rotTimer = null;
  function startRotation() {
    clearInterval(_rotTimer);
    if (!document.querySelector('.blk-dedications, .blk-text')) return;
    const secs = Math.max(4, Number(state.config?.display?.textsSeconds) || 15);
    _rotTimer = setInterval(() => {
      _rotIndex += 1;
      rerenderBlocks(['dedications', 'text']);
    }, secs * 1000);
  }

  // ---------- ציור מחדש של קוביות דינמיות ----------
  // קובייה שהתוכן שלה לא השתנה לא נבנית מחדש. force — כשמה שהשתנה הוא הגופן או הגודל
  function blockSig(type, block) {
    const probe = document.createElement('div');
    probe._block = block;
    try { _blockRenderers[type](block, probe); } catch { return null; }
    return htmlSig(probe);
  }
  function rerenderBlocks(types, force = false) {
    if (!_stage) return;
    for (const wrap of _stage.querySelectorAll('.screen-block')) {
      const type = wrap.dataset.type;
      if (!_blockRenderers[type] || (types && !types.includes(type))) continue;
      const block = wrap._block || { type, h: 5 };
      const sig = blockSig(type, block);
      if (!force && sig !== null && sig === wrap._sig) continue;
      wrap._sig = sig;
      wrap.innerHTML = '';
      try { _blockRenderers[type](block, wrap); } catch (e) { console.error('block', type, e); }
      updateAutoScroll(wrap.querySelector('.blk'));
    }
  }
  function renderDynamicBlocks() {
    rerenderBlocks(['date', 'shabbat', 'today', 'learning', 'shiurim', 'omer', 'weather', 'contact', 'needs', 'members']);
    refreshGraphics();
  }

  // ---------- לימוד יומי: הספרייה נטענת רק כשצריך ----------
  let _learningPromise = null;
  function ensureLearning() {
    if (window.hebcal.DailyLearning && window.hebcal.DailyLearning.getCalendars().length) return Promise.resolve();
    if (_offline) return Promise.resolve();   // הספרייה מוטמעת בקובץ; אין מאיפה למשוך
    if (_learningPromise) return _learningPromise;
    _learningPromise = new Promise((resolve) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/@hebcal/learning@6.6.1/dist/bundle.min.js';
      sc.onload = resolve; sc.onerror = resolve;
      document.head.appendChild(sc);
    });
    return _learningPromise;
  }

  // ---------- מזג אוויר (Open-Meteo, בלי מפתח) ----------
  let _weather = null, _weatherAt = 0, _weatherUnit = '';
  async function fetchWeather() {
    const fahrenheit = state.config.display?.weather?.unit === 'f';
    // החלפת יחידה בניהול מביאה תחזית מחדש מיד, בלי לחכות חצי שעה
    if (Date.now() - _weatherAt < 30 * 60 * 1000 && _weatherUnit === (fahrenheit ? 'f' : 'c')) return;
    _weatherAt = Date.now();
    _weatherUnit = fahrenheit ? 'f' : 'c';
    try {
      const { latitude, longitude } = state.config.location;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${Number(latitude)}&longitude=${Number(longitude)}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=4${fahrenheit ? '&temperature_unit=fahrenheit' : ''}`;
      const res = await fetch(url);
      const j = await res.json();
      const days = (j.daily?.time || []).slice(1, 4).map((t, i) => ({
        name: dowName(new Date(t + 'T12:00:00').getDay()),
        code: j.daily.weather_code[i + 1], max: j.daily.temperature_2m_max[i + 1], min: j.daily.temperature_2m_min[i + 1],
      }));
      _weather = { temp: j.current?.temperature_2m, code: j.current?.weather_code, days };
      rerenderBlocks(['weather']);
    } catch (e) { console.error('weather', e); }
  }
  const wmoIcon = (c) => c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 49 ? '🌫️' : c <= 59 ? '🌦️' : c <= 69 ? '🌧️' : c <= 79 ? '🌨️' : c <= 84 ? '🌦️' : c <= 94 ? '⛈️' : '⛈️';
  const wmoKey = (c) => c === 0 ? ['clear', 'בהיר'] : c <= 2 ? ['partly', 'מעונן חלקית'] : c === 3 ? ['cloudy', 'מעונן'] : c <= 49 ? ['fog', 'ערפל']
    : c <= 59 ? ['drizzle', 'טפטוף'] : c <= 69 ? ['rain', 'גשם'] : c <= 79 ? ['snow', 'שלג'] : c <= 84 ? ['showers', 'ממטרים'] : ['storm', 'סופת רעמים'];
  const wmoText = (c) => { const [k, he] = wmoKey(c); return T(`display.weather.${k}`, he); };

  // ---------- מצב שינה ----------
  function checkSleep(at = now()) {
    const s = state.config?.display?.sleep;
    let sleeping = false;
    if (s && s.enabled && !_previewMode) {
      const cur = at.getHours() * 60 + at.getMinutes();
      const from = parseTime(s.from), to = parseTime(s.to);
      if (!isNaN(from) && !isNaN(to)) sleeping = from <= to ? (cur >= from && cur < to) : (cur >= from || cur < to);
    }
    document.body.classList.toggle('sleeping', sleeping);
    if (sleeping) {
      const c = qs('#sleep-clock');
      if (c) c.textContent = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    }
  }

  // ================= מסכים מתחלפים =================
  // כל קובייה עוטפת אלמנט קיים בדף, כך שכל פונקציות הרינדור ממשיכות
  // למצוא את היעדים שלהן לפי id — רק המיקום משתנה.

  const GRID = { cols: 24, rows: 18 };

  const BLOCK_SELECTOR = {
    header: '.display-header',
    zmanim: '.zmanim-card',
    tefillot: '.tefillot-card',
    memorial: '.memorial-card',
    mentions: '.mentions-bar',
    announcements: '.announcements-container',
    upcoming: '.display-footer',
  };

  let _stage = null;
  let _homes = null;        // איפה כל אלמנט ישב במקור, כדי שאפשר יהיה לחזור
  let _screenTimer = null;
  let _mediaTimer = null;
  let _schedTimer = null;
  let _activeKey = '';
  let _screenIndex = 0;

  function rememberHomes() {
    if (_homes) return;
    _homes = new Map();
    for (const [type, sel] of Object.entries(BLOCK_SELECTOR)) {
      const el = qs(sel);
      const h2 = el && el.querySelector(':scope > h2');
      if (el) _homes.set(type, { el, parent: el.parentNode, next: el.nextSibling, h2, h2Text: h2 ? h2.textContent : '' });
    }
  }

  function restoreClassic() {
    applyDensity('classic');
    if (_homes) {
      for (const { el, parent, next, h2, h2Text } of _homes.values()) {
        el.style.cssText = '';
        el.hidden = false;
        el.classList.remove('no-clock', 'no-sub');
        if (h2) h2.textContent = h2Text;
        parent.insertBefore(el, next);
      }
      _blockTitles.clear();
    }
    if (_stage) { _stage.remove(); _stage = null; }
    clearInterval(_screenTimer); _screenTimer = null;
    clearInterval(_mediaTimer); _mediaTimer = null;
    clearInterval(_schedTimer); _schedTimer = null;
    clearInterval(_rotTimer); _rotTimer = null;
    _activeKey = '';
    document.body.removeAttribute('data-screens');
    document.body.classList.remove('logo-block');
  }

  // ---------- מתי כל מסך מוצג ----------
  const hasSchedule = (sc) => !!(
    (Array.isArray(sc?.days) && sc.days.length && sc.days.length < 7) ||
    sc?.from || sc?.to || sc?.fromTime || sc?.toTime);

  // היום נמדד כמו בלוח: אחרי השקיעה זה כבר היום הבא, כך ש"שבת" כולל את ליל שבת
  function effectiveDow() {
    try { return getEffectiveHDate().getDay(); } catch { return now().getDay(); }
  }

  function screenActive(sc) {
    if (!hasSchedule(sc)) return true;
    const days = Array.isArray(sc.days) ? sc.days.map(Number).filter(d => d >= 0 && d <= 6) : [];
    if (days.length && days.length < 7 && !days.includes(effectiveDow())) return false;

    const today = localDateStr();
    if (sc.from && today < sc.from) return false;
    if (sc.to && today > sc.to) return false;

    const now = new Date(Date.now() + tzShift());
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const toMin = (v) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const a = toMin(sc.fromTime), b = toMin(sc.toTime);
    if (a != null && b != null) {
      // טווח שחוצה חצות (למשל 22:00–06:00) נחשב פעיל בשני צדי הלילה
      const inRange = a <= b ? (nowMin >= a && nowMin <= b) : (nowMin >= a || nowMin <= b);
      if (!inRange) return false;
    } else if (a != null && nowMin < a) return false;
    else if (b != null && nowMin > b) return false;

    return true;
  }

  function screensConfig() {
    const s = state.screens;
    if (!s || !s.enabled) return null;
    const list = Array.isArray(s.screens) ? s.screens.filter(x => x && Array.isArray(x.blocks)) : [];
    if (!list.length) return null;
    // בתצוגה מקדימה מציגים את המסך שנערך, בלי קשר לתזמון
    if (_previewMode) return { ...s, screens: list };
    const active = list.filter(screenActive);
    // אם שום מסך לא מתוזמן לעכשיו — נופלים למסכים בלי תזמון, ואם אין כאלה לכולם
    const fallback = list.filter(sc => !hasSchedule(sc));
    return { ...s, screens: active.length ? active : (fallback.length ? fallback : list) };
  }

  const activeKey = () => (screensConfig()?.screens || []).map(s => s.id).join('|');

  function applyScreens() {
    const cfg = screensConfig();
    if (!cfg) { restoreClassic(); return; }

    rememberHomes();
    document.body.setAttribute('data-screens', '1');

    if (!_stage) {
      _stage = document.createElement('div');
      _stage.id = 'screen-stage';
      qs('#display-root').appendChild(_stage);
    }
    _stage.style.setProperty('--aspect', (cfg.aspect || '16:9').replace(':', ' / '));

    if (_screenIndex >= cfg.screens.length) _screenIndex = 0;
    _activeKey = cfg.screens.map(s => s.id).join('|');
    paintScreen(cfg, _screenIndex);

    // מסכים מתוזמנים: בדיקה כל דקה אם קבוצת המסכים הפעילים השתנתה
    clearInterval(_schedTimer); _schedTimer = null;
    if ((state.screens?.screens || []).some(hasSchedule)) {
      _schedTimer = setInterval(() => {
        if (activeKey() !== _activeKey) { _screenIndex = 0; applyScreens(); renderCards(); }
      }, 60000);
    }

    clearInterval(_screenTimer);
    if (cfg.screens.length > 1) {
      const tick = () => {
        const c = screensConfig();
        if (!c) return;
        _screenIndex = (_screenIndex + 1) % c.screens.length;
        paintScreen(c, _screenIndex);
        renderCards();
        scheduleNext(c);
      };
      const scheduleNext = (c) => {
        clearTimeout(_screenTimer);
        const secs = Math.max(3, Number(c.screens[_screenIndex]?.seconds) || 20);
        _screenTimer = setTimeout(tick, secs * 1000);
      };
      scheduleNext(cfg);
    }
  }

  function paintScreen(cfg, index) {
    const screen = cfg.screens[index];
    if (!screen) return;
    applyDensity(screen.id || String(index));

    // הכל חוזר למקומו ומוסתר, ומה שנמצא במסך הנוכחי יועבר אליו. בלי ההחזרה, ניקוי הבמה
    // היה מוציא מהדף כרטיסים של המסך הקודם, והשעון והרענון של כל דקה נפלו עליהם
    for (const { el, parent, next } of _homes.values()) {
      parent.insertBefore(el, next);
      el.hidden = true;
    }
    _blockTitles.clear();
    for (const b of screen.blocks) {
      const t = typeof b.title === 'string' ? b.title.trim() : '';
      if (t) _blockTitles.set(b.type, t);
    }
    document.body.classList.toggle('logo-block', screen.blocks.some(b => b.type === 'logo'));
    _stage.innerHTML = '';

    for (const block of screen.blocks) {
      if (block.type === 'upcoming' && !showUpcoming()) continue;
      const wrap = document.createElement('div');
      wrap.className = 'screen-block';
      wrap.dataset.type = block.type;
      wrap.style.left   = `${(block.x / GRID.cols) * 100}%`;
      wrap.style.top    = `${(block.y / GRID.rows) * 100}%`;
      wrap.style.width  = `${(block.w / GRID.cols) * 100}%`;
      wrap.style.height = `${(block.h / GRID.rows) * 100}%`;

      if (typeof block.opacity === 'number') wrap.style.opacity = String(block.opacity);
      const scale = Number(block.scale) || 1;
      if (scale !== 1) wrap.style.setProperty('--fs', `calc(var(--fs-base, 1) * ${scale})`);
      const titleScale = Number(block.titleScale) || 1;
      if (titleScale !== 1) {
        const v = block.type === 'header' ? '--hs' : '--ts';
        wrap.style.setProperty(v, `calc(var(${v}-base, 1) * ${titleScale})`);
      }
      if (block.floating) { wrap.style.zIndex = '5'; wrap.style.pointerEvents = 'none'; }

      for (const part of window.SB_PRESETS?.blockFonts(block.type) || []) {
        const f = useFont(block.fonts?.[part.id]);
        if (!f) continue;
        wrap.setAttribute(`data-bf-${part.id}`, '');
        wrap.style.setProperty(`--bf-${part.id}`, f.sample);
      }

      wrap._block = block;
      _stage.appendChild(wrap);
      if (_blockRenderers[block.type]) {
        try { _blockRenderers[block.type](block, wrap); } catch (e) { console.error('block', block.type, e); }
        wrap._sig = blockSig(block.type, block);
        updateAutoScroll(wrap.querySelector('.blk'));
      } else if (block.type === 'graphic') {
        const f = document.createElement('iframe');
        f.className = 'graphic-frame';
        f.setAttribute('sandbox', '');   // בלי סקריפטים ובלי גישה ללוח
        f.title = 'גרפיקה';
        wrap.appendChild(f);
        refreshGraphics();
      } else if (block.type === 'media') {
        wrap.appendChild(buildMediaWindow(block));
      } else if (block.type === 'logo') {
        const url = (state.config?.design?.logo?.url || '').trim();
        if (!url) { wrap.remove(); continue; }
        const img = document.createElement('img');
        img.className = 'logo-img';
        img.src = url;
        img.alt = 'לוגו';
        wrap.appendChild(img);
      } else {
        const home = _homes.get(block.type);
        if (!home) continue;
        home.el.hidden = false;
        home.el.style.cssText = 'width:100%;height:100%;margin:0;';
        if (block.type === 'header') {
          // "רק שם" — כשיש קוביית שעון נפרדת אין טעם בשעון של הכותרת
          home.el.classList.toggle('no-clock', block.showClock === false);
          home.el.classList.toggle('no-sub', block.showSub === false);
        }
        if (home.h2) home.h2.textContent = cardTitle(block, home.h2Text);
        wrap.appendChild(home.el);
        // נמדד מחדש בגודל הקובייה ולפי הגדרת הגלילה שלה (כשהכרטיס צויר, ייתכן שהיה מוסתר)
        updateAutoScroll(home.el);
      }
    }

    startMediaRotation();
    startRotation();
    requestAnimationFrame(() => fitTicker(true));   // הפס עבר לקובייה ברוחב אחר
  }

  // ---------- חלון המודעות ----------
  function buildMediaWindow(block) {
    const box = document.createElement('div');
    box.className = 'media-window';
    box.id = 'media-window';
    if (block?.fit === 'contain' || block?.fit === 'cover') box.dataset.fit = block.fit;
    if (block?.page) box.dataset.page = block.page;
    return box;
  }

  // יחס דף (רוחב/גובה) להצגת PDF שלם. 'fill' מותח לכל הלוח.
  const PAGE_RATIO = { portrait: 1 / 1.414, landscape: 1.414, square: 1 };

  function mediaItems() {
    const p = state.mediaPlaylist || {};
    return Array.isArray(p.entries) ? p.entries.filter(e => e && e.url) : [];
  }

  let _mediaIndex = 0;

  function renderMediaItem() {
    const boxes = document.querySelectorAll('.media-window');
    if (!boxes.length) return;
    const items = mediaItems();
    if (items.length && _mediaIndex >= items.length) _mediaIndex = 0;
    const item = items[_mediaIndex];

    for (const box of boxes) {
      if (!item) { box.innerHTML = '<div class="media-empty">לא הועלו מודעות</div>'; continue; }
      // התאמה: קודם ההגדרה של הקובייה, אחרת ההגדרה של חלון המודעות
      const fit = box.dataset.fit || (state.mediaPlaylist?.fit === 'cover' ? 'cover' : 'contain');
      const page = box.dataset.page || 'portrait';

      if (item.kind === 'pdf') {
        // Chrome מרנדר PDF מוטמע; הפרמטרים מסתירים את סרגלי הכלים בקיוסק.
        // כדי שכל הדף ייכנס ללוח, ה-iframe מקבל בדיוק את צורת הדף בתוך הלוח.
        box.innerHTML =
          `<iframe class="media-pdf" src="${item.url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit" title="מודעה"></iframe>`;
        const frame = box.querySelector('.media-pdf');
        const ratio = PAGE_RATIO[page];
        if (fit === 'cover' || !ratio) { frame.style.width = '100%'; frame.style.height = '100%'; continue; }
        const bw = box.clientWidth, bh = box.clientHeight;
        if (!bw || !bh) continue;
        let w = bw, h = bw / ratio;
        if (h > bh) { h = bh; w = bh * ratio; }
        frame.style.width = `${Math.floor(w)}px`;
        frame.style.height = `${Math.floor(h)}px`;
      } else {
        box.innerHTML =
          `<img class="media-img" style="object-fit:${fit}" src="${item.url}" alt="מודעה">`;
      }
    }
  }

  function startMediaRotation() {
    clearInterval(_mediaTimer);
    if (!document.querySelector('.media-window')) return;
    renderMediaItem();
    const items = mediaItems();
    if (items.length < 2) return;
    const secs = Math.max(3, Number(state.mediaPlaylist?.seconds) || 12);
    _mediaTimer = setInterval(() => {
      _mediaIndex = (_mediaIndex + 1) % mediaItems().length;
      renderMediaItem();
    }, secs * 1000);
  }

  // כל קובייה מצוירת בנפרד: תקלה בהנצחות לא משאירה את הזמנים ריקים.
  const safe = (label, fn) => { try { fn(); } catch (e) { console.error(`${label} failed`, e); } };

  async function refreshAll() {
    try {
      if (!await loadData()) { lightRefresh(); return; }
    } catch (e) {
      // הטעינה נכשלה — ממשיכים להציג את מה שכבר טעון
      console.error('load failed', e);
      if (!state.config) return;
    }
    applyPreviewOverrides();
    safe('design', applyDesign);
    safe('screens', applyScreens);
    renderCards();
  }

  // הכרטיסים הקבועים. גם בהחלפת מסך: paintScreen מאפס להם את ה-style, כולל display
  function renderCards() {
    safe('header', renderHeader);
    safe('zmanim', renderZmanim);
    safe('tefillot', renderTefillot);
    safe('memorial', renderMemorial);
    safe('announcements', renderAnnouncements);
    safe('upcoming', renderUpcoming);
  }

  function lightRefresh() {
    if (!state.config) return;
    safe('header', renderHeader);
    safe('zmanim', renderZmanim);
    safe('tefillot', renderTefillot);
    safe('memorial', renderMemorial);
    safe('blocks', renderDynamicBlocks);
    safe('sleep', checkSleep);
  }

  // ---------- auto-reload on new commit ----------
  function detectOwnerRepo() {
    const host = location.hostname;
    const match = host.match(/^([^.]+)\.github\.io$/);
    if (match) {
      const parts = location.pathname.split('/').filter(Boolean);
      if (parts[0]) return `${match[1]}/${parts[0]}`;
    }
    return '';
  }

  // בדיקת עדכונים: משווים את חותמת הגרסה של המנה הציבורית.
  // כשגבאי שומר שינוי, ה-version עולה והצג מרענן את עצמו תוך דקות.
  // בדרך כלל הבדיקה היא הדופק ל"מסכים בלייב"; בתוך iframe או בלשונית מוסתרת
  // (מישהו פתח את הצג ברקע בטלפון) לא נשלח דופק — רק הבדיקה הישנה מול המנה הציבורית.
  async function checkForUpdates() {
    // בתוך התצוגה המקדימה של הניהול: ריענון היה מוחק שינויי עיצוב שטרם נשמרו.
    // באופליין אין למה להשוות — הקובץ הוא תצלום של רגע הייצוא.
    if (_previewMode || _offline) return;
    try {
      let version;
      let viaHeartbeat = !_embedded && !document.hidden && _version != null;
      if (viaHeartbeat) {
        try {
          const hb = await sendHeartbeat();
          if (hb.appVersion && _appVersion && hb.appVersion !== _appVersion) { location.reload(); return; }
          version = hb.version;
        } catch { viaHeartbeat = false; }
      }
      if (!viaHeartbeat) version = (await fetchBundle()).version;
      if (_version == null) { _version = version; return; }
      if (version !== _version) {
        _version = version;
        await refreshAll();
      }
    } catch { /* הצג ממשיך להציג את מה שכבר טעון */ }
  }

  // ---------- תצוגה מקדימה מהניהול ----------
  // מה שהניהול שלח נשמר ומוחל מחדש אחרי כל טעינת נתונים — הטעינה (בהתחלה ובכל 5 דקות)
  // מחליפה את state.config, ובלי זה התצוגה המקדימה חזרה למראה השמור. ההאזנה נרשמת
  // לפני הטעינה הראשונה, כי הניהול שולח ברגע שה-iframe נטען — לפעמים לפני שהנתונים הגיעו.
  const _preview = { design: null, display: null, location: null, screens: null, mediaPlaylist: null, screenIndex: null };
  function applyPreviewOverrides() {
    if (!_previewMode || !state.config) return;
    if (_preview.design) state.config.design = { ...(state.config.design || {}), ..._preview.design };
    if (_preview.display) state.config.display = { ...(state.config.display || {}), ..._preview.display };
    if (_preview.location) { state.config.location = { ...(state.config.location || {}), ..._preview.location }; _zmCache = null; }
    if (_preview.screens) state.screens = _preview.screens;
    if (_preview.mediaPlaylist) state.mediaPlaylist = _preview.mediaPlaylist;
    if (typeof _preview.screenIndex === 'number') _screenIndex = _preview.screenIndex;
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data) return;
    if (event.data.type === 'PREVIEW_DESIGN') {
      _previewMode = true;
      document.body.setAttribute('data-preview', '1');
      // הניהול שולח את כל אובייקט העיצוב; שדות בודדים נתמכים לתאימות
      const incoming = event.data.design && typeof event.data.design === 'object'
        ? event.data.design
        : event.data;
      const design = { ...(_preview.design || {}) };
      for (const k of ['preset', 'theme', 'style', 'layout', 'font', 'accent', 'backgroundImage', 'backgroundFit', 'density', 'scroll', 'tickerSpeed', 'customCss']) {
        if (typeof incoming[k] === 'string') design[k] = incoming[k];
      }
      for (const k of ['backgroundOverlay', 'backgroundBlur', 'scale', 'titleScale', 'headerScale']) {
        if (typeof incoming[k] === 'number') design[k] = incoming[k];
      }
      if (incoming.logo && typeof incoming.logo === 'object') design.logo = incoming.logo;
      if (incoming.fonts && typeof incoming.fonts === 'object') design.fonts = { ...incoming.fonts };
      _preview.design = design;
      if (event.data.display && typeof event.data.display === 'object') _preview.display = { ...event.data.display };
      // שיטת החישוב והמיקום, כדי שהחלפת השיטה בניהול תיראה מיד
      if (event.data.location && typeof event.data.location === 'object') _preview.location = { ...event.data.location };
      if (!state.config) return;   // הטעינה הראשונה תחיל
      applyPreviewOverrides();
      applyDesign();
      if (incoming.font || incoming.fonts) rerenderBlocks(['clock', 'date', 'countdown'], true);   // הגודל נמדד לפי הגופן
      remeasure(); fitTicker(); refreshGraphics();
      safe('upcoming', renderUpcoming);
      // הלוגו, השפה והזמנים יושבים בתוך קוביות — מציירים מחדש כדי שהשינוי ייראה
      if (incoming.logo || event.data.display || event.data.location) { applyScreens(); lightRefresh(); }
    }

    // הניהול מבקש את זמני השבת כטקסט, למייל לקהילה. ready:false — הנתונים עוד לא נטענו
    if (event.data.type === 'GET_SHABBAT_TEXT') {
      let out = { ready: false };
      try { if (state.config) out = { ready: true, ...shabbatText() }; } catch (e) { console.error(e); }
      event.source?.postMessage({ type: 'SHABBAT_TEXT', ...out }, event.origin);
      return;
    }

    // תצוגה מקדימה חיה של עורך המסכים
    if (event.data.type === 'PREVIEW_SCREENS') {
      _previewMode = true;
      if (event.data.screens) _preview.screens = event.data.screens;
      if (event.data.graphics) state.graphics = event.data.graphics;
      if (event.data.mediaPlaylist) _preview.mediaPlaylist = event.data.mediaPlaylist;
      if (typeof event.data.screenIndex === 'number') _preview.screenIndex = event.data.screenIndex;
      if (!state.config) return;
      applyPreviewOverrides();
      applyScreens();
    }
  });

  // גודל השעון נקבע לפי רוחב הטקסט, וגופן שנטען אחרי הציור רחב או צר מהגופן הזמני
  document.fonts?.addEventListener?.('loadingdone', () => { rerenderBlocks(['clock', 'date', 'countdown'], true); remeasure(); fitTicker(); });

  let _resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => { rerenderBlocks(null, true); remeasure(); fitTicker(); }, 300);
  });

  document.addEventListener('DOMContentLoaded', async () => {
    await refreshAll();
    renderClock();
    // הציור מחדש קורה כשהדקה מתחלפת בשעון, ולא 60 שניות מרגע הטעינה — אחרת
    // "התפילה הבאה" בלוח עוברת לתפילה הבאה באיחור של עד דקה.
    let minute = now().getMinutes();
    setInterval(() => {
      renderClock();
      try { tickClocks(); } catch {}
      const m = now().getMinutes();
      if (m !== minute) { minute = m; lightRefresh(); }
    }, 1000);
    setInterval(refreshAll, 5 * 60 * 1000);
    // בדיקת שינויים כל 3 דקות. השעון והזמנים מחושבים מקומית,
    // כך שגם הקצב הזה שומר את הפלטפורמה בתוך המכסה החינמית.
    setInterval(checkForUpdates, 3 * 60 * 1000);
    // דופק ראשון מיד אחרי הטעינה, כדי שהמסך יופיע בניהול בלי לחכות 3 דקות
    checkForUpdates();

    // הצג של ההדגמה פתוח בלשונית אחרת: שמירה בניהול מתעדכנת מיד, בלי לחכות לסבב
    window.addEventListener('storage', (event) => {
      if (event.key === DEMO_KEY && currentSlug() === DEMO_SLUG && !_previewMode) refreshAll();
    });
  });
})();
