// ממשק ניהול לגבאים — עורך עותק מקומי ושומר דרך Pages Functions (js/api.js).

(() => {
  const HEB_MONTHS = ['ניסן','אייר','סיון','תמוז','אב','אלול','תשרי','חשון','כסלו','טבת','שבט','אדר','אדר א׳','אדר ב׳'];

  const DEFAULT_CONFIG = {
    synagogueName: 'בית הכנסת',
    location: { address: '', latitude: 31.778, longitude: 35.235, timezone: 'Asia/Jerusalem', candleLightingMinutes: 18 },
    displayedZmanim: {
      alotHaShachar: true, misheyakir: false, sunrise: true,
      sofZmanShmaMGA: true, sofZmanShma: true,
      sofZmanTfillaMGA: true, sofZmanTfilla: true,
      chatzot: true, minchaGedola: true, minchaKetana: false,
      plagHaMincha: false, sunset: true, tzeit: true,
    },
    zmanimOverrides: {},
    theme: { accent: '#d4af37', background: '#0e1320' },
    design: { preset: 'jerusalem', theme: 'stone', layout: '3col', style: 'traditional', font: 'classic' },
    rotation: { enabled: false, intervalSeconds: 20 },
    setup: { done: false, step: 1 },
  };

  // ---- data normalization ----
  const asArr = (v) => Array.isArray(v) ? v.filter(x => x !== '' && x != null) : (v ? [v] : []);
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

  const state = {
    me: null,
    meta: {},
    media: [],
    community: [],
    data: {
      config: null,
      rooms: { rooms: [] },
      memorial: { entries: [] },
      announcements: { entries: [] },
      specialTimes: { entries: [] },
      zmanimCalendar: { entries: {} },
      mediaPlaylist: { seconds: 12, fit: 'contain', entries: [] },
      screens: null,
      dedications: { entries: [] },
      shiurim: { entries: [] },
      texts: { entries: [] },
      shabbatot: { prefix: '', entries: {} },
      members: { entries: [] },
      needs: { entries: [] },
      graphics: { entries: [] },
    },
    dirty: false,
    saved: {},   // מקטע → ה-JSON שלו כפי שנטען או נשמר, כדי לשמור רק מה שהשתנה
  };

  // ---------- Storage ----------
  // נשמרים רק לנוחות מילוי הטופס. הסיסמה לעולם לא נשמרת בדפדפן.
  const LS_SLUG = 'sb_slug_v1';
  const LS_GABBAI = 'sb_gabbai_v1';

  // ---------- Helpers ----------
  const qs = (s, p=document) => p.querySelector(s);
  const qsa = (s, p=document) => [...p.querySelectorAll(s)];
  const el = (tag, attrs = {}, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue; // attrs like `disabled: cond ? 'disabled' : null` must be omitted, not stringified to "null"
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of children) {
      if (c == null) continue;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return e;
  };

  function status(msg, kind = '') {
    const bar = qs('#status-bar');
    // בלוח ההדגמה כל כתיבה נחסמת בשרת. "שגיאה בהעלאה: …" מיותר שם, וגם מונע
    // מהתרגום לזהות את ההודעה
    if (String(msg).includes('לוח הדגמה')) msg = String(msg).replace(/^שגיאה[^:]*:\s*/, '');
    bar.textContent = msg;
    bar.className = `status-bar show ${kind}`;
    clearTimeout(status._t);
    status._t = setTimeout(() => bar.classList.remove('show'), 4000);
  }

  function markDirty() {
    state.dirty = true;
    qs('#unsaved').classList.add('show');
  }
  function markClean() {
    state.dirty = false;
    qs('#unsaved').classList.remove('show');
  }

  // ---------- Load ----------
  async function loadData() {
    const res = await Api.loadAll();
    const d = res.data || {};
    state.data.config = d['config'] || DEFAULT_CONFIG;
    state.data.rooms = d['rooms'] || { rooms: [] };
    state.data.memorial = d['memorial'] || { entries: [] };
    state.data.announcements = d['announcements'] || { entries: [] };
    state.data.specialTimes = d['special-times'] || { entries: [] };
    state.data.zmanimCalendar = d['zmanim-calendar'] || { entries: {} };
    state.data.mediaPlaylist = d['media-playlist'] || { seconds: 12, fit: 'contain', entries: [] };
    state.data.screens = d['screens'] || null;
    state.data.dedications = { entries: Array.isArray(d.dedications?.entries) ? d.dedications.entries : [] };
    state.data.shiurim = { entries: Array.isArray(d.shiurim?.entries) ? d.shiurim.entries : [] };
    state.data.texts = { entries: Array.isArray(d.texts?.entries) ? d.texts.entries : [] };
    state.data.shabbatot = { prefix: d.shabbatot?.prefix ?? 'בליל שב״ק ידרוש', entries: { ...(d.shabbatot?.entries || {}) } };
    state.data.members = { entries: Array.isArray(d.members?.entries) ? d.members.entries : [] };
    state.data.needs = { entries: Array.isArray(d.needs?.entries) ? d.needs.entries : [] };
    state.data.graphics = { entries: Array.isArray(d.graphics?.entries) ? d.graphics.entries : [] };
    state.meta = res.meta || {};
    if (!Array.isArray(state.data.mediaPlaylist.entries)) state.data.mediaPlaylist.entries = [];
    if (!state.data.screens || !Array.isArray(state.data.screens.screens) || !state.data.screens.screens.length) {
      state.data.screens = defaultScreens();
    }
    // normalize
    if (!state.data.config.location) state.data.config.location = { ...DEFAULT_CONFIG.location };
    if (!state.data.config.displayedZmanim) state.data.config.displayedZmanim = { ...DEFAULT_CONFIG.displayedZmanim };
    if (!state.data.config.zmanimOverrides) state.data.config.zmanimOverrides = {};
    state.data.config.design = normalizeDesign(state.data.config.design);
    if (!state.data.config.display || typeof state.data.config.display !== 'object') state.data.config.display = { showUpcoming: true, headerLogo: false };
    // בתי כנסת שנפתחו לפני האשף לא מקבלים אותו בכפייה — רק הרשמות חדשות
    if (!state.data.config.setup || typeof state.data.config.setup !== 'object') {
      state.data.config.setup = { done: true, step: 1 };
    }
    if (!Array.isArray(state.data.rooms.rooms)) state.data.rooms.rooms = [];
    state.data.rooms.rooms = state.data.rooms.rooms.map(normalizeRoom);
    if (!Array.isArray(state.data.memorial.entries)) state.data.memorial.entries = [];
    if (!Array.isArray(state.data.announcements.entries)) state.data.announcements.entries = [];
    if (!Array.isArray(state.data.specialTimes.entries)) state.data.specialTimes.entries = [];
    migrateSpecial();
    if (!state.data.zmanimCalendar || typeof state.data.zmanimCalendar.entries !== 'object' || Array.isArray(state.data.zmanimCalendar.entries)) {
      state.data.zmanimCalendar = { entries: {} };
    }
  }

  // ---------- Login ----------
  async function handleLogin() {
    const slug = qs('#login-slug').value.trim();
    const gabbai = qs('#login-gabbai').value.trim();
    const password = qs('#login-password').value;
    const msg = qs('#login-msg');
    msg.textContent = '';

    if (!slug) { msg.textContent = 'יש להזין את כתובת בית הכנסת'; return; }
    if (!gabbai) { msg.textContent = 'יש להזין את שמכם'; return; }
    if (!password) { msg.textContent = 'יש להזין סיסמה'; return; }

    qs('#login-btn').disabled = true;
    msg.textContent = 'מתחבר...';
    try {
      await Api.login({ slug, gabbai, password });
      localStorage.setItem(LS_SLUG, slug);
      localStorage.setItem(LS_GABBAI, gabbai);
      await enterApp();
    } catch (e) {
      msg.textContent = e.message;
    } finally {
      qs('#login-btn').disabled = false;
    }
  }

  // נכנסים לאפליקציה על בסיס עוגיית הסשן — משמש גם בהתחברות וגם בטעינה מחדש.
  async function enterApp() {
    const me = await Api.me();
    state.me = me;
    Api.setDemo(me.demo);
    await loadData();
    qs('#login-view').style.display = 'none';
    renderIdentity();
    renderAll();
    snapshot();   // אחרי הציור: הוא משלים שדות חסרים, וזה לא שינוי של הגבאי
    if (typeof renderMedia === 'function') renderMedia().catch(() => {});
    loadCommunity();
    // הרשמה חדשה נכנסת ישר לאשף ההקמה; מי שסיים אותו (או שנפתח לפניו) — לניהול המלא
    if (state.data.config.setup && state.data.config.setup.done === false) showWizard();
    else showApp();
  }

  function showApp() {
    qs('#wizard-view').style.display = 'none';
    qs('#app-view').style.display = '';
    qs('#tour-btn').hidden = false;
    renderHome();
    startScreensPolling();
    scalePreview();
  }

  function renderIdentity() {
    const me = state.me;
    if (!me) return;
    const set = (sel, text) => { const e = qs(sel); if (e) e.textContent = text; };
    set('#hdr-shul', me.shul.name);
    set('#hdr-gabbai', me.gabbai);
    const demo = qs('#demo-banner');
    if (demo) demo.hidden = !me.demo;
    fillRecovery();
    renderGoogleLinks();
    const disp = qs('#link-display');
    if (disp) disp.href = me.urls.display;
    const dispFull = qs('#link-display-full');
    if (dispFull) { dispFull.href = me.urls.display; dispFull.textContent = me.urls.display; }
    const exe = qs('#link-installer');
    if (exe) exe.href = me.urls.installer;
    const bat = qs('#link-bat');
    const batUrl = `/download/ShulBoard-${me.shul.slug}.bat`;
    if (bat) bat.href = batUrl;

    // כתובת הצג בכל המקומות שמציגים אותה
    const url = me.urls.display;
    set('#home-url', url);
    set('#link-display-text', url);
    set('#wz-display-url', url);
    set('#wz-shul-name', me.shul.name);
    for (const [sel, href] of [
      ['#home-open', url], ['#wz-open', url],
      ['#wz-link-installer', me.urls.installer], ['#wz-link-bat', batUrl],
    ]) { const a = qs(sel); if (a) a.href = href; }
    renderQr('#install-qr', url);
    renderQr('#wz-qr', url);

    // התצוגה המקדימה טוענת את הצג האמיתי של בית הכנסת המחובר.
    // נטען פעם אחת בלבד — טעינה חוזרת הייתה מאפסת שינויי עיצוב שטרם נשמרו.
    const pv = qs('#design-preview');
    if (pv && pv.dataset.loadedFor !== me.shul.slug) {
      pv.dataset.loadedFor = me.shul.slug;
      pv.src = me.urls.display;
      scalePreview();
    }
    const list = qs('#gabbaim-list');
    if (list) {
      list.innerHTML = '';
      (me.gabbaim || []).forEach(g => {
        list.appendChild(el('li', {}, `${g.name}${g.is_owner ? ' (פתח את החשבון)' : ''}`));
      });
    }
    for (const sel of ['#activity-list', '#home-activity']) {
      const act = qs(sel);
      if (!act) continue;
      act.innerHTML = '';
      const rows = me.recentActivity || [];
      if (!rows.length) act.appendChild(el('li', {}, 'עדיין אין פעילות.'));
      rows.slice(0, sel === '#home-activity' ? 6 : 15).forEach(a => {
        const when = new Date(a.created_at).toLocaleString('he-IL');
        // התוויות בצמתים משלהן, כדי שהתרגום יתפוס אותן בלי התאריך והשם שלפניהן
        act.appendChild(el('li', {}, `${when} · ${a.gabbai || '—'} · `, el('span', {}, ACTION_LABELS[a.action] || a.action),
          ...(a.detail ? [' · ', el('span', {}, SECTION_LABELS[a.detail] || a.detail)] : [])));
      });
    }
  }

  const ACTION_LABELS = {
    register: 'פתיחת בית הכנסת', login: 'כניסה', 'login-failed': 'ניסיון כניסה שנכשל',
    save: 'שמירה', upload: 'העלאת קובץ', delete: 'מחיקה',
    'ai-save': 'שינוי של עוזר AI', 'ai-undo': 'ביטול שינוי של עוזר AI',
    'ai-connect': 'חיבור עוזר AI', 'ai-disconnect': 'ניתוק עוזר AI',
    'mail-connect': 'חיבור תיבת מייל', 'mail-connect-fail': 'חיבור תיבת מייל שנכשל', 'mail-disconnect': 'ניתוק תיבת מייל',
    'mail-send': 'שליחת מייל לקהילה', 'mail-test': 'שליחת מייל ניסיון',
  };
  const SECTION_LABELS = {
    config: 'הגדרות ומראה', rooms: 'זמני תפילות', memorial: 'הנצחות', announcements: 'הודעות',
    'special-times': 'חגים ואירועים', 'zmanim-calendar': 'לוח זמנים שנתי',
    'media-playlist': 'חלון המודעות', screens: 'מסכים ופריסה',
    dedications: 'הקדשות וברכות', shiurim: 'שיעורים', texts: 'טקסטים מתחלפים', shabbatot: 'שבתות',
    members: 'חברי הקהילה', needs: 'בקשות לתרומה', graphics: 'גרפיקות',
  };

  // קוד QR של כתובת הצג — לפתיחה מהירה בטלוויזיה חכמה או בטאבלט
  function renderQr(sel, url) {
    const box = qs(sel);
    if (!box || !window.QRCode || box.dataset.for === url) return;
    box.dataset.for = url;
    box.innerHTML = '';
    try { new QRCode(box, { text: url, width: 140, height: 140, correctLevel: QRCode.CorrectLevel.M }); }
    catch { box.remove(); }
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); status('הכתובת הועתקה ✓', 'success'); }
    catch { status('לא ניתן להעתיק אוטומטית — סמנו והעתיקו ידנית', 'error'); }
  }

  async function logout() {
    try { await Api.logout(); } catch {}
    stopScreensPolling();
    localStorage.removeItem(LS_GABBAI);
    qs('#login-password').value = '';
    qs('#app-view').style.display = 'none';
    qs('#login-view').style.display = '';
    resetMail();
  }

  // ---------- ניווט ----------
  // בלשוניות המראה והמסכים התצוגה המקדימה צמודה לצד; בשאר היא מוסתרת
  // (display:none לא טוען מחדש את ה-iframe, כך שהמצב שטרם נשמר נשאר).
  const PREVIEW_TABS = new Set(['design', 'screens', 'text']);

  function switchTab(name) {
    if (!qs(`.tab-content[data-tab="${name}"]`)) name = 'home';
    qsa('#admin-nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    qsa('.tab-content').forEach(c => c.classList.toggle('active', c.dataset.tab === name));
    qs('#admin-shell').classList.toggle('with-preview', PREVIEW_TABS.has(name));
    if (name === 'home') { renderHome(); renderLiveScreens(true); }
    if (name === 'design') { renderDesign(); scalePreview(); pushDesignPreview(); }
    if (name === 'screens') { renderScreens(); scalePreview(); }
    if (name === 'text') { renderDesign(); renderBoxText(); scalePreview(); pushDesignPreview(); pushScreensPreview(); }
    if (name === 'mail') renderMail();
    if (name === 'assistant') { renderGraphics(); renderAssistants(); }
    window.scrollTo({ top: 0 });
  }

  function setupTabs() {
    qsa('#admin-nav button').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    qsa('[data-goto]').forEach(btn => btn.addEventListener('click', async () => {
      // מתוך האשף — מסיימים אותו קודם, כדי שהוא לא יקפוץ שוב בכניסה הבאה
      if (qs('#wizard-view').style.display !== 'none') await wizardFinish();
      switchTab(btn.dataset.goto);
    }));
    window.addEventListener('resize', scalePreview);
  }

  // ---------- General ----------
  function renderGeneral() {
    const c = state.data.config;
    qs('#g-name').value = c.synagogueName || '';
    qs('#g-address').value = c.location.address || '';
    qs('#g-lat').value = c.location.latitude ?? '';
    qs('#g-lon').value = c.location.longitude ?? '';
    qs('#g-tz').value = c.location.timezone || 'Asia/Jerusalem';
    qs('#g-candle').value = c.location.candleLightingMinutes ?? 18;
    qs('#g-israel').value = isIsraelLoc(c.location) ? 'il' : 'diaspora';
    renderCityChips('#g-cities', (city) => { applyCity(city); renderGeneral(); });
  }

  // ערים נפוצות — לחיצה אחת במקום קואורדינטות
  function renderCityChips(sel, onPick) {
    const row = qs(sel);
    if (!row) return;
    row.innerHTML = '';
    const loc = state.data.config.location || {};
    let abroad = false;
    for (const c of SB_PRESETS.CITIES) {
      if (!abroad && c.tz !== IL_TZ) {
        abroad = true;
        row.appendChild(el('div', { class: 'small', style: 'flex-basis:100%;margin-top:4px;' }, 'חוץ לארץ'));
      }
      const active = Math.abs(Number(loc.latitude) - c.lat) < 0.01 && Math.abs(Number(loc.longitude) - c.lon) < 0.01;
      row.appendChild(el('button', {
        class: `chip${active ? ' active' : ''}`, type: 'button', onclick: () => onPick(c),
      }, c.name));
    }
  }
  const IL_TZ = 'Asia/Jerusalem';
  // כמו בצג: מה שהגבאי בחר, ואם לא בחר — לפי אזור הזמן
  const isIsraelLoc = (loc) => (typeof loc.israel === 'boolean'
    ? loc.israel : !loc.timezone || loc.timezone === IL_TZ);
  // עתים לבינה (ברירת המחדל) או החישוב הקודם — ב-presets.js, ZMAN_CALC
  const itimMethod = () => state.data.config.location?.zmanimMethod !== 'classic';
  // הדלקת נרות כמנהג המקום: בעתים לבינה לפי טבלת הערים של הלוח
  const luachCandle = (loc, fallback) => (itimMethod()
    ? SB_PRESETS.luachCustom(Number(loc.latitude), Number(loc.longitude), isIsraelLoc(loc)).candle
    : fallback);
  // הגובה של מקום (Open-Meteo), לשקיעה לפי הגובה בארץ
  async function elevationAt(lat, lon) {
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`);
      const m = Number((await res.json())?.elevation?.[0]);
      return Number.isFinite(m) ? Math.round(m) : null;
    } catch { return null; }
  }
  function applyCity(c) {
    const loc = state.data.config.location;
    loc.latitude = c.lat;
    loc.longitude = c.lon;
    loc.timezone = c.tz || IL_TZ;
    loc.israel = loc.timezone === IL_TZ;
    loc.candleLightingMinutes = luachCandle(loc, c.candle);
    if (typeof c.elev === 'number') loc.elevation = c.elev; else delete loc.elevation;
    if (!String(loc.address || '').trim()) loc.address = c.name;
    markDirty();
  }
  function bindGeneral() {
    const fields = [
      ['#g-name', (v) => state.data.config.synagogueName = v],
      ['#g-address', (v) => state.data.config.location.address = v],
      // נקודה חדשה — הגובה הישן כבר לא שלה; הצג ישאל לבד
      ['#g-lat', (v) => { state.data.config.location.latitude = parseFloat(v) || 0; delete state.data.config.location.elevation; }],
      ['#g-lon', (v) => { state.data.config.location.longitude = parseFloat(v) || 0; delete state.data.config.location.elevation; }],
      ['#g-tz', (v) => state.data.config.location.timezone = v],
      ['#g-candle', (v) => state.data.config.location.candleLightingMinutes = parseInt(v, 10) || 18],
      ['#g-israel', (v) => state.data.config.location.israel = v === 'il'],
    ];
    for (const [sel, setter] of fields) {
      qs(sel).addEventListener('input', (e) => { setter(e.target.value); markDirty(); });
    }
    try {
      const dl = qs('#g-tz-list');
      for (const tz of Intl.supportedValuesOf('timeZone')) dl.appendChild(el('option', { value: tz }));
    } catch {}
    qs('#g-geocode').addEventListener('click', () => geocodeAddress('#g-address', '#g-geocode-status').then(ok => { if (ok) renderGeneral(); }));
  }

  // אזור הזמן לפי קואורדינטות (Open-Meteo, שהצג כבר משתמש בו למזג האוויר).
  // יהודה ושומרון וגבולות עזה מגיעים כ-Asia/Hebron או Asia/Gaza, אבל הקהילות שם
  // הולכות לפי שעון ישראל ולוח ארץ ישראל.
  async function timezoneAt(lat, lon) {
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=1`);
      const tz = (await res.json()).timezone;
      if (!tz || tz === 'GMT') return null;
      return tz === 'Asia/Hebron' || tz === 'Asia/Gaza' ? IL_TZ : tz;
    } catch { return null; }
  }

  // איתור כתובת (OpenStreetMap). מחזיר true אם נמצא ועודכן המיקום.
  async function geocodeAddress(inputSel, statusSel) {
    const address = qs(inputSel).value.trim();
    const st = qs(statusSel);
    if (!address) { st.textContent = 'הזינו כתובת'; return false; }
    st.textContent = 'מחפש...';
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`;
      const res = await fetch(url, { headers: { 'Accept-Language': 'he' } });
      const data = await res.json();
      if (!data.length) { st.textContent = 'לא נמצא — נסו לבחור עיר מהרשימה'; return false; }
      const { lat, lon, display_name } = data[0];
      const loc = state.data.config.location;
      loc.address = address;
      loc.latitude = parseFloat(lat);
      loc.longitude = parseFloat(lon);
      // אזור הזמן של המקום עצמו — בלעדיו אנטוורפן קיבלה את שעון ישראל
      const [tz, elev] = await Promise.all([timezoneAt(loc.latitude, loc.longitude), elevationAt(loc.latitude, loc.longitude)]);
      if (elev != null) loc.elevation = elev; else delete loc.elevation;
      if (tz) {
        loc.timezone = tz;
        loc.israel = tz === IL_TZ;
        if (!loc.israel && Number(loc.candleLightingMinutes) === 40) loc.candleLightingMinutes = 18;
      } else if (!loc.timezone) loc.timezone = IL_TZ;
      if (itimMethod()) loc.candleLightingMinutes = luachCandle(loc, loc.candleLightingMinutes);
      st.textContent = `נמצא: ${display_name}`;
      if (!tz) st.textContent += ' — לא זוהה אזור הזמן, בדקו אותו בהגדרות המתקדמות';
      markDirty();
      return true;
    } catch (e) {
      st.textContent = `שגיאה: ${e.message}`;
      return false;
    }
  }

  // ================= הקדשות וברכות =================
  // ראשי קוביות של ימי השבוע. אות בודדת היא מפתח מסוכן מדי למילון שמתרגם לפי
  // טקסט המקור — "ש" מופיע גם בתוכן של גבאי — ולכן הבחירה כאן ולא שם.
  const isEn = () => window.SB_I18N?.lang === 'en';
  const dayNames = () => (isEn()
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']);

  function cardHead(title, onDelete) {
    return el('div', { class: 'head' }, el('strong', {}, title),
      el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: onDelete }, 'מחיקה'));
  }
  const inputFor = (obj, key, type = 'text', placeholder = '', onInput) => {
    const i = el('input', { type, placeholder });
    i.value = obj[key] ?? '';
    i.addEventListener('input', () => { obj[key] = i.value; markDirty(); if (onInput) onInput(); });
    return i;
  };
  const fieldOf = (label, input) => el('div', { class: 'field' }, el('label', {}, label), input);

  function renderDedications() {
    const host = qs('#ded-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.dedications.entries;
    if (!list.length) { host.appendChild(el('div', { class: 'empty-state' }, 'אין הקדשות — הוסיפו "לעילוי נשמת", "לרפואה" או "מזל טוב".')); return; }
    list.forEach((d) => {
      const card = el('div', { class: 'entry-card' });
      const title = el('strong', {}, d.text || '(ריק)');
      card.appendChild(el('div', { class: 'head' }, title,
        el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: () => {
          state.data.dedications.entries = list.filter(x => x !== d); markDirty(); renderDedications();
        } }, 'מחיקה')));
      const chips = el('div', { class: 'type-chips' });
      for (const t of P.DEDICATION_TYPES) {
        chips.appendChild(el('button', { class: `chip${d.type === t.id ? ' active' : ''}`, type: 'button',
          onclick: () => { d.type = t.id; markDirty(); renderDedications(); } }, `${t.icon} ${t.name}`));
      }
      card.appendChild(fieldOf('סוג', chips));
      card.appendChild(fieldOf('הטקסט (למשל: ר׳ יעקב בן משה ז״ל / דוד ושרה כהן להולדת הבת)',
        inputFor(d, 'text', 'text', '', () => { title.textContent = d.text || '(ריק)'; })));
      card.appendChild(el('div', { class: 'row-3' },
        fieldOf('מאת / הערה (רשות)', inputFor(d, 'from', 'text', 'לדוגמה: נתרם ע״י משפחת לוי')),
        fieldOf('מתאריך (רשות)', inputFor(d, 'startDate', 'date')),
        fieldOf('עד תאריך (רשות)', inputFor(d, 'endDate', 'date'))));
      host.appendChild(card);
    });
  }

  // ================= שיעורים =================
  function renderShiurim() {
    const host = qs('#shiur-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.shiurim.entries;
    if (!list.length) { host.appendChild(el('div', { class: 'empty-state' }, 'אין שיעורים — הוסיפו שיעור קבוע.')); return; }
    list.forEach((sh, idx) => {
      const card = el('div', { class: 'entry-card' });
      const title = el('strong', {}, sh.title || '(ללא שם)');
      card.appendChild(el('div', { class: 'head' }, title,
        el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: () => {
          state.data.shiurim.entries = list.filter(x => x !== sh); markDirty(); renderShiurim();
        } }, 'מחיקה')));
      card.appendChild(el('div', { class: 'row' },
        fieldOf('נושא השיעור או שם הכולל', inputFor(sh, 'title', 'text', 'לדוגמה: דף היומי, כולל סדר ב׳', () => { title.textContent = sh.title || '(ללא שם)'; })),
        fieldOf('מגיד השיעור (רשות)', inputFor(sh, 'lecturer', 'text', 'הרב ...'))));
      // גם לשיעור אפשר "רבע שעה לפני מנחה" — אותו עורך של זמני התפילה
      const time = el('div', { class: 'tm-entry tm-inline' });
      for (const f of timeFields(list, idx, renderShiurim)) time.appendChild(f);
      const days = el('div', { class: 'day-chips' });
      const active = Array.isArray(sh.days) ? sh.days : [];
      dayNames().forEach((name, i) => {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = active.includes(i);
        const lab = el('label', { class: cb.checked ? 'on' : '' }, cb, name);
        cb.addEventListener('change', () => {
          const cur = Array.isArray(sh.days) ? [...sh.days] : [];
          sh.days = cb.checked ? [...new Set([...cur, i])].sort() : cur.filter(x => x !== i);
          lab.classList.toggle('on', cb.checked); markDirty();
        });
        days.appendChild(lab);
      });
      card.appendChild(el('div', { class: 'row-3' },
        el('div', {}, fieldOf('שעת התחלה', time), fieldOf('שעת סיום (רשות)', inputFor(sh, 'endTime', 'time'))),
        fieldOf('ימים (ריק = כל יום)', days),
        fieldOf('מקום (רשות)', inputFor(sh, 'place', 'text', 'בית המדרש'))));
      host.appendChild(card);
    });
  }

  // ================= טקסטים מתחלפים =================
  function renderTexts() {
    const host = qs('#text-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.texts.entries;
    if (!list.length) { host.appendChild(el('div', { class: 'empty-state' }, 'אין טקסטים — הוסיפו הלכה יומית, פסוק או דבר תורה קצר.')); return; }
    list.forEach((t) => {
      const card = el('div', { class: 'entry-card' });
      const title = el('strong', {}, t.title || '(ללא כותרת)');
      card.appendChild(el('div', { class: 'head' }, title,
        el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: () => {
          state.data.texts.entries = list.filter(x => x !== t); markDirty(); renderTexts();
        } }, 'מחיקה')));
      card.appendChild(fieldOf('כותרת (רשות)', inputFor(t, 'title', 'text', 'לדוגמה: הלכה יומית', () => { title.textContent = t.title || '(ללא כותרת)'; })));
      const ta = el('textarea', { placeholder: 'הטקסט שיוצג על הצג' });
      ta.value = t.body || '';
      ta.addEventListener('input', () => { t.body = ta.value; markDirty(); });
      card.appendChild(fieldOf('תוכן', ta));
      host.appendChild(card);
    });
  }

  // ================= פרטי קשר =================
  function renderContact() {
    const host = qs('#contact-fields');
    if (!host) return;
    host.innerHTML = '';
    const c = state.data.config.contact || (state.data.config.contact = {});
    if (!Array.isArray(c.funds)) c.funds = [];
    host.appendChild(el('div', { class: 'row' },
      fieldOf('כתובת לתצוגה', inputFor(c, 'address', 'text', 'לדוגמה: רחוב הדף היומי 5, קומת כניסה')),
      fieldOf('מייל', inputFor(c, 'email', 'text', 'shul@example.com'))));
    host.appendChild(el('div', { class: 'row' },
      fieldOf('קו הודעות וצינתוקים', inputFor(c, 'hotline', 'text', '02-1234567')),
      fieldOf('טלפון', inputFor(c, 'phone', 'text', '050-1234567'))));
    host.appendChild(el('h3', {}, 'קופות בנדרים פלוס'));
    c.funds.forEach((f) => {
      host.appendChild(el('div', { class: 'tm-entry' },
        inputFor(f, 'name', 'text', 'שם הקופה, למשל: אחזקת בית הכנסת'),
        inputFor(f, 'number', 'text', 'מספר הקופה'),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { c.funds = c.funds.filter(x => x !== f); markDirty(); renderContact(); } }, '×')));
    });
    host.appendChild(el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
      c.funds.push({ name: '', number: '' }); markDirty(); renderContact();
    } }, '+ קופה'));
  }

  // ================= שבתות: תוספת לפרשה ומי דורש =================
  // הרשומות נשמרות לפי התאריך של השבת. שבת שעברה לא מוצגת, והרשומה הריקה נמחקת.
  function shabbatLabel(date) {
    const h = window.hebcal;
    try {
      const hd = new h.HDate(date);
      const strip = (t) => t.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '');
      const loc = isEn() ? 'ashkenazi' : 'he';
      const evs = h.HebrewCalendar.calendar({ start: hd, end: hd, sedrot: true, il: isIsraelLoc(state.data.config.location), locale: 'he' });
      const names = evs.filter(e => e.getFlags() & (h.flags.PARSHA_HASHAVUA | h.flags.SPECIAL_SHABBAT | h.flags.SHABBAT_MEVARCHIM | h.flags.ROSH_CHODESH | h.flags.CHAG | h.flags.CHOL_HAMOED))
        .map(e => strip(e.render(loc)));
      return [...names, isEn() ? hd.render('ashkenazi') : strip(hd.renderGematriya())].join(' · ');
    } catch { return ''; }
  }
  function renderShabbatot() {
    const host = qs('#shabbat-list');
    if (!host) return;
    host.innerHTML = '';
    const data = state.data.shabbatot;
    host.appendChild(fieldOf('הנוסח שלפני שם הדרשן', inputFor(data, 'prefix', 'text', 'בליל שב״ק ידרוש')));
    const day = new Date();
    day.setHours(12, 0, 0, 0);
    day.setDate(day.getDate() + (6 - day.getDay()));
    for (let i = 0; i < 10; i++, day.setDate(day.getDate() + 7)) {
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      const e = { note: '', speaker: '', ...data.entries[key] };
      const keep = () => {
        if (e.note.trim() || e.speaker.trim()) data.entries[key] = e; else delete data.entries[key];
      };
      host.appendChild(el('div', { class: 'entry-card' },
        el('div', { class: 'head' }, el('strong', {}, shabbatLabel(new Date(day)) || key), el('span', { class: 'small' }, day.toLocaleDateString(isEn() ? 'en-US' : 'he-IL'))),
        el('div', { class: 'row' },
          fieldOf('תוספת ליד שם הפרשה (רשות)', inputFor(e, 'note', 'text', 'לדוגמה: שבת חתן', keep)),
          fieldOf('מי דורש בליל שבת (רשות)', inputFor(e, 'speaker', 'text', 'הרב ... שליט״א', keep)))));
    }
  }

  // ================= בקשות לתרומה =================
  function renderNeeds() {
    const host = qs('#needs-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.needs.entries;
    if (!list.length) host.appendChild(el('div', { class: 'empty-state' }, 'אין בקשות — הוסיפו למשל "מזגן לעזרת נשים".'));
    list.forEach((n) => {
      host.appendChild(el('div', { class: 'entry-card' },
        cardHead(n.title || '(ללא שם)', () => { state.data.needs.entries = list.filter(x => x !== n); markDirty(); renderNeeds(); }),
        el('div', { class: 'row-3' },
          fieldOf('למה התרומה', inputFor(n, 'title', 'text', 'לדוגמה: מזגן')),
          fieldOf('סכום (רשות)', inputFor(n, 'amount', 'text', 'לדוגמה: 800 ₪ לחודש')),
          fieldOf('הערה (רשות)', inputFor(n, 'note', 'text', 'לדוגמה: אפשר גם שותפות חלקית')))));
    });
  }

  // ================= חברי בית הכנסת =================
  function renderMembers() {
    const host = qs('#members-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.members.entries;
    if (!list.length) host.appendChild(el('div', { class: 'empty-state' }, 'אין חברים ברשימה.'));
    list.forEach((m) => {
      host.appendChild(el('div', { class: 'tm-entry' },
        inputFor(m, 'name', 'text', 'שם'),
        el('label', { class: 'small' }, 'הצטרף בתאריך (רשות) ', inputFor(m, 'joined', 'date')),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
          state.data.members.entries = list.filter(x => x !== m); markDirty(); renderMembers();
        } }, '×')));
    });
  }
  function bindCommunity() {
    qs('#add-need-btn')?.addEventListener('click', () => {
      state.data.needs.entries.push({ title: '', amount: '', note: '' }); markDirty(); renderNeeds();
    });
    qs('#add-member-btn')?.addEventListener('click', () => {
      state.data.members.entries.push({ name: '', joined: '' }); markDirty(); renderMembers();
    });
    // הדבקת רשימה: שם בכל שורה. שם שכבר קיים לא נוסף שוב
    qs('#members-paste-btn')?.addEventListener('click', () => {
      const box = qs('#members-paste');
      const have = new Set(state.data.members.entries.map(m => String(m.name || '').trim()));
      for (const name of box.value.split(/\r?\n/).map(s => s.trim())) {
        if (name && !have.has(name)) { have.add(name); state.data.members.entries.push({ name, joined: '' }); }
      }
      box.value = '';
      markDirty(); renderMembers();
    });
  }

  // ================= מראה הצג =================
  // הקטלוג (מראות, ערכות, סגנונות, גופנים) יושב ב-js/presets.js ומשותף לצג.

  const P = window.SB_PRESETS;
  const design = () => state.data.config.design;

  // resolveDesign משלים ברירות מחדל; preset נשמר ריק כשהגבאי כיוונן ידנית
  function normalizeDesign(d) {
    return { ...P.resolveDesign(d), preset: (d && typeof d.preset === 'string') ? d.preset : '' };
  }

  const presetMatches = (p, d) =>
    p.theme === d.theme && p.style === d.style && p.layout === d.layout && p.font === d.font &&
    !Object.values(d.fonts || {}).some(Boolean);

  // כרטיס בגלריה: ציור סכמטי של הלוח בצבעי הערכה — בלי לטעון iframe לכל מראה
  function presetCard(p, active, onClick) {
    const t = P.byId(P.THEMES, p.theme) || P.THEMES[0];
    const thumb = el('div', { class: 'preset-thumb', 'data-layout': p.layout, 'data-style': p.style });
    thumb.style.setProperty('--p-bg', t.swatch.bg);
    thumb.style.setProperty('--p-card', t.swatch.card);
    thumb.style.setProperty('--p-accent', t.swatch.accent);
    thumb.style.setProperty('--p-text', t.swatch.text);
    thumb.innerHTML =
      '<div class="pt-head"><span class="pt-title"></span><span class="pt-clock"></span></div>' +
      '<div class="pt-cols"><div class="c1"><i></i><i></i><i></i></div>' +
      '<div class="c2"><i></i><i></i><i></i><i></i></div><div class="c3"><i></i><i></i></div></div>';
    return el('button', { class: `preset-card${active ? ' active' : ''}`, type: 'button', onclick: onClick },
      thumb, el('div', { class: 'preset-name' }, p.name), el('div', { class: 'preset-desc' }, p.desc));
  }

  function renderPresetGrid(sel, onPick) {
    const grid = qs(sel);
    if (!grid) return;
    grid.innerHTML = '';
    const d = design();
    for (const p of P.DESIGN_PRESETS) {
      const active = d.preset ? d.preset === p.id : presetMatches(p, d);
      grid.appendChild(presetCard(p, active, () => onPick(p)));
    }
  }

  function applyPreset(p) {
    const d = design();
    d.preset = p.id;
    d.theme = p.theme; d.style = p.style; d.layout = p.layout; d.font = p.font; d.fonts = {};
    d.accent = '';
    markDirty();
    renderDesign();
    pushDesignPreview();
  }

  // ================= לוחות מוכנים =================
  // מראה + תבנית מסך (P.STARTER_BOARDS). כל כרטיס הוא הצג של בית הכנסת עצמו בהקטנה,
  // עם השם והזמנים שלו, כך שרואים לפני הבחירה איך זה ייראה על הקיר. ה-iframe נטען רק
  // כשהכרטיס נגלל לתצוגה, ומקבל את הלוח המוכן בהודעות כמו התצוגה המקדימה הרגילה.
  const starterTemplate = (st) => P.byId(P.SCREEN_TEMPLATES, st.template);
  const starterBlocks = (t) => t.blocks.map(b => ({ ...b, id: `b-${b.type}-${Math.random().toString(36).slice(2, 7)}` }));
  const blocksSig = (bs) => (bs || []).map(b => `${b.type}:${b.x},${b.y},${b.w},${b.h}`).sort().join('|');
  function starterActive(st) {
    const sc = scData(), t = starterTemplate(st);
    return design().preset === st.preset && !!sc?.enabled
      && blocksSig(sc.screens?.[0]?.blocks) === blocksSig(t?.blocks);
  }
  // המראה של הלוח המוכן על גבי מה שכבר נבחר: הלוגו, הרקע והגודל נשארים
  function starterDesign(st) {
    const p = P.byId(P.DESIGN_PRESETS, st.preset);
    return { ...design(), preset: p.id, theme: p.theme, style: p.style, layout: p.layout, font: p.font, fonts: {}, accent: '' };
  }
  function feedStarter(frame, st) {
    const w = frame.contentWindow, t = starterTemplate(st);
    if (!w || !t) return;
    w.postMessage({
      type: 'PREVIEW_DESIGN', design: starterDesign(st), display: { ...(state.data.config.display || {}) },
      location: { ...(state.data.config.location || {}) },
    }, location.origin);
    w.postMessage({
      type: 'PREVIEW_SCREENS', screenIndex: 0,
      screens: { enabled: true, aspect: t.aspect || '16:9', screens: [{ id: 'starter', name: st.name, seconds: 600, blocks: starterBlocks(t) }] },
    }, location.origin);
  }
  // ה-iframe מרונדר בגודל מסך אמיתי ומוקטן לכרטיס; מסך אנכי — לפי הגובה, במרכז
  function fitStarter(box) {
    const frame = box.querySelector('iframe');
    if (!frame) return;
    const vertical = box.dataset.aspect === '9:16';
    const vw = vertical ? 1080 : 1920, vh = vertical ? 1920 : 1080;
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    const k = Math.min(W / vw, H / vh);
    frame.style.width = vw + 'px';
    frame.style.height = vh + 'px';
    frame.style.left = `${(W - vw * k) / 2}px`;
    frame.style.transform = `scale(${k})`;
  }
  const _starterResize = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => fitStarter(e.target))) : null;
  const _starterSeen = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    _starterSeen.unobserve(e.target);
    e.target._load?.();
  }), { rootMargin: '200px' }) : null;
  // הכרטיסים הישנים בגריד: ה-iframe שלהם נטען כבר, אז מעדכנים במקום לבנות מחדש
  function renderStarters(sel, onPicked) {
    const grid = qs(sel);
    if (!grid || !state.me?.urls?.display) return;
    if (grid.dataset.built === state.me.shul.slug) {
      for (const card of grid.children) {
        const st = P.byId(P.STARTER_BOARDS, card.dataset.id);
        card.classList.toggle('active', !!st && starterActive(st));
      }
      return;
    }
    grid.dataset.built = state.me.shul.slug;
    grid.innerHTML = '';
    for (const st of P.STARTER_BOARDS) {
      const t = starterTemplate(st);
      if (!t) continue;
      const frame = el('iframe', { title: st.name, tabindex: '-1', 'aria-hidden': 'true' });
      frame.addEventListener('load', () => feedStarter(frame, st));
      const box = el('div', { class: 'starter-thumb', 'data-aspect': t.aspect || '16:9' }, frame,
        el('span', { class: 'starter-loading' }, 'טוען…'));
      box._load = () => { frame.src = state.me.urls.display; fitStarter(box); };
      const card = el('button', {
        class: `starter-card${starterActive(st) ? ' active' : ''}`, type: 'button', 'data-id': st.id,
        onclick: () => { applyStarter(st); onPicked?.(st); },
      }, box, el('div', { class: 'preset-name' }, st.name), el('div', { class: 'preset-desc' }, st.desc));
      grid.appendChild(card);
      if (_starterSeen) _starterSeen.observe(box); else box._load();
      _starterResize?.observe(box);
    }
  }
  // הלוח המוכן: המראה, ומסך ראשון בתבנית שלו (שאר המסכים נשארים). מצב המסכים נדלק.
  function applyStarter(st) {
    const t = starterTemplate(st);
    const sc = scData();
    const first = sc.screens[0];
    if (sc.enabled && first && first.blocks.length > 1 && blocksSig(first.blocks) !== blocksSig(t.blocks)
      && !P.SCREEN_TEMPLATES.some(x => blocksSig(x.blocks) === blocksSig(first.blocks))
      && !confirm(`הסידור של "${first.name}" ישתנה לסידור של "${st.name}". להמשיך?`)) return;
    Object.assign(design(), starterDesign(st));
    first.blocks = starterBlocks(t);
    sc.aspect = t.aspect || (sc.aspect === '9:16' || sc.aspect === '3:4' ? '16:9' : sc.aspect || '16:9');
    sc.enabled = true;
    scActive = 0;
    scSelected = null;
    markDirty();
    renderDesign();
    if (qs('#sc-editor')) renderScreens();
    pushDesignPreview();
    pushScreensPreview();
    scalePreview();
    for (const g of qsa('.starter-grid')) for (const card of g.children) {
      const s2 = P.byId(P.STARTER_BOARDS, card.dataset.id);
      card.classList.toggle('active', !!s2 && starterActive(s2));
    }
    status(`הלוח "${st.name}" נבחר — אפשר לכוונן צבעים, גופן ולוגו, ולשמור`, 'success');
  }

  // כוונון ידני מנתק את המראה מהכרטיס — הכרטיס יסומן שוב רק אם הערכים חוזרים להתאים
  function tune(fn) {
    fn(design());
    design().preset = '';
    markDirty();
    renderDesign();
    pushDesignPreview();
  }

  function fillSelect(sel, list, value) {
    const s = qs(sel);
    if (!s) return;
    s.innerHTML = '';
    for (const item of list) s.appendChild(el('option', { value: item.id }, item.desc ? `${item.name} — ${item.desc}` : item.name));
    s.value = value;
  }

  function renderDesign() {
    const d = design();
    if (!qs('#preset-grid')) return;
    renderStarters('#starter-grid');
    renderPresetGrid('#preset-grid', applyPreset);

    renderThemeRow('#d-theme-row');
    fillSelect('#d-style', P.STYLES, d.style);
    fillSelect('#d-layout', P.LAYOUTS, d.layout);
    renderFontRow('#d-font-row');
    renderOwnFonts();
    renderFontParts('#d-font-parts');

    const themeAccent = (P.byId(P.THEMES, d.theme) || P.THEMES[0]).swatch.accent;
    qs('#d-accent').value = d.accent || themeAccent;
    qs('#d-accent-reset').disabled = !d.accent;

    const pct = Math.round((d.scale || 1) * 100);
    qs('#d-scale').value = pct;
    qs('#d-scale-val').textContent = pct + '%';
    for (const key of ['titleScale', 'headerScale']) {
      const p = Math.round((d[key] || 1) * 100);
      qs(`#d-${key}`).value = p;
      qs(`#d-${key}-val`).textContent = `${p}%`;
    }
    qs('#d-density').value = d.density || 'auto';
    qs('#d-scroll').value = d.scroll || 'normal';
    qs('#d-tickerSpeed').value = d.tickerSpeed || 'normal';

    qs('#d-bg-image').value = d.backgroundImage || '';
    const ov = Math.round((d.backgroundOverlay ?? 0.45) * 100);
    qs('#d-bg-overlay').value = ov;
    qs('#d-bg-overlay-val').textContent = ov + '%';
    qs('#d-bg-fit').value = d.backgroundFit || 'cover';
    qs('#d-bg-blur').value = d.backgroundBlur || 0;
    qs('#d-bg-blur-val').textContent = String(d.backgroundBlur || 0);

    const up = qs('#d-show-upcoming');
    if (up) up.checked = state.data.config.display?.showUpcoming !== false;
    const hl = qs('#d-header-logo');
    if (hl) hl.checked = !!state.data.config.display?.headerLogo;
    renderFeatures();

    renderBgGrid();
    renderLogoPicker();
  }

  // ---------- "מה מוצג על הלוח": תכונות הצג ----------
  const FEATURE_FLAGS = ['todayLine', 'fastTimes', 'nextHighlight', 'hidePast', 'extendedMentions', 'time12', 'parashaExtras', 'moladTime', 'moladTrue'];
  const disp = () => {
    const c = state.data.config;
    if (!c.display || typeof c.display !== 'object') c.display = {};
    return c.display;
  };

  // הבחירה מה להציג מהמולד — רק כשהמולד מוצג בלוח השבת
  const showMoladChoice = () => { const r = qs('#f-moladShow-row'); if (r) r.style.display = disp().moladTime ? '' : 'none'; };

  function renderFeatures() {
    if (!qs('#features-panel')) return;
    const d = disp();
    for (const k of FEATURE_FLAGS) { const cb = qs(`#f-${k}`); if (cb) cb.checked = !!d[k]; }
    const mm = qs('#f-moladMethod'); if (mm) { mm.value = d.moladMethod || ''; if (mm.selectedIndex < 0) mm.value = ''; }
    const ms = qs('#f-moladShow'); if (ms) { ms.value = d.moladShow === 'clock' ? 'clock' : ''; showMoladChoice(); }
    const kl = qs('#f-kiddushLevana'); if (kl) kl.value = ['3', '7'].includes(d.kiddushLevana) ? d.kiddushLevana : '';
    const w = qs('#f-weather'); if (w) w.checked = !!(d.weather && d.weather.enabled);
    const wf = qs('#f-weatherF'); if (wf) wf.checked = d.weather?.unit === 'f';
    const chips = qs('#f-learning');
    if (chips) {
      const sel = Array.isArray(d.learning) ? d.learning : ['dafyomi'];
      chips.innerHTML = '';
      for (const l of P.LEARNING) {
        chips.appendChild(el('button', {
          class: `chip${sel.includes(l.id) ? ' active' : ''}`, type: 'button',
          onclick: () => {
            const cur = Array.isArray(d.learning) ? [...d.learning] : ['dafyomi'];
            d.learning = cur.includes(l.id) ? cur.filter(x => x !== l.id) : [...cur, l.id];
            markDirty(); renderFeatures(); pushDesignPreview();
          },
        }, l.name));
      }
    }
    const sl = d.sleep || {};
    if (qs('#f-sleep')) qs('#f-sleep').checked = !!sl.enabled;
    if (qs('#f-sleep-from')) qs('#f-sleep-from').value = sl.from || '23:30';
    if (qs('#f-sleep-to')) qs('#f-sleep-to').value = sl.to || '05:00';
    if (qs('#f-textsSeconds')) qs('#f-textsSeconds').value = d.textsSeconds || 15;
    renderLangSwitches();
  }

  // שפת הצג — שני כפתורים גדולים במקום רשימה נפתחת, באותו רכיב בלוח הבית, באשף
  // ובלשונית "מראה הצג". זו הגדרה של בית הכנסת (config.display.lang), לא של הדפדפן.
  const DISPLAY_LANGS = [
    { id: 'he', name: 'עברית', sub: 'לוח בעברית, מימין לשמאל', sample: 'שחרית · מנחה · ערבית' },
    { id: 'en', name: 'English', sub: 'Yeshivish English, left to right', sample: 'Shacharis · Mincha · Maariv' },
  ];
  function renderLangSwitches() {
    const cur = disp().lang === 'en' ? 'en' : 'he';
    for (const box of qsa('[data-lang-switch]')) {
      box.innerHTML = '';
      for (const l of DISPLAY_LANGS) {
        box.appendChild(el('button', {
          class: `lang-opt${l.id === cur ? ' active' : ''}`, type: 'button', 'data-i18n-skip': '',
          lang: l.id, dir: l.id === 'en' ? 'ltr' : 'rtl', 'aria-pressed': String(l.id === cur),
          onclick: () => setDisplayLang(l.id),
        }, el('b', {}, l.name), el('span', { class: 'lo-sub' }, l.sub), el('span', { class: 'lo-sample' }, l.sample)));
      }
    }
  }
  function setDisplayLang(lang) {
    if ((disp().lang === 'en' ? 'en' : 'he') === lang) return;
    disp().lang = lang;
    markDirty();
    renderLangSwitches();
    pushDesignPreview();
    status(lang === 'en' ? 'הצג יהיה באנגלית אחרי השמירה' : 'הצג יהיה בעברית אחרי השמירה', 'success');
  }

  function bindFeatures() {
    if (!qs('#features-panel')) return;
    for (const k of FEATURE_FLAGS) {
      const cb = qs(`#f-${k}`);
      if (cb) cb.addEventListener('change', () => { disp()[k] = cb.checked; if (k === 'moladTime') showMoladChoice(); markDirty(); pushDesignPreview(); });
    }
    qs('#f-moladShow')?.addEventListener('change', (e) => { disp().moladShow = e.target.value; markDirty(); pushDesignPreview(); });
    qs('#f-moladMethod')?.addEventListener('change', (e) => { disp().moladMethod = e.target.value; markDirty(); pushDesignPreview(); });
    qs('#f-kiddushLevana')?.addEventListener('change', (e) => { disp().kiddushLevana = e.target.value; markDirty(); pushDesignPreview(); });
    qs('#f-weather').addEventListener('change', (e) => { disp().weather = { ...(disp().weather || {}), enabled: e.target.checked }; markDirty(); pushDesignPreview(); });
    qs('#f-weatherF')?.addEventListener('change', (e) => { disp().weather = { ...(disp().weather || {}), unit: e.target.checked ? 'f' : 'c' }; markDirty(); pushDesignPreview(); });
    const sleepChanged = () => {
      disp().sleep = { enabled: qs('#f-sleep').checked, from: qs('#f-sleep-from').value || '23:30', to: qs('#f-sleep-to').value || '05:00' };
      markDirty(); pushDesignPreview();
    };
    for (const id of ['#f-sleep', '#f-sleep-from', '#f-sleep-to']) qs(id).addEventListener('change', sleepChanged);
    qs('#f-textsSeconds').addEventListener('input', (e) => { disp().textsSeconds = Math.max(4, parseInt(e.target.value, 10) || 15); markDirty(); pushDesignPreview(); });
  }

  // תמונות הרקע — מהקבצים שהועלו
  function renderBgGrid(sel = '#d-bg-grid', after = renderDesign) {
    const grid = qs(sel);
    if (!grid) return;
    const d = design();
    const pick = (url) => { d.backgroundImage = url; markDirty(); after(); pushDesignPreview(); };
    grid.innerHTML = '';
    grid.appendChild(el('button', {
      class: `bg-pick none${d.backgroundImage ? '' : ' active'}`, type: 'button', onclick: () => pick(''),
    }, 'בלי תמונה'));
    for (const m of state.media.filter(m => m.kind === 'image')) {
      const b = el('button', {
        class: `bg-pick${d.backgroundImage === m.url ? ' active' : ''}`, type: 'button', title: m.filename,
        onclick: () => pick(m.url),
      });
      b.style.backgroundImage = `url("${m.url}")`;
      grid.appendChild(b);
    }
  }

  // שורת ערכות צבע — משותפת לניהול ולאשף
  function renderThemeRow(sel, after) {
    const row = qs(sel);
    if (!row) return;
    const d = design();
    row.innerHTML = '';
    for (const t of P.THEMES) {
      const b = el('button', {
        class: `swatch${t.id === d.theme ? ' active' : ''}`, type: 'button', title: t.name,
        onclick: () => { tune(x => { x.theme = t.id; x.accent = ''; }); if (after) after(); },
      });
      b.style.setProperty('--s-bg', t.swatch.bg);
      b.style.setProperty('--s-accent', t.swatch.accent);
      row.appendChild(b);
    }
  }
  // הגופנים שבית הכנסת העלה, בשם הקובץ שלהם ונטענים כדי להופיע בגופן עצמו
  const ownFonts = () => state.media.filter(m => m.kind === 'font').map(m => {
    const f = { ...P.uploadedFont(`up-${m.id}`), name: m.filename.replace(/\.[^.]+$/, ''), media: m };
    P.loadUploadedFont(f);
    return f;
  });

  function renderOwnFonts() {
    const box = qs('#d-own-fonts');
    if (!box) return;
    box.innerHTML = '';
    for (const f of ownFonts()) {
      const name = el('span', { class: 'own-font-name' }, `${f.name} · אבגד 12:47`);
      name.style.fontFamily = f.sample;
      box.appendChild(el('div', { class: 'own-font' }, name,
        el('button', { class: 'btn btn-ghost btn-sm btn-danger', type: 'button', onclick: () => deleteOwnFont(f) }, 'מחיקה')));
    }
  }

  // כל המקומות שגופן יכול להיבחר בהם: העיצוב הכללי, חלקי הצג, וכל קובייה
  function dropFont(id) {
    const d = design();
    let used = false;
    const clean = (fonts) => { for (const k of Object.keys(fonts || {})) if (fonts[k] === id) { delete fonts[k]; used = true; } };
    if (d.font === id) { d.font = 'classic'; used = true; }
    clean(d.fonts);
    for (const sc of state.data.screens?.screens || []) for (const b of sc.blocks || []) clean(b.fonts);
    return used;
  }

  async function deleteOwnFont(f) {
    if (!confirm(`למחוק את הגופן "${f.name}"? מקומות שמשתמשים בו יחזרו לגופן הרגיל.`)) return;
    try {
      await Api.deleteMedia(f.media.id);
      const used = dropFont(f.id);
      if (used) markDirty();
      await renderMedia();
      pushDesignPreview();
      status(used ? 'הגופן נמחק — לחצו "שמירה ופרסום"' : 'הגופן נמחק', 'success');
    } catch (e) { status(e.message, 'error'); }
  }

  // האם יש בגופן אותיות עבריות: אם אין, הרוחב נקבע לפי הגופן החלופי ומשתנה איתו
  async function hasHebrew(family) {
    loadFontCatalog();
    const text = 'שלום אבגד', backs = ["'Heebo'", "'Suez One'"];
    await Promise.all(backs.map(b => document.fonts.load(`40px ${b}`, text).catch(() => {})));
    const ctx = document.createElement('canvas').getContext('2d');
    const width = (font) => { ctx.font = `40px ${font}`; return ctx.measureText(text).width; };
    if (width(backs[0]) === width(backs[1])) return true;   // אין מול מה להשוות
    return width(`'${family}', ${backs[0]}`) === width(`'${family}', ${backs[1]}`);
  }

  async function uploadFont(file) {
    if (!file) return;
    const family = `sb-check-${Date.now()}`;
    let face;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('הקובץ גדול מדי. המקסימום הוא 5MB');
      status(`מעלה את ${file.name}…`);
      // בדיקה בדפדפן לפני ההעלאה: קובץ פגום לא יגיע לצג
      try { face = await new FontFace(family, await file.arrayBuffer()).load(); }
      catch { throw new Error('הדפדפן לא מצליח לקרוא את הגופן. נסו קובץ TTF, OTF, WOFF או WOFF2 אחר'); }
      document.fonts.add(face);
      const hebrew = await hasHebrew(family);
      await Api.uploadMedia(file);
      await renderMedia();
      status(hebrew ? 'הגופן הועלה, ואפשר לבחור בו ברשימות הגופנים'
        : 'הגופן הועלה, אבל אין בו אותיות עבריות. הוא מתאים לשעון, לשעות ולטקסט באנגלית', 'success');
    } catch (e) { status(`${file.name}: ${e.message}`, 'error'); }
    finally { if (face) document.fonts.delete(face); }
  }

  function renderFontRow(sel, after, list = P.FONTS.filter(f => !f.digits)) {
    const fr = qs(sel);
    if (!fr) return;
    const d = design();
    fr.innerHTML = '';
    loadFontCatalog();
    for (const f of [...list, ...ownFonts()]) {
      const chip = el('button', {
        class: `chip${f.id === d.font ? ' active' : ''}`, type: 'button',
        onclick: () => { tune(x => { x.font = f.id; }); if (after) after(); },
      }, f.name, el('span', { class: 'sub' }, f.desc));
      chip.style.fontFamily = f.sample;
      fr.appendChild(chip);
    }
  }

  // הגופנים שאינם נטענים עם הדף — כדי שכל אפשרות תופיע בגופן שלה
  function loadFontCatalog() {
    if (document.getElementById('font-catalog')) return;
    const query = P.FONTS.filter(f => f.load).map(f => f.load).join('&');
    document.head.appendChild(el('link', {
      id: 'font-catalog', rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${query}&display=swap`,
    }));
  }

  // רשימת כל הגופנים, כל אחד בגופן שלו; none — הטקסט של "בלי בחירה"
  // digits — גם גופני הספרות (לשעון ולשעות), בקבוצה משלהם ועם דוגמה, כי אין בהם עברית
  function fontSelect(none, value, onPick, digits) {
    loadFontCatalog();
    const select = el('select', { onchange: (e) => onPick(e.target.value) }, el('option', { value: '' }, none));
    for (const f of P.FONTS) {
      if (f.id === 'classic') continue;   // צירוף של שני גופנים, לא גופן אחד
      if (f.digits) continue;
      const o = el('option', { value: f.id }, f.name);
      o.style.fontFamily = f.sample;
      select.appendChild(o);
    }
    const own = ownFonts();
    if (own.length) {
      const group = el('optgroup', { label: 'הגופנים שלכם' });
      for (const f of own) {
        const o = el('option', { value: f.id }, f.name);
        o.style.fontFamily = f.sample;
        group.appendChild(o);
      }
      select.appendChild(group);
    }
    if (digits) {
      const group = el('optgroup', { label: 'גופני ספרות לשעון' });
      for (const f of P.FONTS.filter(x => x.digits)) {
        const o = el('option', { value: f.id }, `${f.name} · 12:47`);
        o.style.fontFamily = f.sample;
        group.appendChild(o);
      }
      select.appendChild(group);
    }
    select.value = [...select.options].some(o => o.value === value) ? value : '';
    return select;
  }

  // גופן נפרד לכל חלק בצג (P.FONT_PARTS); "כמו הגופן הכללי" = ריק
  function renderFontParts(sel) {
    const box = qs(sel);
    if (!box) return;
    const fonts = design().fonts || {};
    box.innerHTML = '';
    for (const part of P.FONT_PARTS) {
      const id = `d-font-${part.id}`;
      const select = fontSelect(part.parent ? 'כמו טקסט והודעות' : 'כמו הגופן הכללי', fonts[part.id],
        (v) => tune(x => { x.fonts = { ...x.fonts, [part.id]: v }; }), P.digitFontsOk(part.id));
      select.id = id;
      const sample = el('span', { class: 'font-sample' }, part.sample);
      const chosen = P.byId(P.FONTS, fonts[part.id] || fonts[part.parent] || design().font);
      if (chosen) sample.style.fontFamily = chosen.sample;
      box.appendChild(el('div', { class: 'font-part' }, el('label', { for: id }, part.name), select, sample));
    }
  }

  // העלאת קובץ ושימוש בו מיד (לוגו / רקע) — מהאשף, בלי לעבור דרך לשונית המדיה
  async function uploadAndUse(file, onUrl, label) {
    if (!file) return;
    try {
      status(`מעלה את ${file.name}…`);
      const res = await Api.uploadMedia(file);
      await renderMedia().catch(() => {});
      onUrl(res.item.url);
      status(`${label} עודכן ✓`, 'success');
    } catch (e) { status(`${file.name}: ${e.message}`, 'error'); }
  }

  // ================= תבניות מהקהילה =================
  // מראה + פריסה שבית כנסת אחר פרסם. מוחל על העיצוב וה"מסכים"; הלוגו והתוכן נשארים.

  const isCustomLook = () => {
    const d = design();
    const sc = state.data.screens || {};
    return !d.preset || !!d.accent || !!d.backgroundImage || !!sc.enabled;
  };

  async function loadCommunity() {
    try {
      const res = await Api.listTemplates();
      state.community = res.items || [];
    } catch { state.community = []; }
    renderCommunity('#community-grid');
    renderCommunity('#wz-community');
    renderMyTemplates();
  }

  function communityCard(item, onPick) {
    const t = P.byId(P.THEMES, item.design?.theme) || P.THEMES[0];
    const fake = { name: item.name, desc: item.description || '', theme: t.id,
      style: item.design?.style || 'classic', layout: item.design?.layout || '3col' };
    const card = presetCard(fake, false, onPick);
    if (item.screens?.enabled) card.appendChild(el('span', { class: 'preset-badge' }, 'מסכים'));
    card.appendChild(el('div', { class: 'preset-meta' },
      `${item.author || 'בית כנסת'}${item.uses ? ` · ${item.uses} בשימוש` : ''}`));
    return card;
  }

  function renderCommunity(sel) {
    const grid = qs(sel);
    if (!grid) return;
    const items = state.community || [];
    grid.innerHTML = '';
    const wrap = qs('#wz-community-wrap');
    if (sel === '#wz-community' && wrap) wrap.hidden = !items.length;
    if (!items.length) {
      grid.appendChild(el('div', { class: 'sc-hint' }, 'עדיין לא פורסמו תבניות. היו הראשונים — "שיתוף המראה שלכם" למטה.'));
      return;
    }
    for (const item of items) grid.appendChild(communityCard(item, () => applyCommunity(item)));
  }

  function applyCommunity(item) {
    const keepLogo = design().logo;
    state.data.config.design = { ...normalizeDesign(item.design || {}), logo: keepLogo || { url: '' } };
    if (item.screens && Array.isArray(item.screens.screens) && item.screens.screens.length) {
      state.data.screens = JSON.parse(JSON.stringify(item.screens));
      scActive = 0; scSelected = null;
    }
    if (item.display && typeof item.display === 'object') state.data.config.display = { ...item.display };
    markDirty();
    renderAll();
    if (qs('#wizard-view').style.display !== 'none') wzFillLook();
    pushDesignPreview();
    pushScreensPreview();
    Api.useTemplate(item.id).catch(() => {});
    status(`הוחל המראה "${item.name}" — אפשר להמשיך להתאים`, 'success');
  }

  async function publishLook(nameSel, descSel, msgSel, btnSel) {
    const msg = qs(msgSel), btn = qs(btnSel);
    const name = qs(nameSel).value.trim();
    const description = descSel && qs(descSel) ? qs(descSel).value.trim() : '';
    msg.textContent = '';
    if (name.length < 2) { msg.textContent = 'תנו לתבנית שם'; return; }
    if (state.dirty) { msg.textContent = 'יש שינויים שלא נשמרו — לחצו "שמירה ופרסום" קודם, כדי שהתבנית תכלול אותם'; return; }
    btn.disabled = true;
    try {
      await Api.publishTemplate({ name, description });
      qs(nameSel).value = '';
      msg.textContent = 'התבנית פורסמה ✓ תודה! בתי כנסת אחרים יראו אותה ברשימה.';
      await loadCommunity();
    } catch (e) { msg.textContent = e.message; }
    finally { btn.disabled = false; }
  }

  function renderMyTemplates() {
    const box = qs('#my-templates');
    if (!box || !state.me) return;
    const mine = (state.community || []).filter(t => t.author === state.me.shul.name);
    box.innerHTML = '';
    if (!mine.length) return;
    box.appendChild(el('div', { class: 'desc' }, 'התבניות שפרסמתם:'));
    for (const t of mine) {
      box.appendChild(el('li', {}, el('span', {}, `${t.name}${t.uses ? ` · ${t.uses} בשימוש` : ''}`),
        el('button', { class: 'btn btn-ghost btn-sm btn-danger', type: 'button', onclick: async () => {
          if (!confirm(`להסיר את התבנית "${t.name}" מהקהילה?`)) return;
          try { await Api.deleteTemplate(t.id); await loadCommunity(); } catch (e) { status(e.message, 'error'); }
        } }, 'הסרה')));
    }
  }

  // ================= מדריך צף =================
  const TOUR_STEPS = [
    { tab: 'home', sel: '#home-checklist', title: 'לוח הבית', text: 'כאן רואים מה כבר הוגדר ומה עוד חסר. כל שורה מובילה למקום הנכון בלחיצה.' },
    { tab: 'design', sel: '#preset-grid', title: 'מראה מוכן', text: 'לחיצה על כרטיס מחליפה צבעים, סגנון, פריסה וגופן בבת אחת. התצוגה המקדימה בצד מתעדכנת מיד.' },
    { tab: 'design', sel: '#community-panel', title: 'תבניות מהקהילה', text: 'מראות שבתי כנסת אחרים בנו ופרסמו. לחיצה מעתיקה את המראה והפריסה; הלוגו והתוכן שלכם נשארים.' },
    { tab: 'design', sel: '#d-theme-row', title: 'כוונון עדין', text: 'ערכת צבע, סגנון וצבע הדגשה. כך הצג שלכם נראה משלכם ולא כמו כולם.' },
    { tab: 'text', sel: '.tt-switch', title: 'טקסט וגלילה', text: 'גודל הטקסט, הגופנים ומהירות הגלילה: ברירת מחדל לכל הלוח, ושינוי לקובייה אחת.' },
    { tab: 'design', sel: '#d-bg-grid', title: 'רקע ולוגו', text: 'העלו תמונה של בית הכנסת או נוף כרקע, עם התאמה, החשכה וטשטוש לקריאות. הלוגו מופיע ליד שם בית הכנסת בכותרת.' },
    { tab: 'design', sel: '#features-panel', title: 'מה מוצג על הלוח', text: 'התכונות החכמות: שורת "היום" עם חגים ומולד, הדגשת התפילה הבאה, תחנון והלל, לימוד יומי, מזג אוויר ומצב שינה בלילה.' },
    { tab: 'design', sel: '#publish-panel', title: 'שיתוף המראה', text: 'יצרתם מראה יפה? פרסמו אותו כתבנית, ובתי כנסת אחרים יוכלו לבחור בו.' },
    { tab: 'screens', sel: '#sc-templates', title: 'פריסת המסך', text: 'תבניות לסידור הקוביות: עם חלון מודעות, עם לוגו, מסך אנכי. לחיצה מסדרת, ואחר כך אפשר לגרור.' },
    { tab: 'screens', sel: '#sc-canvas-wrap', title: 'עורך הקוביות', text: 'גוררים קובייה להזזה, מושכים את הריבוע הכחול לשינוי גודל. "+ מסך" יוצר מסך נוסף שיתחלף אוטומטית.' },
    { tab: 'dedications', sel: '#ded-list', title: 'הקדשות וברכות', text: 'לעילוי נשמת, לרפואה, מזל טוב — מוצגות בסבב על הצג. אפשר לתזמן לפי תאריכים.' },
    { tab: 'media', sel: '#media-file', title: 'קבצים ומודעות', text: 'תמונות ו-PDF להצגה בסבב בחלון המודעות, או לשימוש כרקע וכלוגו.' },
    { tab: 'announcements', sel: '#ann-table', title: 'הודעות לציבור', text: 'הודעה רצה בתחתית הצג, עם תאריכי התחלה וסיום כדי לתזמן מראש.' },
    { tab: 'installer', sel: '#link-installer', title: 'התקנה על המסך', text: 'קובץ שפותח את הצג במסך מלא בכל הדלקה של המחשב. או פשוט הכתובת בכל דפדפן.' },
    { tab: 'home', sel: '#save-all-btn', title: 'שמירה ופרסום', text: 'שום שינוי לא מגיע לצג עד שלוחצים כאן. אחרי השמירה הצג מתעדכן לבד תוך 3 דקות.' },
  ];
  let tourIdx = -1;
  const TOUR_KEY = () => `sb_tour_v1_${state.me?.shul?.slug || ''}`;

  function tourClearHighlight() {
    qsa('.tour-highlight').forEach(e => e.classList.remove('tour-highlight'));
  }

  function tourShow(i) {
    const step = TOUR_STEPS[i];
    if (!step) { tourEnd(); return; }
    tourIdx = i;
    switchTab(step.tab);
    tourClearHighlight();
    const target = qs(step.sel);
    if (target) {
      target.classList.add('tour-highlight');
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    qs('#tour-count').textContent = `${i + 1} / ${TOUR_STEPS.length}`;
    qs('#tour-title').textContent = step.title;
    qs('#tour-text').textContent = step.text;
    qs('#tour-prev').disabled = i === 0;
    qs('#tour-next').textContent = i === TOUR_STEPS.length - 1 ? 'סיום ✓' : 'הבא ←';
    qs('#tour-card').hidden = false;
  }

  function tourStart() { tourShow(0); }

  function tourEnd() {
    tourIdx = -1;
    tourClearHighlight();
    qs('#tour-card').hidden = true;
    try { localStorage.setItem(TOUR_KEY(), '1'); } catch {}
  }

  function setupTour() {
    if (!qs('#tour-btn')) return;
    qs('#tour-btn').addEventListener('click', tourStart);
    qs('#tour-close').addEventListener('click', tourEnd);
    qs('#tour-prev').addEventListener('click', () => tourShow(tourIdx - 1));
    qs('#tour-next').addEventListener('click', () => tourShow(tourIdx + 1));
  }

  // מוצג לבד פעם אחת — בכניסה הראשונה לניהול המלא
  function maybeAutoTour() {
    let seen = true;
    try { seen = localStorage.getItem(TOUR_KEY()) === '1'; } catch {}
    if (!seen) setTimeout(tourStart, 600);
  }

  function bindDesign() {
    if (!qs('#preset-grid')) return;
    qs('#d-style').addEventListener('change', (e) => tune(x => { x.style = e.target.value; }));
    qs('#d-layout').addEventListener('change', (e) => tune(x => { x.layout = e.target.value; }));
    qs('#d-accent').addEventListener('input', (e) => {
      design().accent = e.target.value;
      qs('#d-accent-reset').disabled = false;
      markDirty(); pushDesignPreview();
    });
    qs('#d-accent-reset').addEventListener('click', () => {
      design().accent = '';
      markDirty(); renderDesign(); pushDesignPreview();
    });
    qs('#d-scale').addEventListener('input', (e) => {
      design().scale = parseInt(e.target.value, 10) / 100;
      qs('#d-scale-val').textContent = e.target.value + '%';
      markDirty(); pushDesignPreview();
    });
    qs('#d-density').addEventListener('change', (e) => {
      design().density = e.target.value;
      markDirty(); pushDesignPreview();
    });
    qs('#d-bg-image').addEventListener('change', (e) => {
      design().backgroundImage = e.target.value.trim();
      markDirty(); renderBgGrid(); pushDesignPreview();
    });
    qs('#d-bg-overlay').addEventListener('input', (e) => {
      const pct = parseInt(e.target.value, 10) || 0;
      design().backgroundOverlay = pct / 100;
      qs('#d-bg-overlay-val').textContent = pct + '%';
      markDirty(); pushDesignPreview();
    });
    qs('#d-bg-file').addEventListener('change', (e) => {
      uploadAndUse(e.target.files[0], (url) => {
        design().backgroundImage = url;
        markDirty(); renderBgGrid(); renderDesign(); pushDesignPreview();
      }, 'הרקע');
      e.target.value = '';
    });
    qs('#d-bg-fit').addEventListener('change', (e) => {
      design().backgroundFit = e.target.value;
      markDirty(); pushDesignPreview();
    });
    qs('#d-bg-blur').addEventListener('input', (e) => {
      design().backgroundBlur = parseInt(e.target.value, 10) || 0;
      qs('#d-bg-blur-val').textContent = e.target.value;
      markDirty(); pushDesignPreview();
    });
    const up = qs('#d-show-upcoming');
    if (up) up.addEventListener('change', () => {
      state.data.config.display = { ...(state.data.config.display || {}), showUpcoming: up.checked };
      markDirty(); pushDesignPreview();
    });
    const hl = qs('#d-header-logo');
    if (hl) hl.addEventListener('change', () => {
      state.data.config.display = { ...(state.data.config.display || {}), headerLogo: hl.checked };
      markDirty(); pushDesignPreview();
    });
    // כשהצג בתצוגה המקדימה נטען — דוחפים את המצב שטרם נשמר
    const pv = qs('#design-preview');
    if (pv) pv.addEventListener('load', () => { pushDesignPreview(); pushScreensPreview(); });
  }

  // דוחף את העיצוב לתצוגות המקדימות (בניהול ובאשף) בלי לשמור
  let _starterFeed = 0;
  function pushDesignPreview() {
    // הלוחות המוכנים מציגים את הלוגו, השפה והשעון שבחרתם — מעדכנים אותם, בהשהיה קלה
    clearTimeout(_starterFeed);
    _starterFeed = setTimeout(() => {
      for (const card of qsa('.starter-card')) {
        const st = P.byId(P.STARTER_BOARDS, card.dataset.id), f = card.querySelector('iframe');
        if (st && f?.src) feedStarter(f, st);
      }
    }, 400);
    for (const sel of ['#design-preview', '#wz-preview']) {
      const f = qs(sel);
      if (!f || !f.contentWindow || !f.dataset.loadedFor) continue;
      f.contentWindow.postMessage({
        type: 'PREVIEW_DESIGN', design: { ...design() }, display: { ...(state.data.config.display || {}) },
        location: { ...(state.data.config.location || {}) },
      }, location.origin);
    }
  }

  // ================= לוח הבית =================
  const LS_INSTALLED = () => `sb_installed_${state.me?.shul?.slug || ''}`;

  function renderHome() {
    const list = qs('#home-checklist');
    if (!list || !state.data.config) return;
    const c = state.data.config;
    const rooms = state.data.rooms.rooms || [];
    const hasTimes = rooms.some(r =>
      ['shacharit', 'mincha', 'arvit'].some(k => (r.weekday?.[k] || []).length) ||
      ['kabbalat', 'arvitLeil', 'shacharit', 'mincha'].some(k => (r.shabbat?.[k] || []).length) ||
      (r.custom || []).some(c => (c.entries || []).length));
    let installed = false;
    try { installed = !!localStorage.getItem(LS_INSTALLED()); } catch {}

    const items = [
      { ok: !!String(c.location?.address || '').trim(), text: 'מיקום בית הכנסת', tab: 'general' },
      { ok: hasTimes, text: 'זמני תפילות', tab: 'rooms' },
      { ok: !!(c.design?.preset) || c.setup?.done === true, text: 'מראה הצג', tab: 'design' },
      { ok: installed || (state.screens?.total || 0) > 0, text: 'הפעלה על המסך בבית הכנסת', tab: 'installer' },
      { ok: (state.data.memorial.entries || []).length > 0, text: 'לוח הנצחות (רשות)', tab: 'memorial' },
      { ok: (state.data.announcements.entries || []).length > 0, text: 'הודעה ראשונה לציבור (רשות)', tab: 'announcements' },
    ];
    list.innerHTML = '';
    items.forEach((it, i) => {
      list.appendChild(el('li', { class: it.ok ? 'done' : '' },
        el('span', { class: 'ck' }, it.ok ? '✓' : String(i + 1)),
        el('span', { class: 'txt' }, it.text),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => switchTab(it.tab) }, it.ok ? 'עריכה' : 'הגדרה'),
      ));
    });
  }

  // ================= מסכים בלייב =================
  // כל צג שולח דופק כל 3 דקות; השרת מחזיר מי דיווח ב-7 הדקות האחרונות.
  // הרשימה מתרעננת כל חצי דקה כל עוד לוח הבית פתוח.
  let _screensTimer = null;

  function fmtAgo(ms) {
    const d = Math.max(0, Date.now() - ms);
    const sec = Math.round(d / 1000);
    if (sec < 45) return 'לפני רגע';
    const min = Math.round(sec / 60);
    if (min < 60) return `לפני ${min} דק׳`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `לפני ${hr} שע׳`;
    const days = Math.floor(hr / 24);
    return days === 1 ? 'אתמול' : `לפני ${days} ימים`;
  }

  // "Chrome · Windows" מתוך ה-user agent — מספיק כדי לזהות איזה מכשיר זה
  function describeDevice(ua) {
    ua = String(ua || '');
    const os = /Tizen|SMART-TV|WebOS|web0s|BRAVIA|VIDAA/i.test(ua) ? 'טלוויזיה חכמה'
      : /Windows/i.test(ua) ? 'Windows' : /Android/i.test(ua) ? 'Android'
      : /iPhone|iPad/i.test(ua) ? 'iOS' : /CrOS/i.test(ua) ? 'ChromeOS'
      : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '';
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return [br, os].filter(Boolean).join(' · ');
  }

  function screenName(s, i) {
    if (s.label) return s.label;
    const tail = String(s.id).replace(/^[a-z]:/, '').slice(-4).toUpperCase();
    return `מסך ${tail || i + 1}`;
  }

  async function renderLiveScreens(silent) {
    const list = qs('#live-list');
    if (!list || !state.me) return;
    let r;
    try { r = await Api.screens(); }
    catch (e) {
      if (e.status === 401) return;
      if (!silent) status(e.message, 'error');
      return;
    }
    const hadScreens = (state.screens?.total || 0) > 0;
    state.screens = r;

    const live = r.live || 0;
    qs('#live-count').textContent = String(live);
    qs('#live-dot').classList.toggle('on', live > 0);
    qs('#live-lbl').textContent = live === 1 ? 'מסך מקרין כרגע' : 'מסכים מקרינים כרגע';

    list.innerHTML = '';
    const screens = r.screens || [];
    if (!screens.length) {
      list.appendChild(el('li', { class: 'live-empty' },
        'עדיין לא זוהה מסך. פתחו את כתובת הצג על המסך בבית הכנסת — הוא יופיע כאן תוך רגע.'));
    }
    screens.forEach((s, i) => {
      const device = [describeDevice(s.userAgent), s.width && s.height ? `${s.width}×${s.height}` : ''].filter(Boolean).join(' · ');
      const when = s.live ? `דיווח ${fmtAgo(s.lastSeen)}` : `נראה לאחרונה ${fmtAgo(s.lastSeen)}`;
      let pill = null;
      if (s.live) {
        const fresh = !r.version || s.dataVersion >= r.version;
        pill = el('span', { class: `live-pill ${fresh ? 'ok' : 'warn'}`, title: fresh ? 'מציג את מה שנשמר לאחרונה' : 'עדיין לא קיבל את השמירה האחרונה — מתעדכן תוך 3 דקות' },
          fresh ? 'מעודכן' : 'מתעדכן…');
      } else {
        pill = el('span', { class: 'live-pill' }, 'כבוי');
      }
      list.appendChild(el('li', { class: s.live ? 'on' : 'off' },
        el('span', { class: `live-dot ${s.live ? 'on' : ''}` }),
        el('span', { class: 'nm' },
          el('b', {}, screenName(s, i)),
          el('span', {}, [device, when].filter(Boolean).join(' · '))),
        pill,
      ));
    });

    // הצ'ק-ליסט: מסך שנראה פעם אחת = "הופעל על המסך"
    if (hadScreens !== screens.length > 0) renderHome();
  }

  function startScreensPolling() {
    stopScreensPolling();
    renderLiveScreens(true);
    _screensTimer = setInterval(() => {
      if (document.hidden) return;
      const home = qs('.tab-content[data-tab="home"]');
      if (home && home.classList.contains('active')) renderLiveScreens(true);
    }, 30 * 1000);
  }
  function stopScreensPolling() {
    clearInterval(_screensTimer);
    _screensTimer = null;
  }

  // ================= אשף ההקמה =================
  // ארבעה שלבים קצרים. כל "המשך" שומר לשרת, כך שאפשר לעצור באמצע ולחזור.

  let wzStep = 1;

  function showWizard(step) {
    qs('#app-view').style.display = 'none';
    qs('#wizard-view').style.display = '';
    wzStep = Math.min(4, Math.max(1, Number(step ?? savedWizardStep()) || 1));
    qs('#tour-btn').hidden = true;
    wzRender();
  }

  // האשף היה פעם בחמישה שלבים (מראה ופריסה בנפרד). מי שעצר באמצע אז נשמר עם המספר הישן:
  // הפריסה (4) היא עכשיו חלק משלב העיצוב, וההפעלה (5) היא שלב 4.
  function savedWizardStep() {
    const s = state.data.config.setup || {};
    const n = Number(s.step) || 1;
    return s.steps === 4 ? n : n >= 5 ? 4 : n === 4 ? 3 : n;
  }

  function wzRender() {
    qsa('#wz-steps .st').forEach(s => {
      const n = Number(s.dataset.step);
      s.classList.toggle('active', n === wzStep);
      s.classList.toggle('done', n < wzStep);
    });
    qsa('.wz-step').forEach(s => s.classList.toggle('active', Number(s.dataset.step) === wzStep));
    const look = qs('#wz-look-wrap');
    if (look) look.hidden = wzStep !== 3;
    qs('#wz-back').style.visibility = wzStep === 1 ? 'hidden' : '';
    qs('#wz-next').textContent = wzStep === 4 ? 'סיום — לניהול המלא' : 'שמירה והמשך ←';
    qs('#wz-msg').textContent = '';
    if (wzStep === 1) wzFill1();
    if (wzStep === 2) wzFill2();
    if (wzStep === 3) wzFillLook();
    if (wzStep === 4) wzFillDone();
    window.scrollTo({ top: 0 });
  }

  function wzFill1() {
    const c = state.data.config;
    qs('#wz-name').value = c.synagogueName || state.me?.shul?.name || '';
    qs('#wz-address').value = c.location.address || '';
    qs('#wz-candle').value = c.location.candleLightingMinutes ?? 18;
    qs('#wz-latlon').textContent = `${Number(c.location.latitude).toFixed(4)}, ${Number(c.location.longitude).toFixed(4)}`;
    renderCityChips('#wz-cities', (city) => { applyCity(city); wzFill1(); });
    renderLangSwitches();
  }

  // זמנים פשוטים: שדה טקסט אחד לכל תפילה, מופרד בפסיקים
  const fixedTimes = (arr) => (arr || [])
    .map(e => typeof e === 'string' ? e : (e && e.type !== 'relative' ? e.time : null))
    .filter(Boolean).join(', ');
  // באשף: מנחה ערב שבת וערבית מוצ״ש הן מספרים (דקות מהדלקת נרות / מצאת השבת).
  // רשומה "פשוטה" = יחסית לאותו בסיס, בלי עיגול ובלי תצוגת טקסט; רק אותן האשף עורך.
  const simpleOffset = (base) => (e) => e && typeof e === 'object' && e.type === 'relative'
    && e.base === base && !(Number(e.round) > 0) && e.show !== 'text';
  const offsetsOf = (arr, base) => (arr || []).filter(simpleOffset(base)).map(e => Number(e.offset) || 0).join(', ');
  const replaceOffsets = (arr, base, nums) => [
    ...nums.map(n => ({ type: 'relative', base, offset: n, round: 0, show: 'time', days: [] })),
    ...(arr || []).filter(e => !simpleOffset(base)(e)),
  ];

  function parseTimes(str) {
    const out = [];
    for (const tok of String(str || '').split(/[,\s;]+/)) {
      const m = tok.match(/^(\d{1,2}):(\d{2})$/);
      if (!m) { if (tok) throw new Error(`"${tok}" אינה שעה תקינה (HH:MM)`); continue; }
      out.push(`${m[1].padStart(2, '0')}:${m[2]}`);
    }
    return out;
  }
  const parseNums = (str) => String(str || '').split(/[,\s;]+/).filter(Boolean).map(Number).filter(n => !isNaN(n));
  // שומר רשומות יחסיות שהוגדרו בניהול המלא; מחליף רק את השעות הקבועות
  const replaceFixed = (arr, fixed) => [...fixed, ...(arr || []).filter(e => e && typeof e === 'object' && e.type === 'relative')];

  function wzRoom() {
    const rooms = state.data.rooms.rooms;
    if (!rooms.length) rooms.push(normalizeRoom({ id: 'main', name: 'היכל מרכזי' }));
    return rooms[0];
  }

  function wzFill2() {
    const r = wzRoom();
    qs('#wz-wk-shacharit').value = fixedTimes(r.weekday.shacharit);
    qs('#wz-wk-mincha').value = fixedTimes(r.weekday.mincha);
    qs('#wz-wk-arvit').value = fixedTimes(r.weekday.arvit);
    qs('#wz-sh-kabbalat').value = fixedTimes(r.shabbat.kabbalat);
    qs('#wz-sh-arvit-leil').value = fixedTimes(r.shabbat.arvitLeil);
    qs('#wz-sh-mincha-erev').value = offsetsOf(r.shabbat.minchaErevOffsets, 'candle');
    qs('#wz-sh-shacharit').value = fixedTimes(r.shabbat.shacharit);
    qs('#wz-sh-mincha').value = fixedTimes(r.shabbat.mincha);
    qs('#wz-sh-arvit').value = offsetsOf(r.shabbat.arvitMotzashOffsets, 'havdalah');
  }

  // התצוגה המקדימה של האשף — נטענת פעם אחת, משותפת לשלבים 3 ו-4
  function ensureWzPreview() {
    const pv = qs('#wz-preview');
    if (pv && state.me && pv.dataset.loadedFor !== state.me.shul.slug) {
      pv.dataset.loadedFor = state.me.shul.slug;
      pv.addEventListener('load', () => { pushDesignPreview(); pushScreensPreview(); });
      pv.src = state.me.urls.display;
    }
    scalePreview();
  }

  function wzFillLook() {
    const d = design();
    renderStarters('#wz-starters', () => wzFillLook());
    renderPresetGrid('#wz-presets', (p) => { applyPreset(p); wzFillLook(); });
    renderCommunity('#wz-community');
    renderThemeRow('#wz-themes', wzFillLook);
    renderFontRow('#wz-fonts', wzFillLook, P.FONTS.filter(f => (!f.more && !f.digits) || f.id === design().font));

    const themeAccent = (P.byId(P.THEMES, d.theme) || P.THEMES[0]).swatch.accent;
    qs('#wz-accent').value = d.accent || themeAccent;
    qs('#wz-accent-reset').disabled = !d.accent;
    const pct = Math.round((d.scale || 1) * 100);
    qs('#wz-scale').value = pct;
    qs('#wz-scale-val').textContent = pct + '%';

    // לוגו
    const lp = qs('#wz-logo-preview');
    const url = d.logo?.url || '';
    lp.innerHTML = '';
    if (url) lp.appendChild(el('img', { src: url, alt: 'לוגו' }));
    else lp.textContent = 'אין לוגו';
    qs('#wz-logo-remove').hidden = !url;

    // רקע
    renderBgGrid('#wz-bg-grid', wzFillLook);
    const ov = Math.round((d.backgroundOverlay ?? 0.45) * 100);
    qs('#wz-overlay').value = ov;
    qs('#wz-overlay-val').textContent = ov + '%';
    qs('#wz-fit').value = d.backgroundFit || 'cover';
    qs('#wz-blur').value = d.backgroundBlur || 0;
    qs('#wz-blur-val').textContent = String(d.backgroundBlur || 0);

    wzFillLayout();
    ensureWzPreview();
  }

  // שלב העיצוב, סידור המסך — תבניות מסך, עם "קלאסי" שמכבה את מצב המסכים
  function wzFillLayout() {
    const sc = scData();
    qs('#wz-aspect').value = sc.aspect || '16:9';
    qs('#wz-show-upcoming').checked = state.data.config.display?.showUpcoming !== false;
    qs('#wz-header-logo').checked = !!state.data.config.display?.headerLogo;

    const grid = qs('#wz-templates');
    grid.innerHTML = '';
    const active = sc.enabled ? matchBuiltinTemplate() : 'classic';
    const classic = el('button', {
      class: `tpl-card${active === 'classic' ? ' active' : ''}`, type: 'button',
      onclick: () => { sc.enabled = false; markDirty(); wzFillLayout(); pushScreensPreview(); },
    }, el('div', { class: 'tpl-thumb classic' }, 'זמנים · תפילות · הנצחות'),
       el('div', { class: 'tpl-name' }, 'קלאסי'), el('div', { class: 'tpl-desc' }, 'שלושת הלוחות לפי הפריסה שבחרתם במראה'));
    grid.appendChild(classic);
    for (const t of P.SCREEN_TEMPLATES) {
      grid.appendChild(templateCard(t, active === t.id, () => {
        applyTemplateSilent(t);
        wzFillLayout();
      }));
    }
    ensureWzPreview();
  }

  // איזו תבנית מובנית תואמת את המסך הראשון (לסימון הכרטיס הפעיל)
  function matchBuiltinTemplate() {
    const blocks = scData().screens[0]?.blocks || [];
    const sig = (bs) => bs.map(b => `${b.type}:${b.x},${b.y},${b.w},${b.h}`).sort().join('|');
    const cur = sig(blocks);
    const t = P.SCREEN_TEMPLATES.find(t => sig(t.blocks) === cur);
    return t ? t.id : '';
  }

  function wzFillDone() {
    const pub = qs('#wz-publish');
    if (pub) pub.hidden = !isCustomLook();
  }

  async function wzSave(section, data) {
    await saveOne(section, data);
  }

  async function wzNext() {
    const msg = qs('#wz-msg');
    const btn = qs('#wz-next');
    msg.textContent = '';
    const c = state.data.config;
    try {
      btn.disabled = true;
      c.setup = { ...(c.setup || {}), steps: 4 };   // מספר השלב לפי האשף בארבעה שלבים (savedWizardStep)
      if (wzStep === 1) {
        const name = qs('#wz-name').value.trim();
        if (name.length < 2) throw new Error('הזינו את שם בית הכנסת');
        c.synagogueName = name;
        c.location.address = qs('#wz-address').value.trim();
        c.location.candleLightingMinutes = parseInt(qs('#wz-candle').value, 10) || 18;
        c.setup.step = 2;
        await wzSave('config', c);
      } else if (wzStep === 2) {
        const r = wzRoom();
        r.weekday.shacharit = replaceFixed(r.weekday.shacharit, parseTimes(qs('#wz-wk-shacharit').value));
        r.weekday.mincha    = replaceFixed(r.weekday.mincha,    parseTimes(qs('#wz-wk-mincha').value));
        r.weekday.arvit     = replaceFixed(r.weekday.arvit,     parseTimes(qs('#wz-wk-arvit').value));
        r.shabbat.kabbalat  = replaceFixed(r.shabbat.kabbalat,  parseTimes(qs('#wz-sh-kabbalat').value));
        r.shabbat.arvitLeil = replaceFixed(r.shabbat.arvitLeil, parseTimes(qs('#wz-sh-arvit-leil').value));
        r.shabbat.shacharit = replaceFixed(r.shabbat.shacharit, parseTimes(qs('#wz-sh-shacharit').value));
        r.shabbat.mincha    = replaceFixed(r.shabbat.mincha,    parseTimes(qs('#wz-sh-mincha').value));
        r.shabbat.minchaErevOffsets   = replaceOffsets(r.shabbat.minchaErevOffsets,   'candle',   parseNums(qs('#wz-sh-mincha-erev').value));
        r.shabbat.arvitMotzashOffsets = replaceOffsets(r.shabbat.arvitMotzashOffsets, 'havdalah', parseNums(qs('#wz-sh-arvit').value));
        c.setup.step = 3;
        await wzSave('rooms', state.data.rooms);
        await wzSave('config', c);
      } else if (wzStep === 3) {
        c.setup.step = 4;
        await wzSave('screens', state.data.screens);
        await wzSave('config', c);
      } else {
        await wizardFinish();
        return;
      }
      // האשף שומר כל מה שהוא נוגע בו — אחרי שמירה מוצלחת אין שינויים תלויים
      markClean();
      wzStep += 1;
      wzRender();
      renderAll();
    } catch (e) {
      if (e.status === 401) { location.reload(); return; }
      msg.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  }

  async function wizardFinish() {
    const c = state.data.config;
    c.setup = { done: true, step: 4, steps: 4 };
    try {
      // האשף שומר כל שלב בנפרד; כאן נשמר גם מה שאולי השתנה בלי "המשך" (למשל תבנית מהקהילה)
      await wzSave('screens', state.data.screens);
      await wzSave('config', c);
    } catch (e) { status(`שגיאה בשמירה: ${e.message}`, 'error'); return; }
    markClean();
    renderAll();
    showApp();
    status('ההקמה הושלמה — הצג באוויר ✓', 'success');
    maybeAutoTour();
  }

  function setupWizard() {
    if (!qs('#wizard-view')) return;
    qs('#wz-next').addEventListener('click', wzNext);
    qs('#wz-back').addEventListener('click', () => { if (wzStep > 1) { wzStep -= 1; wzRender(); } });
    qs('#wz-skip').addEventListener('click', wizardFinish);
    qs('#wz-geocode').addEventListener('click', () =>
      geocodeAddress('#wz-address', '#wz-geocode-status').then(ok => { if (ok) wzFill1(); }));
    qs('#wz-copy').addEventListener('click', () => copyText(qs('#wz-display-url').textContent));
    qs('#home-copy').addEventListener('click', () => copyText(qs('#home-url').textContent));
    qs('#link-display-copy').addEventListener('click', () => copyText(qs('#link-display-text').textContent));
    qs('#home-wizard').addEventListener('click', () => showWizard(1));
    qs('#live-refresh').addEventListener('click', () => renderLiveScreens(false));

    // שלב 3: התאמה אישית
    qs('#wz-accent').addEventListener('input', (e) => {
      design().accent = e.target.value; qs('#wz-accent-reset').disabled = false; markDirty(); pushDesignPreview();
    });
    qs('#wz-accent-reset').addEventListener('click', () => { design().accent = ''; markDirty(); wzFillLook(); pushDesignPreview(); });
    qs('#wz-scale').addEventListener('input', (e) => {
      design().scale = parseInt(e.target.value, 10) / 100; qs('#wz-scale-val').textContent = e.target.value + '%';
      markDirty(); pushDesignPreview();
    });
    qs('#wz-overlay').addEventListener('input', (e) => {
      design().backgroundOverlay = (parseInt(e.target.value, 10) || 0) / 100; qs('#wz-overlay-val').textContent = e.target.value + '%';
      markDirty(); pushDesignPreview();
    });
    qs('#wz-fit').addEventListener('change', (e) => {
      design().backgroundFit = e.target.value;
      markDirty(); pushDesignPreview();
    });
    qs('#wz-blur').addEventListener('input', (e) => {
      design().backgroundBlur = parseInt(e.target.value, 10) || 0;
      qs('#wz-blur-val').textContent = e.target.value;
      markDirty(); pushDesignPreview();
    });
    qs('#wz-logo-file').addEventListener('change', (e) => {
      // העלאת לוגו מהאשף = רוצים לראות אותו, גם בכותרת
      uploadAndUse(e.target.files[0], (url) => {
        design().logo = { url };
        state.data.config.display = { ...(state.data.config.display || {}), headerLogo: true };
        markDirty(); wzFillLook(); renderLogoPicker(); renderDesign(); pushDesignPreview();
      }, 'הלוגו');
      e.target.value = '';
    });
    qs('#wz-logo-remove').addEventListener('click', () => { design().logo = { url: '' }; markDirty(); wzFillLook(); renderLogoPicker(); pushDesignPreview(); });
    qs('#wz-bg-file').addEventListener('change', (e) => {
      uploadAndUse(e.target.files[0], (url) => { design().backgroundImage = url; markDirty(); wzFillLook(); renderDesign(); pushDesignPreview(); }, 'הרקע');
      e.target.value = '';
    });

    // שלב 4: פריסה
    qs('#wz-aspect').addEventListener('change', (e) => { scData().aspect = e.target.value; markDirty(); scalePreview(); pushScreensPreview(); });
    qs('#wz-show-upcoming').addEventListener('change', (e) => {
      state.data.config.display = { ...(state.data.config.display || {}), showUpcoming: e.target.checked };
      markDirty(); pushDesignPreview();
    });
    qs('#wz-header-logo').addEventListener('change', (e) => {
      state.data.config.display = { ...(state.data.config.display || {}), headerLogo: e.target.checked };
      markDirty(); pushDesignPreview();
    });

    // שלב 5: פרסום לקהילה
    qs('#wz-pub-btn').addEventListener('click', () => publishLook('#wz-pub-name', null, '#wz-pub-msg', '#wz-pub-btn'));
    qs('#pub-btn').addEventListener('click', () => publishLook('#pub-name', '#pub-desc', '#pub-msg', '#pub-btn'));
    // הורדת המתקין נחשבת כ"הופעל על המסך" בצ'ק-ליסט
    for (const sel of ['#link-installer', '#link-bat', '#wz-link-installer', '#wz-link-bat']) {
      const a = qs(sel);
      if (a) a.addEventListener('click', () => { try { localStorage.setItem(LS_INSTALLED(), '1'); } catch {} });
    }

    const offBtn = qs('#off-export');
    if (offBtn) offBtn.addEventListener('click', exportOffline);

    const pwBtn = qs('#pw-save');
    if (pwBtn) pwBtn.addEventListener('click', changePassword);

    const recBtn = qs('#rec-save');
    if (recBtn) recBtn.addEventListener('click', saveRecovery);
  }

  // ---------- כניסה ושיוך עם Google ----------
  // התכונה כבויה בשרת בלי הסודות של Google, ואז הכפתורים פשוט לא מוצגים.
  const GOOGLE_MSG = {
    in: ['נכנסתם עם Google.', 'ok'],
    linked: ['החשבון שויך. מעכשיו אפשר להיכנס איתו בלחיצה.', 'ok'],
    nolink: ['החשבון הזה עדיין לא משויך לבית כנסת. היכנסו עם הסיסמה ושייכו אותו בלשונית "חשבון".', 'bad'],
    unverified: ['המייל בחשבון Google לא מאומת, ולכן אי אפשר להשתמש בו לזיהוי.', 'bad'],
    cancelled: ['הכניסה עם Google בוטלה.', ''],
    expired: ['הבקשה פגה. נסו שוב.', 'bad'],
    failed: ['הכניסה עם Google נכשלה. נסו שוב או היכנסו עם הסיסמה.', 'bad'],
    off: ['כניסה עם Google לא מופעלת בשרת הזה.', 'bad'],
  };

  async function initGoogle() {
    const params = new URLSearchParams(location.search);

    // הודעה מהחזרה של Google, ואז ניקוי הכתובת כדי שרענון לא יחזור עליה
    const code = params.get('google');
    if (code && GOOGLE_MSG[code]) {
      const [text, kind] = GOOGLE_MSG[code];
      const box = qs('#login-msg');
      box.textContent = text;
      box.className = `hint ${kind}`;
    }
    if (code || params.get('pick')) {
      const clean = new URL(location.href);
      clean.searchParams.delete('google');
      history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
    }

    const pick = params.get('pick');
    if (pick) { await showPick(pick); return; }

    try {
      const cfg = await Api.config();
      if (!cfg.google) return;
      qs('#google-login').hidden = false;
      qs('#google-login-wrap').hidden = false;
      qs('#google-panel').hidden = false;
    } catch { /* בלי התשובה פשוט לא מציגים את הכפתורים */ }
  }

  // בחירת בית כנסת, כשאותו חשבון משויך ליותר מאחד
  async function showPick(token) {
    const view = qs('#pick-view');
    const list = qs('#pick-list');
    const msg = qs('#pick-msg');
    try {
      const res = await Api.googlePickList(token);
      qs('#login-view').style.display = 'none';
      view.style.display = '';
      list.innerHTML = '';
      for (const shul of res.shuls) {
        const btn = el('button', { class: 'btn btn-primary', type: 'button' }, shul.name);
        btn.addEventListener('click', async () => {
          msg.textContent = 'נכנס…';
          msg.className = 'hint';
          try {
            await Api.googlePick({ token, shulId: shul.id });
            location.href = '/admin.html';
          } catch (e) {
            msg.textContent = e.message || 'הכניסה נכשלה';
            msg.className = 'hint bad';
          }
        });
        list.appendChild(btn);
      }
    } catch (e) {
      msg.textContent = e.message || 'הבחירה פגה';
      msg.className = 'hint bad';
      qs('#login-view').style.display = '';
      view.style.display = 'none';
      qs('#login-msg').textContent = e.message || 'הבחירה פגה. היכנסו שוב.';
      qs('#login-msg').className = 'hint bad';
    }
  }

  async function renderGoogleLinks() {
    const box = qs('#google-links');
    if (!box) return;
    let res;
    try { res = await Api.googleLinks(); } catch { return; }
    if (!res.enabled) return;
    qs('#google-panel').hidden = false;
    box.innerHTML = '';
    for (const link of res.links) {
      const li = el('li', {},
        el('span', { class: 'g-mail' }, link.email || '—'),
        el('span', { class: 'small' }, `נכנס בשם ${link.gabbai}`));
      const rm = el('button', { class: 'btn btn-ghost btn-sm btn-danger', type: 'button' }, 'הסרה');
      rm.addEventListener('click', async () => {
        if (!confirm(`להסיר את השיוך של ${link.email || 'החשבון'}?\n\nמי שמשתמש בו יצטרך להיכנס עם סיסמת בית הכנסת.`)) return;
        try { await Api.googleUnlink(link.id); await renderGoogleLinks(); }
        catch (e) { qs('#google-msg').textContent = e.message; qs('#google-msg').className = 'small bad'; }
      });
      li.appendChild(rm);
      box.appendChild(li);
    }
    if (!res.links.length) {
      box.innerHTML = '<li class="small">עדיין לא שויך אף חשבון.</li>';
    }
  }

  // ---------- פרטי שחזור ----------
  function fillRecovery() {
    const shul = state.me?.shul || {};
    // בית כנסת שנפתח עם Google עוד לא הייתה לו סיסמה — אין "נוכחית" לבקש
    const first = shul.hasPassword === false;
    const cur = qs('#pw-current');
    if (cur) cur.closest('.field').hidden = first;
    const note = qs('#pw-note');
    if (note) {
      note.textContent = first
        ? 'בית הכנסת נפתח עם Google ואין לו סיסמה משותפת. אפשר להוסיף אחת כאן — היא תאפשר גם לגבאים בלי חשבון Google להיכנס. הכניסה עם Google תמשיך לעבוד כרגיל.'
        : 'הסיסמה משותפת לכל הגבאים. שינוי שלה מנתק את כולם — מי שירצה להיכנס שוב יצטרך את החדשה. כך גבאי שפרש מפסיק לגשת, וכך סיסמה זמנית שקיבלתם בטלפון לא נשארת לתמיד.';
    }
    const btn = qs('#pw-save');
    if (btn) btn.textContent = first ? 'הגדרת סיסמה' : 'שינוי הסיסמה';
    const email = qs('#rec-email');
    const contact = qs('#rec-contact');
    if (email) email.value = shul.email || '';
    if (contact) contact.value = shul.contact || '';
  }

  async function saveRecovery() {
    const btn = qs('#rec-save');
    const msg = qs('#rec-msg');
    const email = qs('#rec-email').value.trim();
    const contact = qs('#rec-contact').value.trim();

    // אותה בדיקה כמו בשרת (isEmail ב-functions/_shared.js)
    if (email && !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) {
      msg.textContent = 'כתובת המייל לא תקינה';
      msg.className = 'small bad';
      return;
    }

    btn.disabled = true;
    msg.textContent = 'שומר…';
    msg.className = 'small';
    try {
      const res = await Api.saveRecovery({ email, contact });
      if (state.me?.shul) { state.me.shul.email = res.email; state.me.shul.contact = res.contact; }
      msg.textContent = res.email
        ? 'נשמר. מעכשיו אפשר לאפס סיסמה לבד מ"שכחתם את הסיסמה?" במסך הכניסה.'
        : 'נשמר. בלי מייל, שחזור סיסמה מצריך פנייה אלינו.';
      msg.className = 'small ok';
    } catch (e) {
      msg.textContent = e.message || 'השמירה נכשלה';
      msg.className = 'small bad';
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- שינוי סיסמת בית הכנסת ----------
  async function changePassword() {
    const btn = qs('#pw-save');
    const msg = qs('#pw-msg');
    const first = state.me?.shul?.hasPassword === false;
    const current = qs('#pw-current').value;
    const next = qs('#pw-next').value;
    const fail = (t) => { msg.textContent = t; msg.className = 'small bad'; };

    if (!first && !current) return fail('נא למלא את הסיסמה הנוכחית');
    if (next.length < 6) return fail('הסיסמה החדשה חייבת להיות באורך 6 תווים לפחות');

    btn.disabled = true;
    msg.textContent = 'משנה…';
    msg.className = 'small';
    try {
      await Api.changePassword({ current, next });
      qs('#pw-current').value = '';
      qs('#pw-next').value = '';
      if (state.me?.shul) state.me.shul.hasPassword = true;
      fillRecovery();
      msg.textContent = first
        ? 'הסיסמה נקבעה. מעכשיו אפשר להיכנס גם בלעדיה — וגם איתה.'
        : 'הסיסמה שונתה. גבאים אחרים יצטרכו את החדשה בכניסה הבאה.';
      msg.className = 'small ok';
    } catch (e) {
      fail(e.message || 'השינוי נכשל');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- ייצוא לקובץ אופליין ----------
  // הבנייה עצמה ב-js/export-offline.js. כאן רק הכפתור, ההתקדמות והשמירה.
  const humanSize = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

  async function exportOffline() {
    const btn = qs('#off-export');
    const status = qs('#off-status');
    if (!window.SB_OFFLINE) { status.textContent = 'רכיב הייצוא לא נטען — רעננו את הדף.'; return; }
    if (state.dirty && !confirm('יש שינויים שטרם פורסמו. הקובץ ייכלול רק את מה שכבר פורסם. להמשיך?')) return;

    btn.disabled = true;
    status.textContent = 'מתחיל…';
    try {
      const r = await window.SB_OFFLINE.build({
        slug: state.me.shul.slug,
        name: state.me.shul.name,
        includeMedia: qs('#off-media').checked,
        onStep: (t) => { status.textContent = `${t}…`; },
      });
      const url = URL.createObjectURL(r.blob);
      const a = el('a', { href: url, download: r.filename });
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 60000);

      const parts = [`נוצר ${r.filename} · ${humanSize(r.bytes)}`];
      if (r.mediaCount) parts.push(`${r.mediaCount} קבצי מדיה`);
      if (!r.fonts) parts.push('בלי גופנים מוטמעים');
      status.textContent = parts.join(' · ');
      try { localStorage.setItem(LS_INSTALLED(), '1'); } catch {}
    } catch (e) {
      status.textContent = `הייצוא נכשל: ${e.message}`;
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- Zmanim ----------
  const ZMANIM_KEYS = window.SB_PRESETS.ZMANIM;
  function computeDefaultZmanim() {
    const out = {};
    try {
      const h = window.hebcal;
      if (!h || !h.GeoLocation || !h.Zmanim) return out;
      const loc = state.data.config.location || {};
      const elev = Number(loc.elevation);
      const geo = (e) => new h.GeoLocation(
        state.data.config.synagogueName || 'site',
        Number(loc.latitude) || 0,
        Number(loc.longitude) || 0,
        e,
        loc.timezone || 'Asia/Jerusalem'
      );
      const day = SB_PRESETS.ZMAN_CALC.day(loc, isIsraelLoc(loc), Number.isFinite(elev) ? elev : 0,
        (e, useElev) => new h.Zmanim(geo(e), new Date(), useElev));
      // בשעון בית הכנסת, לא של הדפדפן: גבאי בחו״ל, או לוח ההדגמה שבניו ג׳רזי
      let hm;
      try {
        const f = new Intl.DateTimeFormat('en-GB', { timeZone: loc.timezone || 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        hm = (d) => f.format(d);
      } catch {
        hm = (d) => `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
      }
      for (const [key, fn] of Object.entries(SB_PRESETS.ZMAN_CALC.FNS)) {
        try {
          const d = fn(day.z, day);
          if (d instanceof Date && !isNaN(d)) out[key] = hm(d);
        } catch {}
      }
    } catch {}
    return out;
  }

  // שיטת החישוב והגובה (לשקיעה הנראית, בארץ בלבד)
  function renderZmanimMethod() {
    const loc = state.data.config.location;
    for (const r of qsa('input[name="zm-method"]')) {
      r.checked = r.value === (itimMethod() ? 'itim' : 'classic');
      r.closest('.method-card').classList.toggle('active', r.checked);
    }
    const row = qs('#zm-elev-row');
    if (row) row.hidden = !(itimMethod() && isIsraelLoc(loc));
    const elev = qs('#zm-elev');
    if (elev && document.activeElement !== elev) elev.value = loc.elevation ?? '';
  }
  function bindZmanimMethod() {
    for (const r of qsa('input[name="zm-method"]')) {
      r.addEventListener('change', async () => {
        const loc = state.data.config.location;
        loc.zmanimMethod = r.value === 'classic' ? 'classic' : 'itim';
        // מעבר לעתים לבינה: הגובה והדלקת הנרות כמנהג העיר, אם עוד אין
        if (loc.zmanimMethod === 'itim') {
          loc.candleLightingMinutes = luachCandle(loc, loc.candleLightingMinutes);
          if (isIsraelLoc(loc) && loc.elevation == null) {
            const e = await elevationAt(loc.latitude, loc.longitude);
            if (e != null) loc.elevation = e;
          }
        }
        markDirty();
        renderZmanim();
        renderGeneral();
        status(loc.zmanimMethod === 'itim'
          ? `הזמנים לפי לוח עתים לבינה · הדלקת נרות ${loc.candleLightingMinutes} דק׳ — לשמור כדי שיופיע בצג`
          : 'חזרה לחישוב הקודם — לשמור כדי שיופיע בצג', 'success');
      });
    }
    const elev = qs('#zm-elev');
    if (elev) elev.addEventListener('input', () => {
      const v = elev.value.trim();
      if (v === '' || !Number.isFinite(Number(v))) delete state.data.config.location.elevation;
      else state.data.config.location.elevation = Math.round(Number(v));
      markDirty();
      renderZmanim();
    });
  }

  // ---------- הנץ הנראה (horizon.js) ----------
  // נמדד פעם אחת לכל מיקום, כשהגבאי מציג אותו או קובע לפיו תפילה. שינוי מיקום או ניכוי
  // פוסל את המדידה, ו-saveAll מודד שוב לפני השמירה.
  let _hzBusy = null, _hzError = false;
  const horizonNeeded = () => !!state.data.config.displayedZmanim?.sunriseVisible
    || JSON.stringify([state.data.rooms, state.data.specialTimes, state.data.shiurim]).includes('"base":"sunriseVisible"');
  const horizonMissing = () => horizonNeeded() && !SB_HORIZON.ready(state.data.config.location);
  async function ensureHorizon() {
    while (horizonMissing()) {
      if (!_hzBusy) {
        const at = { ...state.data.config.location };
        _hzError = false;
        _hzBusy = SB_HORIZON.measure(at, isIsraelLoc(at)).then((h) => {
          const loc = state.data.config.location;
          loc.horizon = h;
          if (SB_HORIZON.ready(loc)) markDirty();
          else delete loc.horizon;   // המיקום הוחלף באמצע — הסיבוב הבא מודד את החדש
        }).catch(() => { _hzError = true; }).finally(() => { _hzBusy = null; });
        renderVisibleSun();
      }
      await _hzBusy;
      if (_hzError) break;
    }
    renderZmanim();
  }
  function renderVisibleSun() {
    const box = qs('#zm-visible');
    if (!box) return;
    box.hidden = !horizonNeeded();
    const loc = state.data.config.location, near = qs('#zm-near'), h = loc.horizon;
    if (document.activeElement !== near) near.value = loc.visibleNear || '';
    const ok = SB_HORIZON.ready(loc);
    near.placeholder = ok ? String(h.near) : '';
    const msg = qs('#zm-visible-status');
    msg.className = `small${_hzError && !ok ? ' bad' : ''}`;
    msg.textContent = _hzBusy ? 'מודד את ההרים סביב בית הכנסת… פעם אחת לכל מיקום, עד דקה או שתיים.'
      : ok ? isEn() ? `Measured. Mountains within ${h.near} km are deducted.`
        : (h.place ? `נמדד. ניכוי ${h.near} ק״מ, כמנהג ${h.place}.` : `נמדד. ניכוי ${h.near} ק״מ.`)
      : _hzError ? 'המדידה נכשלה, והנץ הנראה לא יוצג. בדקו את החיבור לאינטרנט, ולחצו "שמירה ופרסום" כדי לנסות שוב.'
      : 'האופק יימדד בשמירה.';
  }
  function bindVisibleSun() {
    qs('#zm-near')?.addEventListener('change', (e) => {
      const n = Math.round(Number(e.target.value));
      if (n >= 1 && n <= 100) state.data.config.location.visibleNear = n;
      else { delete state.data.config.location.visibleNear; e.target.value = ''; }
      markDirty();
      ensureHorizon();
    });
  }

  function renderZmanim() {
    renderZmanimMethod();
    renderVisibleSun();
    const grid = qs('#zmanim-grid');
    grid.innerHTML = '';
    const displayed = state.data.config.displayedZmanim || {};
    const overrides = state.data.config.zmanimOverrides || {};
    const defaults = computeDefaultZmanim();
    for (const [key, label] of ZMANIM_KEYS) {
      const row = el('div', { class: 'zmanim-row' });
      const cb = el('input', { type: 'checkbox' });
      cb.checked = !!displayed[key];
      cb.addEventListener('change', () => {
        state.data.config.displayedZmanim[key] = cb.checked;
        markDirty();
        if (key === 'sunriseVisible') ensureHorizon();
      });
      const ov = el('input', { type: 'text', placeholder: defaults[key] || 'HH:MM', maxlength: '5' });
      ov.value = overrides[key] || '';
      ov.style.width = '5.5rem';
      ov.style.direction = 'ltr';
      ov.style.textAlign = 'center';
      ov.addEventListener('input', () => {
        const v = ov.value.trim();
        if (v) state.data.config.zmanimOverrides[key] = v;
        else delete state.data.config.zmanimOverrides[key];
        markDirty();
      });
      const lbl = el('label', {}, cb, el('span', { class: 'zm-label' }, label));
      row.appendChild(lbl);
      // המילה בצומת משלה, כדי שהתרגום יתפוס אותה בלי השעה
      row.appendChild(el('span', { class: 'zm-default small' },
        ...(defaults[key] ? [el('span', {}, 'ברירת מחדל:'), ` ${defaults[key]}`] : [])));
      row.appendChild(ov);
      grid.appendChild(row);
    }
  }

  // ---------- Rooms ----------
  // ---------- עורך רשומת זמן תפילה ----------
  // רשומה היא מחרוזת "06:30" (שעה קבועה) או אובייקט:
  //   { type:'relative', base:'sunset', offset:-20, round:5, days:[0,1,2] }

  //   show:'time' (ברירת מחדל) מציג את השעה המחושבת; show:'text' מציג "45 דק׳ לפני הנץ החמה"
  const ZMAN_BASES = [
    ['alotHaShachar', 'עלות השחר'], ['misheyakir', 'משיכיר'], ['sunrise', 'הנץ החמה'], ['sunriseVisible', 'הנץ הנראה'],
    ['sofZmanShmaMGA', 'סו״ז ק״ש (מג״א)'], ['sofZmanShma', 'סו״ז ק״ש (גר״א)'],
    ['sofZmanTfillaMGA', 'סו״ז תפילה (מג״א)'], ['sofZmanTfilla', 'סו״ז תפילה (גר״א)'],
    ['chatzot', 'חצות היום'], ['minchaGedola', 'מנחה גדולה'], ['minchaKetana', 'מנחה קטנה'],
    ['plagHaMincha', 'פלג המנחה'], ['sunset', 'שקיעה'], ['tzeit', 'צאת הכוכבים'],
    ['tzeit72', 'צאת הכוכבים (ר״ת)'], ['chatzotNight', 'חצות הלילה'],
    ['candle', 'הדלקת נרות (שבת)'], ['havdalah', 'צאת השבת'],
  ];
  const BASE_LABEL = Object.fromEntries(ZMAN_BASES);

  // כך הצג יציג רשומה יחסית במצב טקסט — אותה נוסחה כמו ב-display.js
  function relativeText(entry) {
    const label = { sunset: 'השקיעה', candle: 'הדלקת נרות' }[entry.base] || BASE_LABEL[entry.base] || '';
    const off = Number(entry.offset) || 0;
    if (!off) return label;
    const abs = Math.abs(off);
    const amount = abs === 60 ? 'שעה' : abs % 60 === 0 ? `${abs / 60} שע׳` : `${abs} דק׳`;
    return `${amount} ${off < 0 ? 'לפני' : 'אחרי'} ${label}`;
  }

  const dowLabels = () => (isEn()
    ? ['S', 'M', 'T', 'W', 'T', 'F', 'S']
    : ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש']);

  const asEntry = (v) => (v && typeof v === 'object') ? v : { type: 'fixed', time: String(v || '') };

  // בוררי הזמן עצמם — "שעה קבועה" מול "לפי זמן ביום" (לפני השקיעה, אחרי הנץ...).
  // מוחזר מערך רכיבים ולא שורה שלמה, כדי שאותו עורך ישרת גם מקומות שבהם יש עוד
  // שדות באותה שורה: זמני חגים (חדר + שם תפילה) ושיעורים.
  //
  // arr[idx] מוחלף באובייקט חדש כשמחליפים סוג, ולכן הוא נבנה עם ...entry —
  // כך שדות שאינם של הזמן (roomId, label, title...) שורדים את ההחלפה.
  function timeFields(arr, idx, redraw) {
    const entry = asEntry(arr[idx]);
    const isRel = entry.type === 'relative';
    const out = [];

    const kind = el('select', { class: 'tm-kind' });
    kind.appendChild(el('option', { value: 'fixed' }, 'שעה קבועה'));
    kind.appendChild(el('option', { value: 'relative' }, 'לפי זמן ביום'));
    kind.value = isRel ? 'relative' : 'fixed';
    kind.addEventListener('change', () => {
      arr[idx] = kind.value === 'relative'
        ? { ...entry, type: 'relative', base: entry.base || 'sunset',
            offset: Number.isFinite(Number(entry.offset)) && entry.offset != null ? Number(entry.offset) : -20,
            round: Number(entry.round) || 0, show: ['text', 'both'].includes(entry.show) ? entry.show : 'time' }
        : { ...entry, type: 'fixed', time: entry.time || '' };
      markDirty(); redraw();
    });
    out.push(kind);

    if (isRel) {
      // [N דקות] [לפני/אחרי] [זמן] — נשמר כ-offset חתום (שלילי = לפני)
      const preview = el('span', { class: 'tm-result tm-preview' });
      const previewText = () => (entry.show === 'text' ? `יוצג: ${relativeText(entry)}`
        : entry.show === 'both' ? `יוצג ליד השעה: (${relativeText(entry)})` : '');
      const refresh = () => {
        preview.textContent = previewText();
        arr[idx] = entry; markDirty();
      };

      const off = el('input', { type: 'number', step: '1', min: '0', title: 'דקות' });
      off.value = String(Math.abs(Number(entry.offset) || 0));
      out.push(off);
      out.push(el('span', { class: 'tm-result' }, 'דק׳'));

      const dir = el('select', {});
      dir.appendChild(el('option', { value: '-1' }, 'לפני'));
      dir.appendChild(el('option', { value: '1' }, 'אחרי'));
      dir.value = (Number(entry.offset) || 0) > 0 ? '1' : '-1';
      const setOffset = () => { entry.offset = Number(dir.value) * (parseInt(off.value, 10) || 0); refresh(); };
      off.addEventListener('input', setOffset);
      dir.addEventListener('change', setOffset);
      out.push(dir);

      const base = el('select', {});
      for (const [k, label] of ZMAN_BASES) base.appendChild(el('option', { value: k }, label));
      base.value = entry.base || 'sunset';
      base.addEventListener('change', () => { entry.base = base.value; refresh(); if (entry.base === 'sunriseVisible') ensureHorizon(); });
      out.push(base);

      const round = el('select', {});
      [[0, 'בלי עיגול'], [5, 'לעגל ל־5 דק׳'], [10, 'לעגל ל־10 דק׳'], [15, 'לעגל ל־15 דק׳']]
        .forEach(([v, label]) => round.appendChild(el('option', { value: String(v) }, label)));
      round.value = String(entry.round || 0);
      round.addEventListener('change', () => { entry.round = parseInt(round.value, 10) || 0; refresh(); });
      out.push(round);

      // מה מופיע על הלוח: השעה המחושבת, או הטקסט הגולמי
      const show = el('select', {});
      show.appendChild(el('option', { value: 'time' }, 'על הלוח: השעה'));
      show.appendChild(el('option', { value: 'text' }, 'על הלוח: הטקסט'));
      show.appendChild(el('option', { value: 'both' }, 'על הלוח: השעה והטקסט בסוגריים'));
      show.value = ['text', 'both'].includes(entry.show) ? entry.show : 'time';
      show.addEventListener('change', () => { entry.show = show.value; refresh(); });
      out.push(show);
      preview.textContent = previewText();
      out.push(preview);
    } else {
      const t = el('input', { type: 'time' });
      t.value = entry.time || '';
      t.addEventListener('input', () => { entry.time = t.value; arr[idx] = entry; markDirty(); });
      out.push(t);
    }

    return out;
  }

  // ימים פעילים — ריק = כל הימים
  function dayChips(arr, idx) {
    const entry = asEntry(arr[idx]);
    const days = el('div', { class: 'tm-days' });
    days.appendChild(el('span', { class: 'tm-result' }, 'ימים:'));
    const active = Array.isArray(entry.days) ? entry.days : [];
    dowLabels().forEach((label, d) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = active.length === 0 || active.includes(d);
      const lab = el('label', { class: cb.checked ? 'on' : '' }, cb, label);
      cb.addEventListener('change', () => {
        let list = Array.isArray(entry.days) && entry.days.length
          ? [...entry.days] : [0, 1, 2, 3, 4, 5, 6];
        list = cb.checked ? [...new Set([...list, d])] : list.filter(x => x !== d);
        entry.days = list.length === 7 ? [] : list.sort();
        arr[idx] = entry;
        lab.classList.toggle('on', cb.checked);
        markDirty();
      });
      days.appendChild(lab);
    });
    return days;
  }

  // מלל חופשי שיופיע בסוגריים ליד התפילה
  function noteField(arr, idx) {
    const i = el('input', { type: 'text', class: 'tm-note', placeholder: 'מלל בסוגריים (רשות)' });
    i.value = arr[idx].note || '';
    i.addEventListener('input', () => { arr[idx].note = i.value; markDirty(); });
    return i;
  }

  function timeEntryRow(arr, idx, redraw) {
    // כל העורכים של השורה חייבים לערוך אותו אובייקט. רשומה ישנה ("06:30") הייתה
    // הופכת לאובייקט נפרד בכל עורך, ושינוי השעה מחק את הימים שנבחרו לפניו.
    arr[idx] = asEntry(arr[idx]);
    const row = el('div', { class: 'tm-entry' });
    for (const f of timeFields(arr, idx, redraw)) row.appendChild(f);
    row.appendChild(noteField(arr, idx));
    row.appendChild(dayChips(arr, idx));
    row.appendChild(el('button', {
      class: 'btn btn-ghost btn-sm', type: 'button',
      onclick: () => { arr.splice(idx, 1); markDirty(); redraw(); },
    }, '×'));
    return row;
  }

  function renderRooms() {
    const list = qs('#rooms-list');
    list.innerHTML = '';
    if (!state.data.rooms.rooms.length) {
      list.appendChild(el('div', { class: 'empty-state' }, 'אין חדרי תפילה — הוסיפו חדר כדי להתחיל.'));
      return;
    }
    for (const room of state.data.rooms.rooms) {
      list.appendChild(renderRoomCard(room));
    }
  }
  function renderRoomCard(room) {
    const card = el('div', { class: 'list-item' });
    const head = el('div', { class: 'head' },
      el('strong', {}, room.name || '(ללא שם)'),
      el('button', { class: 'btn btn-danger btn-sm', onclick: () => {
        if (!confirm(`למחוק את החדר "${room.name}"?`)) return;
        state.data.rooms.rooms = state.data.rooms.rooms.filter(r => r !== room);
        markDirty(); renderRooms();
      }}, 'מחיקה')
    );

    const body = el('div', {});
    const fieldRow = (label, inputEl) => el('div', { class: 'field' }, el('label', {}, label), inputEl);
    const mkInput = (type, value, onchange) => {
      const i = el('input', { type });
      i.value = value ?? '';
      i.addEventListener('input', (e) => { onchange(e.target.value); markDirty(); });
      return i;
    };

    body.appendChild(el('div', { class: 'row' },
      fieldRow('מזהה (id)', mkInput('text', room.id, v => { room.id = v.trim().toLowerCase().replace(/[^a-z0-9-]/g,'-'); })),
      fieldRow('שם להצגה', mkInput('text', room.name, v => { room.name = v; renderRooms(); })),
    ));

    // Multi-minyan builder
    const buildList = (title, arr, opts = {}) => {
      const wrap = el('div', { class: 'minyan-list' });
      if (title) wrap.appendChild(el('label', {}, title));
      const rows = el('div', { class: 'minyan-rows' });
      const draw = () => {
        rows.innerHTML = '';
        arr.forEach((val, idx) => rows.appendChild(timeEntryRow(arr, idx, draw)));
        const add = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
          arr.push(opts.defaultEntry ? { ...opts.defaultEntry, days: [] } : { type: 'fixed', time: '', days: [] });
          markDirty(); draw();
        }}, '+ מניין');
        rows.appendChild(add);
      };
      draw();
      wrap.appendChild(rows);
      if (opts.hint) wrap.appendChild(el('div', { class: 'small' }, opts.hint));
      return wrap;
    };

    body.appendChild(el('h3', {}, 'יום חול'));
    body.appendChild(el('div', { class: 'row-3' },
      buildList('שחרית', room.weekday.shacharit),
      buildList('מנחה',   room.weekday.mincha),
      buildList('ערבית',  room.weekday.arvit),
    ));

    body.appendChild(el('h3', {}, 'שבת'));
    body.appendChild(el('div', { class: 'row-3' },
      buildList('מנחה ערב שבת', room.shabbat.minchaErevOffsets, {
        defaultEntry: { type: 'relative', base: 'candle', offset: -15, round: 0, show: 'time' },
        hint: 'בדרך כלל דקות לפני הדלקת נרות; אפשר גם שעה קבועה או כל זמן אחר ביום',
      }),
      buildList('קבלת שבת', room.shabbat.kabbalat, { hint: 'שעה קבועה (אופציונלי)' }),
      buildList('ערבית ליל שבת', room.shabbat.arvitLeil, {
        hint: 'שעה קבועה, או יחסית להדלקת נרות / לשקיעה',
      }),
    ));
    body.appendChild(el('div', { class: 'row-3' },
      buildList('שחרית שבת', room.shabbat.shacharit),
      buildList('מנחה שבת',  room.shabbat.mincha),
      buildList('ערבית מוצ״ש', room.shabbat.arvitMotzashOffsets, {
        defaultEntry: { type: 'relative', base: 'havdalah', offset: 30, round: 0, show: 'time' },
        hint: 'בדרך כלל דקות אחרי צאת השבת',
      }),
    ));

    // תפילות נוספות בשם חופשי — שם משלהן וכללים משלהן (שעה קבועה או יחסית, ובחירת ימים)
    body.appendChild(el('h3', {}, 'תפילות נוספות'));
    body.appendChild(el('div', { class: 'small' },
      'תפילה או מניין שאינם ברשימה — למשל "שחרית ותיקין", "סליחות" או "מעריב מאוחר". השם יופיע על הלוח כמו שכתבתם אותו. כל מניין נבדק בכל יום, לפי הימים שסימנתם בו.'));
    const customBox = el('div', { class: 'custom-prayers' });
    const drawCustom = () => {
      customBox.innerHTML = '';
      room.custom.forEach((cp) => {
        const name = el('input', { type: 'text', placeholder: 'שם התפילה, למשל: שחרית ותיקין' });
        name.value = cp.name || '';
        name.addEventListener('input', () => { cp.name = name.value; markDirty(); });
        const del = el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: () => {
          if ((cp.entries.length || cp.name) && !confirm(`למחוק את "${cp.name || 'התפילה'}"?`)) return;
          room.custom = room.custom.filter(x => x !== cp);
          markDirty(); drawCustom();
        }}, 'מחיקה');
        const item = el('div', { class: 'custom-prayer' },
          el('div', { class: 'custom-prayer-head' }, name, del),
          buildList('', cp.entries));
        customBox.appendChild(item);
      });
      customBox.appendChild(el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
        room.custom.push({ id: 'c' + Date.now().toString(36), name: '', entries: [{ type: 'fixed', time: '', days: [] }] });
        markDirty(); drawCustom();
        const inputs = customBox.querySelectorAll('.custom-prayer-head input');
        inputs[inputs.length - 1]?.focus();
      }}, '+ תפילה בשם אחר'));
    };
    drawCustom();
    body.appendChild(customBox);

    card.appendChild(head);
    card.appendChild(body);
    return card;
  }

  // ---------- ימים ללא תחנון ----------
  // ברירת מחדל: כל הכללים דולקים. הגבאי מכבה מה שלא נוהגים בו, ומוסיף ימים של הקהילה.
  function tachanunCfg() {
    const c = state.data.config;
    if (!c.tachanun || typeof c.tachanun !== 'object') c.tachanun = {};
    if (!c.tachanun.rules || typeof c.tachanun.rules !== 'object') c.tachanun.rules = {};
    if (!Array.isArray(c.tachanun.extra)) c.tachanun.extra = [];
    return c.tachanun;
  }

  function renderTachanun() {
    const box = qs('#tach-rules');
    if (!box) return;
    const cfg = tachanunCfg();
    box.innerHTML = '';
    for (const rule of (P.TACHANUN_RULES || [])) {
      const on = cfg.rules[rule.id] !== false;
      const cb = el('input', { type: 'checkbox' });
      cb.checked = on;
      const lab = el('label', { class: on ? '' : 'off' }, cb, rule.name);
      cb.addEventListener('change', () => {
        // שומרים רק את מה שכובה, כדי שכללים חדשים בעתיד יידלקו לבד
        if (cb.checked) delete cfg.rules[rule.id]; else cfg.rules[rule.id] = false;
        lab.classList.toggle('off', !cb.checked);
        markDirty();
      });
      box.appendChild(lab);
    }

    const tbody = qs('#tach-table').querySelector('tbody');
    tbody.innerHTML = '';
    for (const entry of cfg.extra) {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      const name = el('input', { type: 'text' });
      name.value = entry.label || '';
      name.addEventListener('input', () => { entry.label = name.value; markDirty(); });
      tdName.appendChild(name);
      tr.appendChild(tdName);

      const tdDay = document.createElement('td');
      const day = el('input', { type: 'number', min: '1', max: '30' });
      day.value = entry.hebrewDay || '';
      day.addEventListener('input', () => { entry.hebrewDay = Number(day.value) || 0; markDirty(); });
      tdDay.appendChild(day);
      tr.appendChild(tdDay);

      const tdMonth = document.createElement('td');
      const sel = el('select', {});
      sel.appendChild(el('option', { value: '' }, '—'));
      for (const m of HEB_MONTHS) sel.appendChild(el('option', { value: m }, m));
      sel.value = entry.hebrewMonth || '';
      sel.addEventListener('change', () => { entry.hebrewMonth = sel.value; markDirty(); });
      tdMonth.appendChild(sel);
      tr.appendChild(tdMonth);

      const tdAct = document.createElement('td');
      tdAct.className = 'col-actions';
      tdAct.appendChild(el('button', { class: 'btn btn-danger btn-sm', onclick: () => {
        cfg.extra = cfg.extra.filter(e => e !== entry);
        state.data.config.tachanun.extra = cfg.extra;
        markDirty(); renderTachanun();
      }}, '\u00d7'));
      tr.appendChild(tdAct);

      tbody.appendChild(tr);
    }
  }

  // ---------- Memorial ----------
  function renderMemorial() {
    const tbody = qs('#mem-table tbody');
    tbody.innerHTML = '';
    for (const entry of state.data.memorial.entries) {
      tbody.appendChild(renderMemRow(entry));
    }
  }
  function renderMemRow(entry) {
    const tr = document.createElement('tr');
    const mkTd = (field, type='text') => {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.type = type;
      input.value = entry[field] ?? '';
      input.addEventListener('input', (e) => { entry[field] = type === 'number' ? Number(e.target.value) : e.target.value; markDirty(); });
      td.appendChild(input);
      return td;
    };
    tr.appendChild(mkTd('name'));
    tr.appendChild(mkTd('hebrewDay', 'number'));
    // month as select
    const tdMonth = document.createElement('td');
    const sel = document.createElement('select');
    sel.appendChild(el('option', { value: '' }, '—'));
    for (const m of HEB_MONTHS) sel.appendChild(el('option', { value: m }, m));
    sel.value = entry.hebrewMonth || '';
    sel.addEventListener('change', () => { entry.hebrewMonth = sel.value; markDirty(); });
    tdMonth.appendChild(sel);
    tr.appendChild(tdMonth);

    // "רק ביום היארצייט" — השם לא יופיע על הצג בשאר ימות השנה
    const tdOnly = document.createElement('td');
    const only = el('input', { type: 'checkbox' });
    only.checked = !!entry.onlyOnDay;
    only.addEventListener('change', () => {
      if (only.checked) entry.onlyOnDay = true; else delete entry.onlyOnDay;
      markDirty();
    });
    tdOnly.appendChild(only);
    tr.appendChild(tdOnly);

    tr.appendChild(mkTd('notes'));
    const tdAct = document.createElement('td');
    tdAct.className = 'col-actions';
    const del = el('button', { class: 'btn btn-danger btn-sm', onclick: () => {
      state.data.memorial.entries = state.data.memorial.entries.filter(e => e !== entry);
      markDirty(); renderMemorial();
    }}, '×');
    tdAct.appendChild(del);
    tr.appendChild(tdAct);
    return tr;
  }

  // ---------- Announcements ----------
  function renderAnnouncements() {
    const tbody = qs('#ann-table tbody');
    tbody.innerHTML = '';
    for (const a of state.data.announcements.entries) {
      tbody.appendChild(renderAnnRow(a));
    }
  }
  function renderAnnRow(a) {
    const tr = document.createElement('tr');
    const mkTd = (field, type='text') => {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.type = type;
      input.value = a[field] ?? '';
      input.addEventListener('input', (e) => { a[field] = e.target.value; markDirty(); });
      td.appendChild(input);
      return td;
    };
    tr.appendChild(mkTd('text'));
    tr.appendChild(mkTd('startDate', 'date'));
    tr.appendChild(mkTd('endDate', 'date'));
    const tdAct = document.createElement('td');
    tdAct.className = 'col-actions';
    tdAct.appendChild(el('button', { class: 'btn btn-danger btn-sm', onclick: () => {
      state.data.announcements.entries = state.data.announcements.entries.filter(e => e !== a);
      markDirty(); renderAnnouncements();
    }}, '×'));
    tr.appendChild(tdAct);
    return tr;
  }

  // ---------- Special events ----------
  const HOLIDAY_PRESETS = [
    { name: 'ראש השנה א׳',    day: 1,  month: 'תשרי' },
    { name: 'ראש השנה ב׳',    day: 2,  month: 'תשרי' },
    { name: 'יום הכיפורים',    day: 10, month: 'תשרי' },
    { name: 'סוכות א׳',        day: 15, month: 'תשרי' },
    { name: 'שמיני עצרת',      day: 22, month: 'תשרי' },
    { name: 'שמחת תורה',       day: 23, month: 'תשרי' },
    { name: 'חנוכה א׳',        day: 25, month: 'כסלו' },
    { name: 'ט״ו בשבט',        day: 15, month: 'שבט' },
    { name: 'פורים',           day: 14, month: 'אדר' },
    { name: 'שושן פורים',      day: 15, month: 'אדר' },
    { name: 'פסח א׳',          day: 15, month: 'ניסן' },
    { name: 'שביעי של פסח',    day: 21, month: 'ניסן' },
    { name: 'ל״ג בעומר',       day: 18, month: 'אייר' },
    { name: 'יום ירושלים',     day: 28, month: 'אייר' },
    { name: 'שבועות',          day: 6,  month: 'סיון' },
    { name: 'צום י״ז בתמוז',   day: 17, month: 'תמוז' },
    { name: 'תשעה באב',        day: 9,  month: 'אב' },
  ];

  function migrateSpecial() {
    let arr = state.data.specialTimes.entries || [];
    if (arr.length && arr[0] && (Array.isArray(arr[0].times) || arr[0].dateType)) {
      // Already events
      state.data.specialTimes.entries = arr.map(ev => ({
        id: ev.id || String(Math.random()).slice(2),
        name: ev.name || '',
        dateType: ev.dateType === 'hebrew' ? 'hebrew' : 'gregorian',
        date: ev.date || '',
        hebrewDay: Number(ev.hebrewDay) || 0,
        hebrewMonth: ev.hebrewMonth || '',
        times: Array.isArray(ev.times) ? ev.times : [],
      }));
      return;
    }
    // Flat legacy rows → group by date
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
    state.data.specialTimes.entries = [...groups.values()];
  }

  function renderSpecial() {
    const host = qs('#sp-list');
    host.innerHTML = '';
    if (!state.data.specialTimes.entries.length) {
      host.appendChild(el('div', { class: 'empty-state' }, 'אין אירועים — הוסיפו אירוע (חג/תאריך מיוחד).'));
      return;
    }
    for (const ev of state.data.specialTimes.entries) {
      host.appendChild(renderEventCard(ev));
    }
  }

  function renderEventCard(ev) {
    const card = el('div', { class: 'list-item' });
    const head = el('div', { class: 'head' },
      el('strong', {}, ev.name || '(ללא שם)'),
      el('button', { class: 'btn btn-danger btn-sm', onclick: () => {
        state.data.specialTimes.entries = state.data.specialTimes.entries.filter(e => e !== ev);
        markDirty(); renderSpecial();
      }}, 'מחיקה')
    );

    const body = el('div', {});
    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.placeholder = 'שם האירוע (למשל: שבועות)';
    nameInp.value = ev.name || '';
    nameInp.addEventListener('input', () => {
      ev.name = nameInp.value;
      head.querySelector('strong').textContent = ev.name || '(ללא שם)';
      markDirty();
    });
    body.appendChild(el('div', { class: 'field' }, el('label', {}, 'שם'), nameInp));

    // Preset
    const preset = document.createElement('select');
    preset.appendChild(el('option', { value: '' }, '— חג מוכן (אופציונלי) —'));
    for (const h of HOLIDAY_PRESETS) preset.appendChild(el('option', { value: h.name }, h.name));
    preset.addEventListener('change', () => {
      const p = HOLIDAY_PRESETS.find(h => h.name === preset.value);
      if (!p) return;
      ev.name = p.name;
      ev.dateType = 'hebrew';
      ev.hebrewDay = p.day;
      ev.hebrewMonth = p.month;
      nameInp.value = p.name;
      head.querySelector('strong').textContent = p.name;
      markDirty();
      renderSpecial(); // re-render to reflect new dateType selection
    });
    body.appendChild(el('div', { class: 'field' }, el('label', {}, 'מילוי מהיר לפי חג'), preset));

    // Date type
    const dtWrap = el('div', { class: 'field' });
    dtWrap.appendChild(el('label', {}, 'סוג תאריך'));
    const dtSel = document.createElement('select');
    dtSel.appendChild(el('option', { value: 'hebrew' }, 'תאריך עברי'));
    dtSel.appendChild(el('option', { value: 'gregorian' }, 'תאריך לועזי'));
    dtSel.value = ev.dateType === 'gregorian' ? 'gregorian' : 'hebrew';
    dtSel.addEventListener('change', () => {
      ev.dateType = dtSel.value;
      markDirty();
      renderSpecial();
    });
    dtWrap.appendChild(dtSel);
    body.appendChild(dtWrap);

    if (ev.dateType === 'gregorian') {
      const di = document.createElement('input');
      di.type = 'date';
      di.value = ev.date || '';
      di.addEventListener('input', () => { ev.date = di.value; markDirty(); });
      body.appendChild(el('div', { class: 'field' }, el('label', {}, 'תאריך לועזי'), di));
    } else {
      const dayInp = document.createElement('input');
      dayInp.type = 'number';
      dayInp.min = '1'; dayInp.max = '30';
      dayInp.value = ev.hebrewDay || '';
      dayInp.addEventListener('input', () => { ev.hebrewDay = Number(dayInp.value) || 0; markDirty(); });
      const monthSel = document.createElement('select');
      monthSel.appendChild(el('option', { value: '' }, '—'));
      for (const m of HEB_MONTHS) monthSel.appendChild(el('option', { value: m }, m));
      monthSel.value = ev.hebrewMonth || '';
      monthSel.addEventListener('change', () => { ev.hebrewMonth = monthSel.value; markDirty(); });
      body.appendChild(el('div', { class: 'row' },
        el('div', { class: 'field' }, el('label', {}, 'יום עברי'), dayInp),
        el('div', { class: 'field' }, el('label', {}, 'חודש עברי'), monthSel),
      ));
    }

    // Times list
    body.appendChild(el('h3', {}, 'זמני תפילה לאירוע'));
    const timesHost = el('div', { class: 'sp-times' });
    const drawTimes = () => {
      timesHost.innerHTML = '';
      const times = ev.times || (ev.times = []);
      times.forEach((t, idx) => {
        const roomSel = document.createElement('select');
        roomSel.className = 'sp-room';
        roomSel.appendChild(el('option', { value: '' }, 'כל החדרים'));
        for (const r of state.data.rooms.rooms) roomSel.appendChild(el('option', { value: r.id }, r.name));
        roomSel.value = t.roomId || '';
        roomSel.addEventListener('change', () => { times[idx].roomId = roomSel.value; markDirty(); });
        const labelInp = document.createElement('input');
        labelInp.type = 'text';
        labelInp.className = 'sp-label';
        labelInp.placeholder = 'שם התפילה (למשל: שחרית)';
        labelInp.value = t.label || '';
        labelInp.addEventListener('input', () => { times[idx].label = labelInp.value; markDirty(); });
        const rm = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
          times.splice(idx, 1); markDirty(); drawTimes();
        }}, '×');
        // אותו עורך של חדרי התפילה: שעה קבועה, או "20 דק׳ לפני השקיעה" וכדומה.
        // אין כאן בוררי ימים — לאירוע יש תאריך אחד, והיום שלו נקבע ממנו.
        const row = el('div', { class: 'sp-time-row tm-entry' }, roomSel, labelInp);
        for (const f of timeFields(times, idx, drawTimes)) row.appendChild(f);
        row.appendChild(noteField(times, idx));
        row.appendChild(rm);
        timesHost.appendChild(row);
      });
      const add = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
        times.push({ roomId: '', label: '', type: 'fixed', time: '' });
        markDirty(); drawTimes();
      }}, '+ שעת תפילה');
      timesHost.appendChild(add);
    };
    drawTimes();
    body.appendChild(timesHost);

    card.appendChild(head);
    card.appendChild(body);
    return card;
  }

  // ---------- CSV ----------
  function parseCSV(text) {
    const lines = text.replace(/\r/g,'').split('\n').filter(l => l.trim());
    if (!lines.length) return [];
    // tiny CSV parser with quoted values
    const parseLine = (line) => {
      const out = [];
      let cur = ''; let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inQ) {
          if (c === '"' && line[i+1] === '"') { cur += '"'; i++; }
          else if (c === '"') inQ = false;
          else cur += c;
        } else {
          if (c === ',') { out.push(cur); cur = ''; }
          else if (c === '"') inQ = true;
          else cur += c;
        }
      }
      out.push(cur);
      return out.map(s => s.trim());
    };
    const header = parseLine(lines[0]);
    return lines.slice(1).map(l => {
      const cols = parseLine(l);
      const obj = {};
      header.forEach((h, i) => obj[h] = cols[i] ?? '');
      return obj;
    });
  }

  function toCSV(rows, columns) {
    const esc = (v) => {
      v = v == null ? '' : String(v);
      if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
      return v;
    };
    const lines = [columns.map(c => esc(c.label)).join(',')];
    for (const row of rows) {
      lines.push(columns.map(c => esc(row[c.key])).join(','));
    }
    return lines.join('\n');
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function setupCSV() {
    // Memorial CSV
    qs('#mem-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      const rows = parseCSV(text);
      // Accept columns: name|שם, day|יום, month|חודש, notes|הערות
      const entries = rows.map(r => ({
        name: r['שם'] || r['name'] || '',
        hebrewDay: Number(r['יום'] || r['day'] || '') || 0,
        hebrewMonth: r['חודש'] || r['month'] || '',
        notes: r['הערות'] || r['notes'] || '',
        ...(/^(1|כן|yes|true)$/i.test(String(r['רק ביום'] || r['onlyOnDay'] || '').trim())
          ? { onlyOnDay: true } : {}),
      })).filter(e => e.name);
      if (!entries.length) { status('לא זוהו שורות', 'error'); return; }
      if (!confirm(`לטעון ${entries.length} שורות ולהחליף את הרשימה הנוכחית?`)) return;
      state.data.memorial.entries = entries;
      markDirty();
      renderMemorial();
      status('CSV נטען — לחצו "שמירה ופרסום"', 'success');
    });
    qs('#mem-download').addEventListener('click', () => {
      const csv = toCSV(state.data.memorial.entries, [
        { key: 'name', label: 'שם' },
        { key: 'hebrewDay', label: 'יום' },
        { key: 'hebrewMonth', label: 'חודש' },
        { key: 'onlyOnDay', label: 'רק ביום' },
        { key: 'notes', label: 'הערות' },
      ]);
      download('memorial.csv', csv);
    });
    qs('#mem-clear').addEventListener('click', () => {
      if (!confirm('למחוק את כל ההנצחות?')) return;
      state.data.memorial.entries = [];
      markDirty(); renderMemorial();
    });

    // -- Zmanim-calendar CSV --
    setupZmanimCSV();

  }

  // ---------- Save ----------
  // שמירה ישירה למסד. הפרסום מיידי — הצג מזהה גרסה חדשה תוך דקות ומתרענן לבד.
  // מקטע בשרת → הנתונים שלו כאן
  const sections = () => [
    ['config', state.data.config],
    ['rooms', state.data.rooms],
    ['memorial', state.data.memorial],
    ['announcements', state.data.announcements],
    ['special-times', state.data.specialTimes],
    ['zmanim-calendar', state.data.zmanimCalendar],
    ['media-playlist', state.data.mediaPlaylist],
    ['screens', state.data.screens],
    ['dedications', state.data.dedications],
    ['shiurim', state.data.shiurim],
    ['texts', state.data.texts],
    ['shabbatot', state.data.shabbatot],
    ['members', state.data.members],
    ['needs', state.data.needs],
    ['graphics', state.data.graphics],
  ];
  const snapshot = () => { state.saved = Object.fromEntries(sections().map(([k, v]) => [k, JSON.stringify(v)])); };

  async function saveOne(section, data) {
    const text = JSON.stringify(data);
    const res = await Api.saveSection(section, data);
    state.saved[section] = text;
    if (res?.updatedAt) state.meta[section] = { updatedAt: res.updatedAt, updatedBy: res.updatedBy };
  }

  async function saveAll() {
    if (!state.dirty && !horizonMissing()) { status('אין שינויים לשמור'); return; }

    const btn = qs('#save-all-btn');
    btn.disabled = true;
    btn.textContent = 'שומר...';


    try {
      if (horizonMissing()) {
        btn.textContent = 'מודד את האופק...';
        await ensureHorizon();
        btn.textContent = 'שומר...';
      }
      // רק מה שהשתנה בדפדפן הזה. שמירה של הכל הייתה דורסת שינוי שגבאי אחר או עוזר AI
      // שמרו בחלק אחר של הלוח מאז שהעמוד נפתח.
      const changed = sections().filter(([section, data]) => JSON.stringify(data) !== state.saved[section]);
      const live = state.me?.demo || !changed.length ? {} : (await Api.loadAll()).meta || {};
      const newer = changed.filter(([s]) => live[s] && live[s].updatedAt !== state.meta[s]?.updatedAt);
      if (newer.length) {
        const who = [...new Set(newer.map(([s]) => live[s].updatedBy).filter(Boolean))].join(', ');
        if (!confirm(`מאז שפתחתם את העמוד נשמרו שינויים באותו חלק של הלוח${who ? ` (${who})` : ''}. לשמור בכל זאת ולדרוס אותם?\n\nביטול — ואז רעננו את העמוד כדי לראות את השינויים.`)) {
          status('לא נשמר', 'error');
          return;
        }
      }
      for (const [section, data] of changed) {
        await saveOne(section, data);
      }
      markClean();
      renderHome();
      if (horizonMissing()) status('נשמר, אבל מדידת הנץ הנראה נכשלה והוא לא יוצג', 'error');
      else status('נשמר ופורסם ✓', 'success');
      const when = new Date().toLocaleString('he-IL');
      qs('#last-save-status').textContent = state.me?.demo
        ? 'נשמר בדפדפן הזה בלבד: הצג של ההדגמה יתעדכן כאן, ואצל אחרים הלוח לא משתנה.'
        : `נשמר בהצלחה ב־${when}. הצג יתעדכן תוך עד 3 דקות.`;
      Api.me().then(me => { state.me = me; renderIdentity(); }).catch(() => {});
    } catch (e) {
      if (e.status === 401) {
        status('פג תוקף החיבור — התחברו מחדש', 'error');
        qs('#app-view').style.display = 'none';
        qs('#login-view').style.display = '';
      } else {
        status(`שגיאה: ${e.message}`, 'error');
      }
      qs('#last-save-status').textContent = `שגיאה: ${e.message}`;
      // לוח ההדגמה: ההודעה לבד, בלי "שגיאה:" — זה לא תקלה, וכך היא גם מתורגמת
      if (String(e.message).includes('לוח הדגמה')) qs('#last-save-status').textContent = e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'שמירה ופרסום';
    }
  }

  // ---------- Zmanim calendar CSV ----------
  const ZMANIM_CSV_KEYS = [
    'alotHaShachar','misheyakir','sunrise','sunriseVisible',
    'sofZmanShmaMGA','sofZmanShma',
    'sofZmanTfillaMGA','sofZmanTfilla',
    'chatzot','minchaGedola','minchaKetana','plagHaMincha',
    'sunset','tzeit',
  ];

  function updateZmCsvCount() {
    const n = Object.keys(state.data.zmanimCalendar.entries || {}).length;
    const el = qs('#zm-csv-count');
    if (el) el.textContent = n ? `${n} תאריכים עם דריסות` : 'אין תאריכים בלוח השנתי';
  }

  function parseZmanimCsv(text) {
    const rows = parseCSV(text);
    if (!rows.length) return { entries: {}, errors: ['הקובץ ריק או לא תקין'] };
    const sample = rows[0];
    const headers = Object.keys(sample);
    const dateHeader = headers.find(h => /^(date|תאריך)$/i.test(h.trim()));
    if (!dateHeader) return { entries: {}, errors: ['חסר שדה "date" או "תאריך" בשורת הכותרת'] };

    const validKeys = headers.filter(h => ZMANIM_CSV_KEYS.includes(h.trim()));
    const unknown = headers.filter(h => h !== dateHeader && h.trim() && !ZMANIM_CSV_KEYS.includes(h.trim()));
    const errors = [];
    if (unknown.length) errors.push(`עמודות לא מוכרות: ${unknown.join(', ')}`);

    const entries = {};
    for (const row of rows) {
      const date = String(row[dateHeader] || '').trim();
      if (!date) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        errors.push(`תאריך לא תקני: ${date}`);
        continue;
      }
      const override = {};
      for (const k of validKeys) {
        const v = String(row[k] || '').trim();
        if (!v) continue;
        if (!/^\d{1,2}:\d{2}$/.test(v)) {
          errors.push(`שעה לא תקנית בעמודה ${k} בתאריך ${date}: ${v}`);
          continue;
        }
        const [hh, mm] = v.split(':');
        override[k.trim()] = `${hh.padStart(2,'0')}:${mm.padStart(2,'0')}`;
      }
      if (Object.keys(override).length) entries[date] = override;
    }
    return { entries, errors };
  }

  function buildZmanimCsv(entries) {
    const dates = Object.keys(entries).sort();
    const header = ['date', ...ZMANIM_CSV_KEYS];
    const esc = (v) => {
      v = v == null ? '' : String(v);
      if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
      return v;
    };
    const lines = [header.map(esc).join(',')];
    for (const d of dates) {
      const row = [d, ...ZMANIM_CSV_KEYS.map(k => entries[d][k] || '')];
      lines.push(row.map(esc).join(','));
    }
    return lines.join('\n');
  }

  function buildZmanimSample() {
    const header = ['date', ...ZMANIM_CSV_KEYS];
    const lines = [header.join(',')];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()); // midnight local
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      lines.push([iso, ...ZMANIM_CSV_KEYS.map(() => '')].join(','));
    }
    return lines.join('\n');
  }

  function setupZmanimCSV() {
    const fileInp = qs('#zm-csv-file');
    const doImport = async (file, mode) => {
      if (!file) return;
      const text = await file.text();
      const { entries, errors } = parseZmanimCsv(text);
      const count = Object.keys(entries).length;
      if (errors.length && !count) {
        alert('כשל בטעינה:\n' + errors.slice(0, 10).join('\n'));
        return;
      }
      if (!count) { status('לא זוהו דריסות בקובץ', 'error'); return; }

      const msg = mode === 'replace'
        ? `להחליף את הלוח השנתי ב־${count} תאריכים חדשים (המחיקה היא מקומית עד שתלחצו שמירה)?`
        : `למזג ${count} תאריכים חדשים עם ${Object.keys(state.data.zmanimCalendar.entries).length} הקיימים?`;
      if (!confirm(msg)) return;

      if (mode === 'replace') state.data.zmanimCalendar.entries = {};
      Object.assign(state.data.zmanimCalendar.entries, entries);

      if (errors.length) {
        status(`נטען עם ${errors.length} אזהרות`, 'error');
        console.warn('Zmanim CSV warnings:', errors);
      } else {
        status(`נטענו ${count} תאריכים — לחצו "שמירה ופרסום"`, 'success');
      }
      markDirty();
      updateZmCsvCount();
    };

    fileInp.addEventListener('change', (e) => {
      doImport(e.target.files[0], 'merge');
      e.target.value = ''; // allow re-selecting same file
    });

    qs('#zm-csv-replace').addEventListener('click', () => {
      const f = fileInp.files && fileInp.files[0];
      if (!f) {
        // Trigger file picker first, then replace
        fileInp.addEventListener('change', function once(e) {
          fileInp.removeEventListener('change', once);
          doImport(e.target.files[0], 'replace');
          e.target.value = '';
        }, { once: true });
        fileInp.click();
        return;
      }
      doImport(f, 'replace');
    });

    qs('#zm-csv-sample').addEventListener('click', () => {
      download('zmanim-calendar-template.csv', buildZmanimSample());
    });

    qs('#zm-csv-download').addEventListener('click', () => {
      const entries = state.data.zmanimCalendar.entries || {};
      if (!Object.keys(entries).length) {
        status('אין נתונים להורדה', 'error');
        return;
      }
      download('zmanim-calendar.csv', buildZmanimCsv(entries));
    });

    qs('#zm-csv-clear').addEventListener('click', () => {
      const n = Object.keys(state.data.zmanimCalendar.entries).length;
      if (!n) { status('הלוח השנתי כבר ריק'); return; }
      if (!confirm(`למחוק את כל ${n} התאריכים בלוח השנתי?`)) return;
      state.data.zmanimCalendar.entries = {};
      markDirty();
      updateZmCsvCount();
      status('הלוח השנתי נוקה — לחצו "שמירה ופרסום"');
    });

    updateZmCsvCount();
  }

  // ---------- Render all ----------
  function renderAll() {
    renderGeneral();
    renderDesign();
    renderHome();
    renderZmanim();
    renderRooms();
    renderMemorial();
    renderAnnouncements();
    renderSpecial();
    renderTachanun();
    renderDedications();
    renderShiurim();
    renderTexts();
    renderContact();
    renderShabbatot();
    renderNeeds();
    renderMembers();
    updateZmCsvCount();
    if (qs('#sc-editor')) renderScreens();
    renderBoxText();
    renderGraphics();
    renderPlaylist();
  }

  // מכווץ את ה-iframe (1920×1080) לרוחב שהמכל בפועל מאפשר.
  // נקרא בטעינה, בשינוי גודל חלון ובמעבר ללשונית העיצוב — הרוחב הוא 0
  // כל עוד הלשונית מוסתרת, ואז אין מה לחשב.
  function scalePreview() {
    const ratio = ASPECT_RATIO[qs('#pv-aspect')?.value || '16:9'] || 16 / 9;
    for (const sel of ['#design-preview', '#wz-preview']) {
      const pv = qs(sel);
      const box = pv && pv.parentElement;
      if (!box) continue;
      if (sel === '#design-preview') box.style.aspectRatio = `${ratio}`;
      const w = box.clientWidth;
      if (!w) continue;
      // ה-iframe מרונדר ברוחב וירטואלי קבוע, והגובה נגזר מהיחס שנבחר,
      // כך שהצג נראה בדיוק כמו על המסך האמיתי.
      const r = sel === '#design-preview' ? ratio : (ASPECT_RATIO[state.data.screens?.aspect] || 16 / 9);
      if (sel === '#wz-preview') box.style.aspectRatio = `${r}`;
      const vw = 1920;
      const vh = Math.round(vw / r);
      pv.style.width = vw + 'px';
      pv.style.height = vh + 'px';
      pv.style.transform = `scale(${w / vw})`;
    }
  }

  // התצוגה המקדימה מציגה את היחס האמיתי של המסך בבית הכנסת
  const ASPECT_RATIO = { '16:9': 16/9, '16:10': 16/10, '4:3': 4/3, '21:9': 21/9, '9:16': 9/16, '3:4': 3/4 };

  function setupPreviewAspect() {
    const sel = qs('#pv-aspect');
    if (!sel) return;
    sel.addEventListener('change', scalePreview);
  }

  // ================= עורך המסכים =================

  const GRID = { cols: 24, rows: 18 };

  const BLOCK_TYPES = Object.fromEntries(P.BLOCKS.map(b => [b.type, b.name]));
  const BLOCK_DESC = Object.fromEntries(P.BLOCKS.map(b => [b.type, b.desc]));

  // סוגים שאפשר להוסיף רק פעם אחת למסך — הם עוטפים אלמנט יחיד בדף
  const SINGLE_USE = new Set(P.BLOCKS.filter(b => b.single).map(b => b.type));

  const ASPECTS = ['16:9', '16:10', '4:3', '21:9', '9:16', '3:4'];

  function defaultScreens() {
    return {
      enabled: false,
      aspect: '16:9',
      screens: [{
        id: 'main', name: 'מסך ראשי', seconds: 20,
        blocks: [
          { id: 'b-header', type: 'header',        x: 0,  y: 0,  w: 24, h: 3 },
          { id: 'b-zmanim', type: 'zmanim',        x: 16, y: 3,  w: 8,  h: 11 },
          { id: 'b-tef',    type: 'tefillot',      x: 8,  y: 3,  w: 8,  h: 11 },
          { id: 'b-mem',    type: 'memorial',      x: 0,  y: 3,  w: 8,  h: 11 },
          { id: 'b-ment',   type: 'mentions',      x: 0,  y: 14, w: 24, h: 1 },
          { id: 'b-ann',    type: 'announcements', x: 0,  y: 15, w: 24, h: 2 },
          { id: 'b-up',     type: 'upcoming',      x: 0,  y: 17, w: 24, h: 1 },
        ],
      }],
    };
  }

  let scActive = 0;      // המסך שנערך כרגע
  let scSelected = null; // מזהה הקובייה הנבחרת

  const scData = () => state.data.screens;
  const scScreen = () => scData().screens[scActive];

  function renderScreens() {
    const wrap = qs('#sc-editor');
    if (!wrap) return;
    const data = scData();

    qs('#sc-enabled').checked = !!data.enabled;
    qs('#sc-aspect').value = data.aspect || '16:9';
    qs('#sc-canvas-wrap').style.setProperty('--sc-aspect', (data.aspect || '16:9').replace(':', ' / '));

    // לשוניות המסכים
    const tabs = qs('#sc-tabs');
    tabs.innerHTML = '';
    data.screens.forEach((s, i) => {
      tabs.appendChild(el('button', {
        class: `sc-tab${i === scActive ? ' active' : ''}`,
        title: screenHasWhen(s) ? 'למסך הזה יש תזמון' : '',
        onclick: () => { scActive = i; scSelected = null; renderScreens(); },
      }, `${s.name || `מסך ${i + 1}`}${screenHasWhen(s) ? ' ⏱' : ''}`));
    });
    tabs.appendChild(el('button', {
      class: 'sc-tab', title: 'הוספת מסך',
      onclick: addScreen,
    }, '+ מסך'));

    const screen = scScreen();
    qs('#sc-name').value = screen.name || '';
    qs('#sc-seconds').value = screen.seconds || 20;
    qs('#sc-del').disabled = data.screens.length <= 1;
    renderScreenWhen(screen);

    renderTemplates();
    renderPalette();
    renderCanvas();
    renderBlockProps();
    pushScreensPreview();
  }

  // ---------- מתי המסך מוצג ----------
  const screenHasWhen = (s) => !!(
    (Array.isArray(s?.days) && s.days.length && s.days.length < 7) ||
    s?.from || s?.to || s?.fromTime || s?.toTime);

  function renderScreenWhen(screen) {
    const box = qs('#sc-when');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(el('b', {}, 'מתי להציג:'));

    // ימים — ריק או כל השבעה = תמיד
    const active = Array.isArray(screen.days) ? screen.days.map(Number).filter(d => d >= 0 && d <= 6) : [];
    const days = el('div', { class: 'tm-days' });
    dowLabels().forEach((label, d) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = active.length === 0 || active.includes(d);
      const lab = el('label', { class: cb.checked ? 'on' : '' }, cb, label);
      cb.addEventListener('change', () => {
        let list = active.length ? [...active] : [0, 1, 2, 3, 4, 5, 6];
        list = cb.checked ? [...new Set([...list, d])] : list.filter(x => x !== d);
        if (list.length === 7 || !list.length) delete screen.days; else screen.days = list.sort();
        markDirty(); renderScreens();
      });
      days.appendChild(lab);
    });
    box.appendChild(days);

    const field = (label, key, type) => {
      const inp = el('input', { type });
      inp.value = screen[key] || '';
      inp.addEventListener('change', () => {
        if (inp.value) screen[key] = inp.value; else delete screen[key];
        markDirty(); renderScreens();
      });
      return el('label', {}, label, inp);
    };
    box.appendChild(field('מתאריך', 'from', 'date'));
    box.appendChild(field('עד תאריך', 'to', 'date'));
    box.appendChild(field('משעה', 'fromTime', 'time'));
    box.appendChild(field('עד שעה', 'toTime', 'time'));

    if (screenHasWhen(screen)) {
      box.appendChild(el('button', {
        class: 'btn btn-ghost btn-sm sc-clear', type: 'button',
        onclick: () => {
          for (const k of ['days', 'from', 'to', 'fromTime', 'toTime']) delete screen[k];
          markDirty(); renderScreens();
        },
      }, 'הצגה תמיד'));
    }
    // שני משפטים בשני צמתים — כך כל אחד מהם מתורגם לבד
    box.appendChild(el('div', { class: 'sc-when-hint' },
      el('span', {}, 'ריק = תמיד. למשל: רק שבת — מסמנים "ש" בלבד; שבוע מסוים — ממלאים מתאריך ועד תאריך.'), ' ',
      el('span', {}, 'היום מתחלף בשקיעה, כך ש"שבת" כולל את ליל שבת. אם אף מסך לא מתוזמן לעכשיו, מוצגים המסכים שבלי תזמון.')));
  }

  // תבניות מוכנות — סידור קוביות בלחיצה אחת (js/presets.js)
  function templateCard(t, active, onClick) {
    const thumb = el('div', { class: 'tpl-thumb', 'data-aspect': t.aspect || '16:9' });
    for (const b of t.blocks) {
      const i = el('i', { 'data-type': b.type });
      i.style.left = `${(b.x / GRID.cols) * 100}%`;
      i.style.top = `${(b.y / GRID.rows) * 100}%`;
      i.style.width = `${(b.w / GRID.cols) * 100}%`;
      i.style.height = `${(b.h / GRID.rows) * 100}%`;
      thumb.appendChild(i);
    }
    return el('button', { class: `tpl-card${active ? ' active' : ''}`, type: 'button', onclick: onClick },
      thumb, el('div', { class: 'tpl-name' }, t.name), el('div', { class: 'tpl-desc' }, t.desc));
  }

  function renderTemplates() {
    const grid = qs('#sc-templates');
    if (!grid) return;
    grid.innerHTML = '';
    for (const t of P.SCREEN_TEMPLATES) grid.appendChild(templateCard(t, false, () => applyTemplate(t)));
  }

  // מחיל תבנית על המסך הנוכחי ומדליק את מצב המסכים
  function applyTemplateSilent(t) {
    const data = scData();
    const s = scScreen();
    s.blocks = t.blocks.map(b => ({ ...b, id: `b-${b.type}-${Math.random().toString(36).slice(2, 7)}` }));
    if (t.aspect) data.aspect = t.aspect;
    data.enabled = true;
    scSelected = null;
    markDirty();
    if (qs('#sc-editor')) renderScreens();
    pushScreensPreview();
  }

  function applyTemplate(t) {
    const s = scScreen();
    if (s.blocks.length > 1 && !confirm(`להחליף את הפריסה של "${s.name}" בתבנית "${t.name}"?`)) return;
    applyTemplateSilent(t);
    status(`התבנית "${t.name}" הוחלה על "${s.name}"`, 'success');
  }

  function renderPalette() {
    const pal = qs('#sc-palette');
    const used = new Set(scScreen().blocks.map(b => b.type));
    pal.innerHTML = '';
    for (const [type, label] of Object.entries(BLOCK_TYPES)) {
      pal.appendChild(el('button', {
        disabled: SINGLE_USE.has(type) && used.has(type) ? 'disabled' : null,
        onclick: () => addBlock(type), title: BLOCK_DESC[type] || '',
      }, el('span', {}, '+ ', el('span', {}, label)), el('small', {}, BLOCK_DESC[type] || '')));
    }
  }

  function renderCanvas() {
    const canvas = qs('#sc-canvas');
    canvas.innerHTML = '';
    for (const b of scScreen().blocks) {
      const div = el('div', {
        class: `sc-block${b.id === scSelected ? ' selected' : ''}`,
        'data-id': b.id, 'data-type': b.type,
      });
      div.style.left   = `${(b.x / GRID.cols) * 100}%`;
      div.style.top    = `${(b.y / GRID.rows) * 100}%`;
      div.style.width  = `${(b.w / GRID.cols) * 100}%`;
      div.style.height = `${(b.h / GRID.rows) * 100}%`;
      if (typeof b.opacity === 'number') div.style.opacity = String(Math.max(0.15, b.opacity));
      div.appendChild(el('span', { class: 'sc-label' },
        BLOCK_TYPES[b.type] || b.type,
        el('span', { class: 'sc-size', dir: 'ltr' }, `${b.w}×${b.h}`)));
      div.appendChild(el('div', { class: 'sc-handle' }));
      canvas.appendChild(div);
    }
    bindDrag();
  }

  // גרירה ושינוי גודל בעכבר ובמגע. הצמדה לרשת 24×18.
  function bindDrag() {
    const canvas = qs('#sc-canvas');

    canvas.querySelectorAll('.sc-block').forEach(div => {
      div.addEventListener('pointerdown', (ev) => {
        const id = div.dataset.id;
        const block = scScreen().blocks.find(b => b.id === id);
        if (!block) return;

        scSelected = id;
        renderBlockProps();
        canvas.querySelectorAll('.sc-block').forEach(d => d.classList.toggle('selected', d === div));

        const resizing = ev.target.classList.contains('sc-handle');
        const rect = canvas.getBoundingClientRect();
        const cellW = rect.width / GRID.cols;
        const cellH = rect.height / GRID.rows;
        const start = { px: ev.clientX, py: ev.clientY, x: block.x, y: block.y, w: block.w, h: block.h };

        div.classList.add('dragging');
        div.setPointerCapture(ev.pointerId);
        ev.preventDefault();

        const onMove = (e) => {
          const dx = Math.round((e.clientX - start.px) / cellW);
          const dy = Math.round((e.clientY - start.py) / cellH);
          if (resizing) {
            // הידית יושבת על הפינה הימנית-תחתונה של הקובייה (inset-inline-start ב-RTL),
            // והקובייה מעוגנת בשמאל (style.left). לכן גרירה החוצה — ימינה ולמטה — מגדילה.
            block.w = Math.min(GRID.cols - block.x, Math.max(1, start.w + dx));
            block.h = Math.min(GRID.rows - block.y, Math.max(1, start.h + dy));
          } else {
            block.x = Math.min(GRID.cols - block.w, Math.max(0, start.x + dx));
            block.y = Math.min(GRID.rows - block.h, Math.max(0, start.y + dy));
          }
          div.style.left   = `${(block.x / GRID.cols) * 100}%`;
          div.style.top    = `${(block.y / GRID.rows) * 100}%`;
          div.style.width  = `${(block.w / GRID.cols) * 100}%`;
          div.style.height = `${(block.h / GRID.rows) * 100}%`;
          const size = div.querySelector('.sc-size');
          if (size) size.textContent = `${block.w}×${block.h}`;   // dir=ltr נקבע ברינדור
        };

        const onUp = () => {
          div.classList.remove('dragging');
          div.removeEventListener('pointermove', onMove);
          div.removeEventListener('pointerup', onUp);
          markDirty();
          renderBlockProps();
          pushScreensPreview();
        };

        div.addEventListener('pointermove', onMove);
        div.addEventListener('pointerup', onUp);
      });
    });
  }

  // קוביות שמציגות כותרת — הערך הוא כותרת ברירת המחדל בצג
  const BLOCK_DEFAULT_TITLE = {
    zmanim: 'זמני היום', tefillot: 'זמני תפילות', memorial: 'לעילוי נשמת',
    shabbat: 'שבת קודש', today: 'היום', learning: 'לימוד יומי',
    dedications: 'הקדשות וברכות', shiurim: 'שיעורים', weather: 'מזג אוויר',
    text: 'בלי כותרת', omer: 'בלי כותרת', countdown: 'בלי כותרת',
    clock: 'בלי כותרת', date: 'בלי כותרת',
    contact: 'פרטי בית הכנסת', needs: 'בקשות לתרומה', members: 'חברי בית הכנסת',
  };

  // קוביות שהתוכן שלהן נגלל כשהוא לא נכנס — updateAutoScroll ב-display.js
  const SCROLL_BLOCKS = new Set(['zmanim', 'tefillot', 'memorial', 'shabbat', 'today', 'learning',
    'dedications', 'shiurim', 'text', 'weather', 'contact', 'needs', 'members']);

  // מראות של קוביית השעון — הציור עצמו ב-display.js
  const CLOCK_FACES = {
    digital: [['plain', 'רגיל'], ['thin', 'דק'], ['seven', 'לד (שעון מעורר)'], ['flip', 'קלפים מתהפכים']],
    analog: [['classic', 'קלאסי (שנתות)'], ['numbers', 'ספרות'], ['roman', 'ספרות רומיות'], ['hebrew', 'אותיות עבריות'], ['minimal', 'מינימלי'], ['modern', 'מודרני (נקודות)']],
  };

  // גודל, גופן וגלילה של קובייה אחת. אותם פקדים גם בעורך המסכים וגם בלשונית "טקסט וגלילה"
  const SCROLL_NAMES = [['slower', 'איטית מאוד'], ['slow', 'איטית'], ['normal', 'רגילה'], ['fast', 'מהירה'], ['faster', 'מהירה מאוד'], ['off', 'בלי גלילה (התוכן נחתך)']];
  function blockTextControls(block, changed = () => {}) {
    const out = [];
    const touch = () => { markDirty(); pushScreensPreview(); changed(); };
    if (!['media', 'logo', 'graphic'].includes(block.type)) {
      const slider = (label, key) => {
        const pct = () => Math.round((block[key] || 1) * 100);
        const size = el('input', { type: 'range', min: '50', max: '200', step: '5', value: String(pct()) });
        const val = el('span', { class: 'range-val' }, `${pct()}%`);
        size.addEventListener('input', () => {
          const v = parseInt(size.value, 10) / 100;
          if (v === 1) delete block[key]; else block[key] = v;
          val.textContent = `${pct()}%`;
          touch();
        });
        out.push(el('label', { class: 'sc-prop' }, label, size, val));
      };
      slider('גודל הטקסט', 'scale');
      if (P.hasTitle(block.type)) slider(block.type === 'header' ? 'גודל שם בית הכנסת' : 'גודל הכותרת', 'titleScale');
    }
    for (const part of P.blockFonts(block.type)) {
      const none = part.id === 'all' ? 'לפי ברירת המחדל' : 'כמו שאר הקובייה';
      out.push(el('label', { class: 'sc-prop' }, part.name, fontSelect(none, block.fonts?.[part.id], (v) => {
        const fonts = { ...block.fonts };
        if (v) fonts[part.id] = v; else delete fonts[part.id];
        if (Object.keys(fonts).length) block.fonts = fonts; else delete block.fonts;
        touch();
      }, P.digitFontsOk(part.id, block.type))));
    }
    const ticker = block.type === 'announcements';
    if (SCROLL_BLOCKS.has(block.type) || ticker) {
      const sc = el('select', {}, el('option', { value: '' }, 'לפי ברירת המחדל'));
      const list = SCROLL_NAMES.filter(([v]) => !(ticker && v === 'off'));
      for (const [v, l] of list) sc.appendChild(el('option', { value: v }, l));
      sc.value = list.some(([v]) => v === block.scroll) ? block.scroll : '';
      sc.addEventListener('change', () => {
        if (sc.value) block.scroll = sc.value; else delete block.scroll;
        touch();
      });
      out.push(el('label', { class: 'sc-prop' }, ticker ? 'מהירות הפס' : 'מהירות הגלילה', sc));
    }
    return out;
  }

  // ---------- לשונית "טקסט וגלילה": קובייה מסוימת ----------
  const fontName = (id) => P.byId(P.FONTS, id)?.name || ownFonts().find(f => f.id === id)?.name || id;
  function blockTextSummary(b) {
    const out = [];
    if (b.scale) out.push(`טקסט ${Math.round(b.scale * 100)}%`);
    if (b.titleScale) out.push(`כותרת ${Math.round(b.titleScale * 100)}%`);
    for (const id of Object.values(b.fonts || {})) out.push(fontName(id));
    if (b.scroll) out.push(`גלילה ${SCROLL_NAMES.find(([v]) => v === b.scroll)?.[1] || ''}`);
    return out.join(' · ');
  }
  let _btOpen = null;
  function renderBoxText() {
    const host = qs('#bt-list');
    if (!host) return;
    const data = scData();
    qs('#bt-hint').textContent = data.enabled
      ? 'לחצו על קובייה כדי לשנות רק אותה. מה שלא שיניתם ממשיך לפי ברירות המחדל.'
      : 'כדי לשנות קובייה בנפרד צריך להפעיל את מצב המסכים, בלשונית "מסכים ופריסה". בפריסה הרגילה חלות ברירות המחדל לכל הלוח.';
    const tabs = qs('#bt-screens');
    tabs.innerHTML = '';
    host.innerHTML = '';
    if (!data.enabled) return;
    if (data.screens.length > 1) data.screens.forEach((s, i) => tabs.appendChild(el('button', {
      class: `sc-tab${i === scActive ? ' active' : ''}`, type: 'button',
      onclick: () => { scActive = i; _btOpen = null; renderBoxText(); pushScreensPreview(); },
    }, s.name || `מסך ${i + 1}`)));
    for (const b of scScreen().blocks) {
      if (!blockTextControls(b).length) continue;
      const sum = el('span', { class: 'small' });
      const reset = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
        delete b.scale; delete b.titleScale; delete b.fonts; delete b.scroll;
        markDirty(); pushScreensPreview(); renderBoxText();
      } }, 'חזרה לברירת המחדל');
      const show = () => {
        const text = blockTextSummary(b);
        sum.textContent = text || 'לפי ברירת המחדל';
        sum.classList.toggle('bt-changed', !!text);
        reset.disabled = !text;
      };
      show();
      const box = el('details', { class: 'entry-card bt-box' },
        el('summary', {}, el('strong', {}, (b.title || '').trim() || BLOCK_TYPES[b.type] || b.type), ' ', sum),
        el('div', { class: 'bt-controls' }, ...blockTextControls(b, show), reset));
      box.open = _btOpen === b.id;
      box.addEventListener('toggle', () => { if (box.open) _btOpen = b.id; else if (_btOpen === b.id) _btOpen = null; });
      host.appendChild(box);
    }
  }

  // ---------- גרפיקות חופשיות ----------
  function renderGraphics() {
    const host = qs('#graphics-list');
    if (!host) return;
    host.innerHTML = '';
    const list = state.data.graphics.entries;
    if (!list.length) host.appendChild(el('div', { class: 'empty-state' }, 'אין גרפיקות.'));
    for (const g of list) {
      const frame = el('iframe', { class: 'graphic-preview', sandbox: '', title: g.name || 'גרפיקה' });
      const vars = { '--bg': '#0e1320', '--bg-card': '#1a2140', '--text': '#f5f5f5', '--text-dim': '#b6b9c5', '--accent': '#d4af37', '--accent-2': '#8ab4f8', '--border': '#ffffff22' };
      let t = 0;
      const draw = () => { clearTimeout(t); t = setTimeout(() => { frame.srcdoc = P.graphicDoc(g, null, vars); pushScreensPreview(); }, 300); };
      const area = (key, label) => {
        const ta = el('textarea', { dir: 'ltr', spellcheck: 'false' });
        ta.value = g[key] || '';
        ta.addEventListener('input', () => { g[key] = ta.value; markDirty(); draw(); });
        return fieldOf(label, ta);
      };
      host.appendChild(el('div', { class: 'entry-card' },
        cardHead(g.name || '(ללא שם)', () => {
          if (!confirm(`למחוק את הגרפיקה "${g.name || ''}"?`)) return;
          state.data.graphics.entries = list.filter(x => x !== g);
          for (const s of scData().screens) s.blocks = s.blocks.filter(b => b.graphicId !== g.id);
          markDirty(); renderGraphics(); pushScreensPreview();
        }),
        frame,
        el('details', {}, el('summary', { class: 'small' }, 'עריכת הקוד'),
          fieldOf('שם', inputFor(g, 'name')), area('html', 'HTML'), area('css', 'CSS'))));
      draw();
    }
  }

  // ---------- עוזרי AI ----------
  async function renderAssistants() {
    const tokens = qs('#ai-tokens'), hist = qs('#ai-history');
    if (!tokens) return;
    let res;
    try { res = await Api.assistants(); } catch (e) { tokens.textContent = e.message; return; }
    const when = (t) => new Date(t).toLocaleString(isEn() ? 'en-US' : 'he-IL', { dateStyle: 'short', timeStyle: 'short' });
    tokens.innerHTML = '';
    if (!res.tokens.length) tokens.appendChild(el('div', { class: 'empty-state' }, 'אין עוזרים מחוברים.'));
    for (const t of res.tokens) {
      tokens.appendChild(el('div', { class: 'tm-entry ai-row' }, el('strong', {}, t.name),
        el('span', { class: 'small' }, t.last_used ? `שימוש אחרון: ${when(t.last_used)}` : 'עוד לא היה בשימוש'),
        el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: async () => {
          if (!confirm(`לנתק את "${t.name}"? הוא לא יוכל יותר לערוך את הלוח.`)) return;
          try { await Api.disconnectAssistant(t.id); await renderAssistants(); } catch (e) { status(e.message, 'error'); }
        } }, 'ניתוק')));
    }
    hist.innerHTML = '';
    if (!res.history.length) hist.appendChild(el('div', { class: 'empty-state' }, 'עדיין לא נעשו שינויים.'));
    for (const h of res.history) {
      hist.appendChild(el('div', { class: 'tm-entry ai-row' }, el('span', {}, h.summary || h.section),
        el('span', { class: 'small' }, `${h.who} · ${when(h.created_at)}`),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
          if (state.dirty) { status('יש שינויים שלא נשמרו. שמרו אותם לפני השחזור', 'error'); return; }
          if (!confirm(`לשחזר את המצב שלפני "${h.summary || h.section}"?`)) return;
          try { await Api.restoreChange(h.id); location.reload(); } catch (e) { status(e.message, 'error'); }
        } }, 'שחזור')));
    }
  }
  function showNewAssistant(res) {
    const box = qs('#ai-new');
    box.hidden = false;
    box.innerHTML = '';
    const line = (label, value) => el('div', { class: 'field' }, el('label', {}, label),
      el('div', { class: 'display-url' }, el('code', { dir: 'ltr', class: 'ai-code' }, value),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => { await copyText(value); status('הועתק', 'success'); } }, 'העתקה')));
    box.appendChild(el('div', { class: 'entry-card' },
      el('strong', {}, 'החיבור מוכן. העתיקו עכשיו — הקוד לא יוצג שוב.'),
      line('כתובת לחיבור (Claude, ChatGPT ורוב הכלים: הוספת מחבר / Connector)', res.urlWithToken),
      line('Claude Code — פקודה בטרמינל', `claude mcp add --transport http shulboard ${res.url} --header "Authorization: Bearer ${res.token}"`),
      el('p', { class: 'small' }, 'מי שמחזיק בכתובת הזאת יכול לערוך את הלוח. אל תשלחו אותה לאחרים. אם היא נחשפה, נתקו את החיבור וצרו חדש. שינוי סיסמת בית הכנסת מנתק את כל העוזרים.')));
  }
  function bindAssistants() {
    qsa('[data-tt]').forEach(b => b.addEventListener('click', () => {
      qsa('[data-tt]').forEach(x => x.classList.toggle('active', x === b));
      qs('#tt-board').hidden = b.dataset.tt !== 'board';
      qs('#tt-box').hidden = b.dataset.tt !== 'box';
    }));
    qs('#ai-create')?.addEventListener('click', async () => {
      const input = qs('#ai-name'), msg = qs('#ai-msg'), btn = qs('#ai-create');
      msg.textContent = '';
      btn.disabled = true;
      try {
        showNewAssistant(await Api.connectAssistant(input.value));
        input.value = '';
        await renderAssistants();
      } catch (e) { msg.textContent = e.message; } finally { btn.disabled = false; }
    });
    qs('#add-graphic-btn')?.addEventListener('click', () => {
      state.data.graphics.entries.push({ id: `g-${Date.now().toString(36)}`, name: 'גרפיקה חדשה', html: '<div class="box">{{parasha}}</div>', css: '.box{height:100vh;display:grid;place-items:center;font-size:12vmin;font-weight:900;color:var(--accent)}' });
      markDirty(); renderGraphics();
    });
    for (const key of ['titleScale', 'headerScale']) {
      qs(`#d-${key}`)?.addEventListener('input', (e) => {
        design()[key] = parseInt(e.target.value, 10) / 100;
        qs(`#d-${key}-val`).textContent = `${e.target.value}%`;
        markDirty(); pushDesignPreview();
      });
    }
    for (const key of ['scroll', 'tickerSpeed']) {
      qs(`#d-${key}`)?.addEventListener('change', (e) => { design()[key] = e.target.value; markDirty(); pushDesignPreview(); });
    }
  }

  // ---------- מייל לקהילה ----------
  let _mail = null, _mailChanging = false;

  // ביציאה: בית הכנסת הבא שנכנס באותו דפדפן לא יראה את התיבה, הכתובות והטיוטה של הקודם
  function resetMail() {
    if (!qs('#mail-form')) return;
    _mail = null; _mailChanging = false;
    delete qs('#mail-recipients').dataset.edited;
    for (const id of ['email', 'host', 'username', 'password', 'from', 'recipients', 'subject', 'text']) qs(`#mail-${id}`).value = '';
    for (const id of ['connect', 'box', 'recipients', 'send']) qs(`#mail-${id}-msg`).textContent = '';
    for (const id of ['off', 'connect', 'box', 'send']) qs(`#mail-${id}`).hidden = true;
  }

  async function renderMail() {
    const show = (id, on) => { qs(id).hidden = !on; };
    if (!_mail) {
      try { _mail = await Api.mail(); } catch (e) { qs('#mail-off-text').textContent = e.message; show('#mail-off', true); return; }
    }
    const c = _mail.connection;
    show('#mail-off', !_mail.available);
    qs('#mail-off-text').textContent = _mail.available ? '' : 'שליחת מייל לא זמינה כרגע.';
    show('#mail-connect', _mail.available && (!c || _mailChanging));
    show('#mail-cancel-btn', !!c);
    show('#mail-box', !!c && !_mailChanging);
    show('#mail-send', !!c && !_mailChanging);
    const from = qs('#mail-from');
    if (!from.value) from.value = c?.fromName || state.data.config.synagogueName || '';
    if (!c) return;
    qs('#mail-address').textContent = c.email;
    const when = (t) => new Date(t).toLocaleString(isEn() ? 'en-US' : 'he-IL', { dateStyle: 'short', timeStyle: 'short' });
    qs('#mail-last').textContent = c.lastSent ? `נשלח לאחרונה: ${when(c.lastSent)}` : 'עוד לא נשלח מכאן מייל';
    const box = qs('#mail-recipients');
    if (!box.dataset.edited) box.value = c.recipients.join('\n');
    if (!qs('#mail-text').value) fillShabbatMail();
  }

  // הזמנים מחושבים בצג עצמו (display.js), ולכן נשאלים ממנו: iframe נסתר עם הלוח השמור
  function shabbatMailText() {
    return new Promise((resolve, reject) => {
      const frame = el('iframe', { title: 'זמני השבת', tabindex: '-1', 'aria-hidden': 'true', class: 'mail-frame', src: `/s/${state.me.shul.slug}` });
      const done = (fn, v) => { clearInterval(ask); clearTimeout(limit); window.removeEventListener('message', got); frame.remove(); fn(v); };
      const got = (e) => {
        if (e.origin !== location.origin || e.source !== frame.contentWindow || e.data?.type !== 'SHABBAT_TEXT' || !e.data.ready) return;
        done(resolve, e.data);
      };
      const ask = setInterval(() => frame.contentWindow?.postMessage({ type: 'GET_SHABBAT_TEXT' }, location.origin), 300);
      const limit = setTimeout(() => done(reject, new Error('לא הצלחנו לקרוא את הזמנים מהלוח. נסו שוב')), 20000);
      window.addEventListener('message', got);
      document.body.appendChild(frame);
    });
  }

  async function fillShabbatMail() {
    const btn = qs('#mail-fill-btn'), msg = qs('#mail-send-msg');
    if (btn.disabled) return;
    btn.disabled = true;
    msg.textContent = 'קוראים את הזמנים מהלוח…';
    try {
      const { subject, text } = await shabbatMailText();
      qs('#mail-subject').value = subject;
      qs('#mail-text').value = text;
      msg.textContent = '';
    } catch (e) { msg.textContent = e.message; } finally { btn.disabled = false; }
  }

  function bindMail() {
    // בזמן פריסה דפדפן יכול לקבל לרגע דף ישן עם סקריפט חדש; לשונית חסרה לא תפיל את הניהול
    if (!qs('#mail-form')) return;
    const run = (btnSel, msgSel, busy, fn) => async (e) => {
      e?.preventDefault?.();
      const btn = qs(btnSel), msg = qs(msgSel);
      if (btn.disabled) return;
      btn.disabled = true; msg.textContent = busy;
      try { msg.textContent = (await fn()) || ''; } catch (err) { msg.textContent = err.message; } finally { btn.disabled = false; }
    };
    const boxEdited = (on) => { if (on) qs('#mail-recipients').dataset.edited = '1'; else delete qs('#mail-recipients').dataset.edited; };

    qs('#mail-provider').addEventListener('change', (e) => {
      const other = e.target.value === 'other';
      qs('#mail-other').hidden = !other;
      qs('#mail-gmail-help').hidden = other;
      qs('#mail-host').required = other;
    });
    qs('#mail-form').addEventListener('submit', run('#mail-connect-btn', '#mail-connect-msg', 'מתחברים לתיבה…', async () => {
      const v = (id) => qs(id).value;
      const res = await Api.connectMail({
        provider: v('#mail-provider'), email: v('#mail-email').trim(), password: v('#mail-password'), fromName: v('#mail-from'),
        host: v('#mail-host'), port: v('#mail-port'), username: v('#mail-username'),
      });
      qs('#mail-password').value = '';
      _mail.connection = res.connection; _mailChanging = false;
      await renderMail();
      qs('#mail-box-msg').textContent = 'התיבה מחוברת. כדאי לשלוח מייל ניסיון.';
      window.scrollTo({ top: 0 });
    }));
    qs('#mail-change-btn').addEventListener('click', () => { _mailChanging = true; renderMail(); });
    qs('#mail-cancel-btn').addEventListener('click', () => { _mailChanging = false; qs('#mail-password').value = ''; renderMail(); });
    qs('#mail-test-btn').addEventListener('click', run('#mail-test-btn', '#mail-box-msg', 'שולחים…', async () => {
      await Api.sendMail({ test: true });
      return 'מייל הניסיון נשלח. בדקו שהוא הגיע לתיבה.';
    }));
    qs('#mail-disconnect-btn').addEventListener('click', async () => {
      if (!confirm('לנתק את תיבת המייל? הסיסמה והכתובות יימחקו מהמערכת.')) return;
      await run('#mail-disconnect-btn', '#mail-box-msg', '', async () => {
        await Api.disconnectMail();
        _mail.connection = null; boxEdited(false);
        await renderMail();
      })();
    });
    qs('#mail-recipients').addEventListener('input', () => boxEdited(true));
    const saveRecipients = async () => {
      const res = await Api.mailRecipients(qs('#mail-recipients').value.split(/[\s,;]+/).filter(Boolean));
      _mail.connection.recipients = res.recipients;
      boxEdited(false);
      await renderMail();
    };
    qs('#mail-recipients-btn').addEventListener('click', run('#mail-recipients-btn', '#mail-recipients-msg', 'שומרים…', async () => { await saveRecipients(); return 'נשמר'; }));
    qs('#mail-fill-btn').addEventListener('click', () => {
      if (qs('#mail-text').value && !confirm('למלא מחדש מהלוח? מה ששיניתם בהודעה יימחק.')) return;
      fillShabbatMail();
    });
    qs('#mail-send-btn').addEventListener('click', async () => {
      // הכתובות שעל המסך הן אלה שאליהן שולחים, גם אם שכחו ללחוץ "שמירה"
      if (qs('#mail-recipients').dataset.edited) {
        try { await saveRecipients(); } catch (e) { qs('#mail-send-msg').textContent = e.message; return; }
      }
      const to = _mail.connection.recipients;
      if (!to.length) { qs('#mail-send-msg').textContent = 'הוסיפו כתובת אחת לפחות ושמרו אותה'; return; }
      if (!confirm(`לשלוח את ההודעה אל ${to.join(', ')}?`)) return;
      await run('#mail-send-btn', '#mail-send-msg', 'שולחים…', async () => {
        const res = await Api.sendMail({ subject: qs('#mail-subject').value, text: qs('#mail-text').value });
        _mail.connection.lastSent = Date.now();
        await renderMail();
        return res.failed.length ? `נשלח אל ${res.sent.join(', ')}. לא נשלח אל ${res.failed.map(f => `${f.to} (${f.error})`).join(', ')}` : 'ההודעה נשלחה';
      })();
    });
  }

  function renderBlockProps() {
    const box = qs('#sc-props');
    const block = scScreen().blocks.find(b => b.id === scSelected);
    if (!block) {
      box.innerHTML = '<div class="sc-hint">בחרו קובייה בלוח כדי לערוך אותה. גוררים כדי להזיז, ומושכים את הריבוע הכחול כדי לשנות גודל.</div>';
      return;
    }
    box.innerHTML = '';
    box.appendChild(el('strong', {}, BLOCK_TYPES[block.type] || block.type));

    const num = (label, key, min, max) => {
      const inp = el('input', { type: 'number', min: String(min), max: String(max), value: String(block[key]) });
      inp.addEventListener('input', () => {
        const v = Math.max(min, Math.min(max, parseInt(inp.value, 10) || min));
        block[key] = v;
        markDirty(); renderCanvas(); pushScreensPreview();
      });
      return el('label', { class: 'sc-prop' }, label, inp);
    };
    box.appendChild(num('משמאל', 'x', 0, GRID.cols - 1));
    box.appendChild(num('מלמעלה', 'y', 0, GRID.rows - 1));
    box.appendChild(num('רוחב', 'w', 1, GRID.cols));
    box.appendChild(num('גובה', 'h', 1, GRID.rows));

    const op = el('input', {
      type: 'range', min: '20', max: '100', step: '5',
      value: String(Math.round((block.opacity ?? 1) * 100)),
    });
    op.addEventListener('input', () => {
      block.opacity = parseInt(op.value, 10) / 100;
      markDirty(); renderCanvas(); pushScreensPreview();
    });
    box.appendChild(el('label', { class: 'sc-prop' }, 'שקיפות', op));

    const float = el('input', { type: 'checkbox' });
    float.checked = !!block.floating;
    float.addEventListener('change', () => {
      block.floating = float.checked;
      markDirty(); pushScreensPreview();
    });
    box.appendChild(el('label', { class: 'sc-prop' }, 'צף מעל השאר', float));

    if (BLOCK_DEFAULT_TITLE[block.type] !== undefined) {
      const t = el('input', { type: 'text', placeholder: BLOCK_DEFAULT_TITLE[block.type] });
      t.value = typeof block.title === 'string' ? block.title : '';
      t.addEventListener('input', () => {
        const v = t.value.trim();
        if (v) block.title = t.value; else delete block.title;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'כותרת', t));
    }

    for (const c of blockTextControls(block)) box.appendChild(c);

    if (block.type === 'shabbat') {
      const fixed = el('input', { type: 'checkbox' });
      fixed.checked = block.fixedParasha !== false;
      fixed.addEventListener('change', () => {
        if (fixed.checked) delete block.fixedParasha; else block.fixedParasha = false;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'שם השבת והפרשה קבועים למעלה', fixed));

      const rows = el('select', {});
      [['', 'שורות פשוטות'], ['zmanim', 'כמו זמני היום (לפי סגנון הלוח)']]
        .forEach(([v, l]) => rows.appendChild(el('option', { value: v }, l)));
      rows.value = block.rows === 'zmanim' ? 'zmanim' : '';
      rows.addEventListener('change', () => {
        if (rows.value) block.rows = rows.value; else delete block.rows;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'עיצוב השורות', rows));

      const next = el('select', {});
      [['', 'לפי ההגדרה הכללית'], ['on', 'מודגשת'], ['off', 'בלי הדגשה']]
        .forEach(([v, l]) => next.appendChild(el('option', { value: v }, l)));
      next.value = ['on', 'off'].includes(block.next) ? block.next : '';
      next.addEventListener('change', () => {
        if (next.value) block.next = next.value; else delete block.next;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'התפילה הבאה', next));
      box.appendChild(el('div', { class: 'sc-hint' }, 'בשישי ובשבת התפילה הקרובה מודגשת עם "בעוד X דק׳", ומה שעבר מעומעם.'));
    }

    if (block.type === 'countdown') {
      const big = el('select', {});
      [['', 'הספירה לאחור'], ['time', 'שעת התפילה']].forEach(([v, l]) => big.appendChild(el('option', { value: v }, l)));
      big.value = block.big === 'time' ? 'time' : '';
      big.addEventListener('change', () => {
        if (big.value) block.big = big.value; else delete block.big;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'מה מוצג בגדול', big));
      box.appendChild(el('div', { class: 'sc-hint' }, 'השני מופיע מתחתיו, קטן יותר.'));
    }

    if (block.type === 'clock') {
      const analog = block.variant === 'analog';
      const v = el('select', {});
      v.appendChild(el('option', { value: 'digital' }, 'דיגיטלי'));
      v.appendChild(el('option', { value: 'analog' }, 'אנלוגי (מחוגים)'));
      v.value = analog ? 'analog' : 'digital';
      v.addEventListener('change', () => {
        block.variant = v.value; delete block.face;
        markDirty(); renderBlockProps(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'סוג שעון', v));

      const faces = analog ? CLOCK_FACES.analog : CLOCK_FACES.digital;
      const f = el('select', {});
      for (const [k, label] of faces) f.appendChild(el('option', { value: k }, label));
      f.value = faces.some(([k]) => k === block.face) ? block.face : faces[0][0];
      f.addEventListener('change', () => { block.face = f.value; markDirty(); pushScreensPreview(); });
      box.appendChild(el('label', { class: 'sc-prop' }, 'מראה', f));

      const sec = el('input', { type: 'checkbox' });
      sec.checked = block.seconds !== false;
      sec.addEventListener('change', () => { block.seconds = sec.checked; markDirty(); pushScreensPreview(); });
      box.appendChild(el('label', { class: 'sc-prop' }, analog ? 'מחוג שניות' : 'שניות', sec));

      if (!analog) {
        const dt = el('input', { type: 'checkbox' });
        dt.checked = !!block.showDate;
        dt.addEventListener('change', () => { block.showDate = dt.checked; markDirty(); pushScreensPreview(); });
        box.appendChild(el('label', { class: 'sc-prop' }, 'תאריך עברי מתחת', dt));
      }
    }

    if (block.type === 'media') {
      const fit = el('select', {});
      [['', 'לפי הגדרת חלון המודעות'], ['contain', 'כל המודעה נכנסת ללוח (בלי חיתוך)'], ['cover', 'ממלא את הלוח (עם חיתוך)']]
        .forEach(([v, l]) => fit.appendChild(el('option', { value: v }, l)));
      fit.value = block.fit === 'contain' || block.fit === 'cover' ? block.fit : '';
      fit.addEventListener('change', () => {
        if (fit.value) block.fit = fit.value; else delete block.fit;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'התאמה', fit));

      const page = el('select', {});
      [['portrait', 'לאורך (A4)'], ['landscape', 'לרוחב'], ['square', 'ריבועי'], ['fill', 'מותח לכל הלוח']]
        .forEach(([v, l]) => page.appendChild(el('option', { value: v }, l)));
      page.value = ['portrait', 'landscape', 'square', 'fill'].includes(block.page) ? block.page : 'portrait';
      page.addEventListener('change', () => { block.page = page.value; markDirty(); pushScreensPreview(); });
      box.appendChild(el('label', { class: 'sc-prop' }, 'צורת דף PDF', page));
      box.appendChild(el('div', { class: 'sc-hint' }, 'קובצי PDF מוצגים בשלמותם לפי צורת הדף שנבחרה. תמונות מותאמות לפי "התאמה".'));
    }

    if (block.type === 'graphic') {
      const g = el('select', {}, el('option', { value: '' }, '— בחרו גרפיקה —'));
      for (const x of state.data.graphics.entries) g.appendChild(el('option', { value: x.id }, x.name || x.id));
      g.value = block.graphicId || '';
      g.addEventListener('change', () => { block.graphicId = g.value; markDirty(); pushScreensPreview(); });
      box.appendChild(el('label', { class: 'sc-prop' }, 'גרפיקה', g));
      box.appendChild(el('div', { class: 'sc-hint' }, 'גרפיקות יוצרים בלשונית "עוזר AI".'));
    }

    if (block.type === 'header') {
      const clock = el('input', { type: 'checkbox' });
      clock.checked = block.showClock !== false;
      clock.addEventListener('change', () => {
        if (clock.checked) delete block.showClock; else block.showClock = false;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'שעון', clock));

      const sub = el('input', { type: 'checkbox' });
      sub.checked = block.showSub !== false;
      sub.addEventListener('change', () => {
        if (sub.checked) delete block.showSub; else block.showSub = false;
        markDirty(); pushScreensPreview();
      });
      box.appendChild(el('label', { class: 'sc-prop' }, 'תאריך, פרשה ושורת היום', sub));
      box.appendChild(el('div', { class: 'sc-hint' }, 'כיבוי שניהם משאיר את שם בית הכנסת בלבד — נוח כשיש קוביית שעון נפרדת.'));
    }

    box.appendChild(el('button', {
      class: 'btn btn-ghost btn-sm btn-danger',
      onclick: () => {
        const s = scScreen();
        s.blocks = s.blocks.filter(b => b.id !== block.id);
        scSelected = null;
        markDirty(); renderScreens();
      },
    }, 'הסרת הקובייה'));
  }

  function addBlock(type) {
    const s = scScreen();
    const id = `b-${type}-${Math.random().toString(36).slice(2, 7)}`;
    s.blocks.push({ id, type, x: 6, y: 6, w: 8, h: 5 });
    scSelected = id;
    markDirty(); renderScreens();
  }

  // מסך חדש מתחיל מתבנית שנבחרה, ולא ריק — מסך עם כותרת בלבד נראה שבור עד שמסדרים
  // אותו. "מסך ריק" נשאר למי שרוצה לבנות מאפס.
  function addScreen() {
    openScreenPicker((t) => {
      const data = scData();
      data.screens.push({
        id: `s-${Math.random().toString(36).slice(2, 7)}`,
        name: t ? t.name : `מסך ${data.screens.length + 1}`,
        seconds: 20,
        blocks: t ? starterBlocks(t)
          : [{ id: `b-h-${Math.random().toString(36).slice(2, 6)}`, type: 'header', x: 0, y: 0, w: 24, h: 3 }],
      });
      if (t?.aspect && data.screens.length === 1) data.aspect = t.aspect;
      scActive = data.screens.length - 1;
      scSelected = null;
      markDirty(); renderScreens();
      status(t ? `נוסף מסך "${t.name}" — אפשר לגרור ולשנות` : 'נוסף מסך ריק — הוסיפו קוביות מהרשימה', 'success');
    });
  }

  // חלון בחירה: תבניות המסך בצבעי המראה הנוכחי, מסודרות כך שאלה שמתאימות ליחס המסך קודם
  function openScreenPicker(onPick) {
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const sw = (P.byId(P.THEMES, design().theme) || P.THEMES[0]).swatch;
    const vertical = ['9:16', '3:4'].includes(scData().aspect);
    const fits = (t) => (t.aspect === '9:16') === vertical;
    const grid = el('div', { class: 'tpl-grid' });
    const empty = el('button', { class: 'tpl-card', type: 'button', onclick: () => { close(); onPick(null); } },
      el('div', { class: 'tpl-thumb tpl-empty' }, '+'),
      el('div', { class: 'tpl-name' }, 'מסך ריק'), el('div', { class: 'tpl-desc' }, 'כותרת בלבד, ואת השאר מוסיפים מהרשימה'));
    for (const t of [...P.SCREEN_TEMPLATES.filter(fits), ...P.SCREEN_TEMPLATES.filter(t => !fits(t))]) {
      grid.appendChild(templateCard(t, false, () => { close(); onPick(t); }));
    }
    grid.appendChild(empty);
    const overlay = el('div', { class: 'sb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'מסך חדש',
      onclick: (e) => { if (e.target === overlay) close(); } },
      el('div', { class: 'sb-modal-box' },
        el('div', { class: 'sb-modal-head' },
          el('h2', {}, 'מסך חדש — במה מתחילים?'),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: close, 'aria-label': 'סגירה' }, '✕')),
        el('p', { class: 'small' }, 'בחרו סידור מוכן. המסך מקבל את המראה שכבר בחרתם, ואחר כך אפשר לגרור ולשנות.'),
        grid));
    overlay.style.setProperty('--p-bg', sw.bg);
    overlay.style.setProperty('--p-accent', sw.accent);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey);
    overlay.querySelector('.tpl-card')?.focus();
  }

  // דוחף את מצב העריכה לתצוגה המקדימה בלי לשמור
  function pushScreensPreview() {
    // גם לתצוגה המקדימה של האשף — בלי זה התבנית שנבחרה בשלב 4 לא נראתה שם
    for (const sel of ['#design-preview', '#wz-preview']) {
      const iframe = qs(sel);
      if (!iframe || !iframe.contentWindow) continue;
      iframe.contentWindow.postMessage({
        type: 'PREVIEW_SCREENS',
        screens: state.data.screens,
        graphics: state.data.graphics.entries,
        mediaPlaylist: state.data.mediaPlaylist,
        screenIndex: scActive,
      }, location.origin);
    }
  }

  function setupScreens() {
    if (!qs('#sc-editor')) return;

    qs('#sc-enabled').addEventListener('change', (e) => {
      scData().enabled = e.target.checked;
      markDirty(); pushScreensPreview();
    });
    qs('#sc-aspect').addEventListener('change', (e) => {
      scData().aspect = e.target.value;
      markDirty(); renderScreens();
    });
    qs('#sc-name').addEventListener('input', (e) => {
      scScreen().name = e.target.value;
      markDirty();
    });
    qs('#sc-seconds').addEventListener('input', (e) => {
      scScreen().seconds = Math.max(3, parseInt(e.target.value, 10) || 20);
      markDirty();
    });
    qs('#sc-del').addEventListener('click', () => {
      const data = scData();
      if (data.screens.length <= 1) return;
      if (!confirm(`למחוק את "${scScreen().name}"?`)) return;
      data.screens.splice(scActive, 1);
      scActive = 0; scSelected = null;
      markDirty(); renderScreens();
    });
  }

  // ---------- מדיה ----------
  const fmtSize = (n) =>
    n < 1024 ? `${n} B`
    : n < 1048576 ? `${(n / 1024).toFixed(0)} KB`
    : `${(n / 1048576).toFixed(1)} MB`;

  async function renderMedia() {
    const wrap = qs('#media-list');
    if (!wrap) return;
    const res = await Api.listMedia();
    state.media = res.items || [];

    const bar = qs('#media-quota');
    if (bar) {
      const pct = Math.min(100, Math.round((res.quota.used / res.quota.limit) * 100));
      bar.textContent = `${fmtSize(res.quota.used)} מתוך ${fmtSize(res.quota.limit)} (${pct}%)`;
    }

    wrap.innerHTML = '';
    renderLogoPicker();
    renderBgGrid();
    // הגופנים שהועלו ידועים רק עכשיו — הרשימות שכבר צוירו מתעדכנות
    renderFontRow('#d-font-row');
    renderOwnFonts();
    renderFontParts('#d-font-parts');
    if (scSelected) renderBlockProps();
    if (qs('#wizard-view').style.display !== 'none' && wzStep === 3) renderBgGrid('#wz-bg-grid', wzFillLook);
    const files = state.media.filter(m => m.kind !== 'font');   // הגופנים מנוהלים ב"מראה הצג"
    if (!files.length) {
      wrap.appendChild(el('p', { class: 'desc' }, 'עדיין לא הועלו קבצים.'));
      return;
    }

    for (const item of files) {
      const preview = item.kind === 'image'
        ? el('img', { src: item.url, alt: item.filename, class: 'media-thumb' })
        : el('div', { class: 'media-thumb media-thumb-doc' }, 'PDF');

      const isBg = (state.data.config.design?.backgroundImage || '') === item.url;
      const inMp = inPlaylist(item.url);

      wrap.appendChild(el('div', { class: 'media-item' },
        preview,
        el('div', { class: 'media-meta' },
          el('strong', {}, item.filename),
          el('span', { class: 'desc' },
            `${fmtSize(item.size)} · ${new Date(item.created_at).toLocaleDateString('he-IL')} · ${item.created_by || ''}`),
          el('div', { class: 'media-actions' },
            el('a', { class: 'btn btn-ghost btn-sm', href: item.url, target: '_blank' }, 'פתיחה'),
            el('button', {
              class: 'btn btn-ghost btn-sm',
              onclick: () => togglePlaylist(item),
            }, inMp ? 'הסרה מחלון המודעות' : 'הוספה לחלון המודעות'),
            item.kind === 'image'
              ? el('button', {
                  class: 'btn btn-ghost btn-sm',
                  onclick: () => {
                    state.data.config.design = state.data.config.design || {};
                    state.data.config.design.backgroundImage = isBg ? '' : item.url;
                    markDirty();
                    renderDesign();
                    pushDesignPreview();
                    renderMedia();
                    status(isBg ? 'הוסר רקע הצג' : 'הוגדר כרקע הצג — לחצו "שמירה ופרסום"', 'success');
                  },
                }, isBg ? 'הסרה מרקע הצג' : 'הגדרה כרקע הצג')
              : null,
            el('button', {
              class: 'btn btn-ghost btn-sm btn-danger',
              onclick: async () => {
                if (!confirm(`למחוק את "${item.filename}"?`)) return;
                try {
                  await Api.deleteMedia(item.id);
                  status('נמחק', 'success');
                  renderMedia();
                } catch (e) { status(e.message, 'error'); }
              },
            }, 'מחיקה'),
          ),
        ),
      ));
    }
  }

  // ---------- חלון המודעות + לוגו ----------
  const inPlaylist = (url) =>
    (state.data.mediaPlaylist.entries || []).some(e => e.url === url);

  function togglePlaylist(item) {
    const list = state.data.mediaPlaylist.entries;
    const i = list.findIndex(e => e.url === item.url);
    if (i >= 0) list.splice(i, 1);
    else list.push({ url: item.url, kind: item.kind, name: item.filename });
    markDirty();
    renderPlaylist();
    renderMedia();
  }

  function renderPlaylist() {
    const box = qs('#mp-list');
    if (!box) return;
    const mp = state.data.mediaPlaylist;
    const secs = qs('#mp-seconds'), fit = qs('#mp-fit');
    if (secs) secs.value = mp.seconds || 12;
    if (fit) fit.value = mp.fit || 'contain';

    box.innerHTML = '';
    if (!mp.entries.length) {
      box.appendChild(el('div', { class: 'sc-hint' },
        'עדיין לא נבחרו מודעות. סמנו קבצים ברשימה שלמטה.'));
      return;
    }
    mp.entries.forEach((e, i) => {
      box.appendChild(el('div', { class: 'mp-row' },
        el('span', {}, `${i + 1}. ${e.name || e.url} ${e.kind === 'pdf' ? '(PDF)' : ''}`),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          onclick: () => {
            if (i === 0) return;
            const [x] = mp.entries.splice(i, 1);
            mp.entries.splice(i - 1, 0, x);
            markDirty(); renderPlaylist();
          },
        }, '↑'),
        el('button', {
          class: 'btn btn-ghost btn-sm btn-danger',
          onclick: () => { mp.entries.splice(i, 1); markDirty(); renderPlaylist(); renderMedia(); },
        }, 'הסרה'),
      ));
    });
  }

  function setupPlaylist() {
    const secs = qs('#mp-seconds'), fit = qs('#mp-fit');
    if (secs) secs.addEventListener('input', () => {
      state.data.mediaPlaylist.seconds = Math.max(3, parseInt(secs.value, 10) || 12);
      markDirty();
    });
    if (fit) fit.addEventListener('change', () => {
      state.data.mediaPlaylist.fit = fit.value;
      markDirty();
    });
  }

  function renderLogoPicker() {
    const sel = qs('#d-logo');
    if (!sel) return;
    const current = state.data.config.design?.logo?.url || '';
    sel.innerHTML = '';
    sel.appendChild(el('option', { value: '' }, '— ללא לוגו —'));
    state.media.filter(m => m.kind === 'image').forEach(m => {
      sel.appendChild(el('option', { value: m.url }, m.filename));
    });
    sel.value = current;
    if (!sel.dataset.bound) {
      sel.dataset.bound = '1';
      sel.addEventListener('change', () => {
        state.data.config.design.logo = { url: sel.value };
        markDirty();
        pushDesignPreview();
      });
    }
  }

  function setupMedia() {
    const input = qs('#media-file');
    if (!input) return;
    const prog = qs('#media-progress');

    input.addEventListener('change', async () => {
      const files = [...input.files];
      input.value = '';
      for (const file of files) {
        try {
          prog.textContent = `מעלה את ${file.name}… 0%`;
          await Api.uploadMedia(file, p => { prog.textContent = `מעלה את ${file.name}… ${p}%`; });
          prog.textContent = '';
          status(`${file.name} הועלה`, 'success');
        } catch (e) {
          prog.textContent = '';
          status(`${file.name}: ${e.message}`, 'error');
        }
      }
      renderMedia();
    });
  }

  // ---------- Boot ----------
  document.addEventListener('DOMContentLoaded', () => {
    // שפת הפאנל היא העדפה של הגבאי בדפדפן הזה, ולא הגדרה של בית הכנסת: גבאי
    // אחד יכול לנהל באנגלית בזמן שהצג בבית הכנסת נשאר עברי. שפת הצג עצמה
    // נשמרת ב-config.display.lang, בלשונית "מראה הצג".
    // ההחלפה טוענת מחדש, ו-beforeunload ישאל לפני ששינוי שלא נשמר הולך לאיבוד.
    window.SB_I18N?.boot();

    // מילוי מוקדם של טופס הכניסה (בלי סיסמה)
    qs('#login-slug').value = new URLSearchParams(location.search).get('shul')
      || localStorage.getItem(LS_SLUG) || '';
    qs('#login-gabbai').value = localStorage.getItem(LS_GABBAI) || '';

    initGoogle();

    // אם כבר יש סשן פעיל — נכנסים ישר, בלי להקליד שוב
    enterApp().catch(() => {});

    qs('#login-btn').addEventListener('click', handleLogin);
    qs('#login-password').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleLogin();
    });

    qs('#logout-btn').addEventListener('click', logout);
    qs('#demo-reset')?.addEventListener('click', () => { Api.demoReset(); location.reload(); });
    qs('#save-all-btn').addEventListener('click', saveAll);
    qs('#save-float-btn').addEventListener('click', saveAll);

    qs('#add-room-btn').addEventListener('click', () => {
      const next = state.data.rooms.rooms.length + 1;
      const room = normalizeRoom({
        id: `room-${next}`,
        name: `חדר ${next}`,
      });
      state.data.rooms.rooms.push(room);
      markDirty(); renderRooms();
    });

    qs('#add-mem-btn').addEventListener('click', () => {
      state.data.memorial.entries.push({ name: '', hebrewDay: 0, hebrewMonth: '', notes: '' });
      markDirty(); renderMemorial();
    });
    qs('#add-ann-btn').addEventListener('click', () => {
      state.data.announcements.entries.push({ text: '', startDate: '', endDate: '' });
      markDirty(); renderAnnouncements();
    });
    qs('#add-tach-btn').addEventListener('click', () => {
      tachanunCfg().extra.push({ label: '', hebrewDay: 0, hebrewMonth: '' });
      markDirty(); renderTachanun();
    });

    qs('#add-sp-btn').addEventListener('click', () => {
      state.data.specialTimes.entries.push({
        id: String(Math.random()).slice(2),
        name: '',
        dateType: 'hebrew',
        date: '',
        hebrewDay: 0,
        hebrewMonth: '',
        times: [{ roomId: '', label: 'שחרית', time: '' }],
      });
      markDirty(); renderSpecial();
    });

    setupMedia();
    qs('#d-font-file')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      await uploadFont(file);
    });

    qs('#add-ded-btn').addEventListener('click', () => {
      state.data.dedications.entries.push({ type: 'neshama', text: '', from: '', startDate: '', endDate: '' });
      markDirty(); renderDedications();
    });
    qs('#add-shiur-btn').addEventListener('click', () => {
      state.data.shiurim.entries.push({ title: '', lecturer: '', days: [], time: '', place: '' });
      markDirty(); renderShiurim();
    });
    qs('#add-text-btn').addEventListener('click', () => {
      state.data.texts.entries.push({ title: '', body: '' });
      markDirty(); renderTexts();
    });

    bindGeneral();
    bindZmanimMethod();
    bindVisibleSun();
    bindDesign();
    bindFeatures();
    bindCommunity();
    bindAssistants();
    bindMail();
    setupWizard();
    setupTour();
    setupTabs();
    setupCSV();
    setupScreens();
    setupPlaylist();
    setupPreviewAspect();

    window.addEventListener('beforeunload', (e) => {
      if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
    });
  });
})();
