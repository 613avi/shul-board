// קטלוג העיצוב של ShulBoard — משותף לממשק הניהול ולאשף ההקמה.
// כל "מראה" (preset) הוא צירוף מוכן של ערכת צבע, סגנון, פריסה וגופן,
// כך שגבאי בוחר כרטיס אחד ומקבל צג גמור. הכוונון העדין נשאר זמין למי שרוצה.

window.SB_PRESETS = (() => {
  // ---------- ערכות צבע (data-theme) ----------
  // swatch משמש לציור הכרטיסים בגלריה; הערכים האמיתיים יושבים ב-css/board.css.
  const THEMES = [
    { id: 'stone',     name: 'אבן ירושלמית', swatch: { bg: '#8a7550', card: 'rgba(30,18,6,.55)', text: '#fff8ec', accent: '#ffd27a' } },
    { id: 'dark',      name: 'כהה קלאסי',    swatch: { bg: '#0e1320', card: 'rgba(255,255,255,.06)', text: '#f5f5f5', accent: '#d4af37' } },
    { id: 'midnight',  name: 'חצות',          swatch: { bg: '#070b18', card: 'rgba(255,255,255,.05)', text: '#eef2ff', accent: '#f2c94c' } },
    { id: 'blue',      name: 'כחול עמוק',     swatch: { bg: '#0a192f', card: 'rgba(255,255,255,.06)', text: '#e6f1ff', accent: '#64ffda' } },
    { id: 'emerald',   name: 'ירוק אזמרגד',   swatch: { bg: '#062b22', card: 'rgba(255,255,255,.06)', text: '#eefbf5', accent: '#e9c46a' } },
    { id: 'burgundy',  name: 'בורדו',          swatch: { bg: '#3a0d14', card: 'rgba(0,0,0,.28)', text: '#fff3f0', accent: '#f4c542' } },
    { id: 'wood',      name: 'עץ',             swatch: { bg: '#4b3017', card: 'rgba(0,0,0,.4)', text: '#fdf5e6', accent: '#ffd700' } },
    { id: 'carved',    name: 'עץ מגולף',       swatch: { bg: '#2d1a0a', card: 'rgba(0,0,0,.5)', text: '#f4e4c1', accent: '#ffcf5b' } },
    { id: 'slate',     name: 'אפור מודרני',    swatch: { bg: '#1f2430', card: 'rgba(255,255,255,.07)', text: '#f1f3f8', accent: '#7dd3fc' } },
    { id: 'parchment', name: 'קלף עתיק',       swatch: { bg: '#efe0c0', card: 'rgba(60,30,10,.09)', text: '#3a2511', accent: '#8b0000' } },
    { id: 'marble',    name: 'שיש',            swatch: { bg: '#e8e8e8', card: 'rgba(255,255,255,.8)', text: '#2f4f4f', accent: '#8b0000' } },
    { id: 'sand',      name: 'חול',            swatch: { bg: '#f3e9d6', card: 'rgba(120,80,30,.08)', text: '#3f2d18', accent: '#a0561f' } },
    { id: 'ivory',     name: 'שנהב',           swatch: { bg: '#faf5e8', card: 'rgba(255,253,247,.85)', text: '#46372a', accent: '#a37e45' } },
    { id: 'sky',       name: 'תכלת',           swatch: { bg: '#e9f3fb', card: 'rgba(255,255,255,.75)', text: '#12314a', accent: '#1b6ca8' } },
    { id: 'light',     name: 'בהיר ונקי',      swatch: { bg: '#f5f5f5', card: 'rgba(0,0,0,.04)', text: '#1a2140', accent: '#b8860b' } },
    { id: 'royal',     name: 'סגול מלכותי',    swatch: { bg: '#1d1033', card: 'rgba(255,255,255,.07)', text: '#f3eeff', accent: '#f0c75e' } },
    { id: 'ocean',     name: 'ים',             swatch: { bg: '#062a3a', card: 'rgba(255,255,255,.07)', text: '#e8f6fb', accent: '#ffd166' } },
    { id: 'charcoal',  name: 'פחם',            swatch: { bg: '#111214', card: 'rgba(255,255,255,.06)', text: '#fafafa', accent: '#ffffff' } },
    { id: 'olive',     name: 'זית',            swatch: { bg: '#eef0e3', card: 'rgba(60,80,30,.08)', text: '#24301a', accent: '#5c7a2a' } },
    { id: 'sunset',    name: 'שקיעה',          swatch: { bg: '#2b1620', card: 'rgba(0,0,0,.3)', text: '#fff1e6', accent: '#ff9f43' } },
    { id: 'onyx',      name: 'אוניקס',         swatch: { bg: '#07090f', card: 'rgba(255,255,255,.035)', text: '#f4efe4', accent: '#d9b46a' } },
  ];

  // ---------- סגנון האלמנטים (data-style) ----------
  const STYLES = [
    { id: 'traditional', name: 'מסורתי מפואר', desc: 'עיטורים, כתרים ומסגרת מגולפת' },
    { id: 'classic',     name: 'קלאסי',        desc: 'כרטיסים עם מסגרת עדינה' },
    { id: 'modern',      name: 'מודרני',       desc: 'פינות עגולות וצל רך' },
    { id: 'minimalist',  name: 'מינימליסטי',   desc: 'בלי רקעים, רק קו מודגש' },
    { id: 'ornate',      name: 'מעוטר',        desc: 'מסגרת כפולה וכותרות במרכז' },
    { id: 'glass',       name: 'זכוכית',       desc: 'לוחות שקופים עם טשטוש רקע' },
    { id: 'bold',        name: 'נועז',         desc: 'כותרות גדולות, פס עבה, ניגודיות גבוהה' },
    { id: 'pearl',       name: 'פנינה',        desc: 'מסגרת זהב דקה, זוויות פינה ושורות על רקע בהיר' },
    { id: 'gilded',      name: 'מוזהב',        desc: 'קווי זהב דקים, ספרות גדולות ודקות, התפילה הבאה בזוהר' },
  ];

  // ---------- פריסת הצג הקלאסי (data-layout) ----------
  const LAYOUTS = [
    { id: '3col',          name: '3 עמודות',              desc: 'זמנים · תפילות · הנצחות' },
    { id: '2col',          name: 'תפילות במרכז',          desc: 'התפילות תופסות את רוב המסך' },
    { id: 'horizontal',    name: 'הנצחות ברוחב מלא',      desc: 'שתי עמודות למעלה, הנצחות למטה' },
    { id: 'sidebar-right', name: 'סרגל צד ימין',          desc: 'השעון והתאריך בצד' },
    { id: 'sidebar-left',  name: 'סרגל צד שמאל',          desc: 'השעון והתאריך בצד השני' },
    { id: 'stacked',       name: 'עמודה אחת',             desc: 'הלוחות זה מתחת לזה — למסך אנכי' },
  ];

  // ---------- גופנים (data-font) ----------
  const FONTS = [
    { id: 'classic', name: 'קלאסי',        desc: 'כותרות בכתב ספרים, טקסט נקי',  sample: "'Frank Ruhl Libre', serif" },
    { id: 'serif',   name: 'ספרותי',       desc: 'הכל בכתב ספרים',                sample: "'Frank Ruhl Libre', serif" },
    { id: 'david',   name: 'דוד',          desc: 'הגופן המוכר מהסידור',           sample: "'David Libre', serif" },
    { id: 'sans',    name: 'נקי',          desc: 'הכל בגופן מודרני וקריא',        sample: "'Assistant', sans-serif" },
    { id: 'heebo',   name: 'היבו',         desc: 'מודרני ועבה, קריא מרחוק',        sample: "'Heebo', sans-serif" },
    { id: 'rubik',   name: 'רוביק',        desc: 'עגול וידידותי',                 sample: "'Rubik', sans-serif" },
    { id: 'secular', name: 'סקולר',        desc: 'שלטים ולוחות — עבה ובולט',      sample: "'Secular One', sans-serif" },
    { id: 'alef',    name: 'אלף',          desc: 'קלאסי-מודרני, קריא מאוד',       sample: "'Alef', sans-serif" },
    { id: 'varela',  name: 'ורלה',         desc: 'רך ועגול',                      sample: "'Varela Round', sans-serif" },
    // more — לא מוצג באשף ההקמה, כדי שהבחירה שם תישאר קצרה
    // load — נטען מ-Google Fonts רק כשהגופן נבחר (וגם בניהול ובייצוא הלא מקוון)
    { id: 'notoserif', name: 'סידור', desc: 'סריף עברי מלא ומכובד, קריא גם מרחוק', sample: "'Noto Serif Hebrew', serif", load: 'family=Noto+Serif+Hebrew:wght@400;600;700;900' },
    { id: 'bellefair', name: 'בלפייר', desc: 'דק ואלגנטי, כמו הזמנה חגיגית', sample: "'Bellefair', serif", load: 'family=Bellefair' },
    { id: 'suez', name: 'סואץ', desc: 'סריף עבה ומרשים לשלט', sample: "'Suez One', serif", load: 'family=Suez+One' },
    { id: 'miriam', name: 'מרים', desc: 'מרים הקלאסי בגרסה נקייה', sample: "'Miriam Libre', sans-serif", load: 'family=Miriam+Libre:wght@400;700' },
    { id: 'plex', name: 'פלקס', desc: 'מודרני ומדויק, ספרות ברורות', sample: "'IBM Plex Sans Hebrew', sans-serif", load: 'family=IBM+Plex+Sans+Hebrew:wght@400;600;700' },
    { id: 'fredoka', name: 'פרדוקה', desc: 'עגול ועליז, לתלמוד תורה ולקהילה צעירה', sample: "'Fredoka', sans-serif", load: 'family=Fredoka:wght@400;600;700' },
    { id: 'elegant', name: 'אלגנטי',       desc: 'כותרות סריף וספרות נקיות — ללוח באנגלית', sample: "'Cormorant Garamond', serif",
      load: 'family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600;1,700&family=Inter:wght@200;300;400;500;600' },
    { id: 'notosans', name: 'נוטו', desc: 'נקי ומאוזן, מתאים לכל לוח', sample: "'Noto Sans Hebrew', sans-serif", load: 'family=Noto+Sans+Hebrew:wght@400;600;800', more: true },
    { id: 'opensans', name: 'אופן סאנס', desc: 'פתוח וברור, מוכר מהאינטרנט', sample: "'Open Sans', sans-serif", load: 'family=Open+Sans:wght@400;600;800', more: true },
    { id: 'googlesans', name: 'גוגל סאנס', desc: 'מודרני ורך', sample: "'Google Sans', sans-serif", load: 'family=Google+Sans:wght@400;700', more: true },
    { id: 'arimo', name: 'אריאל', desc: 'פשוט ומוכר, כמו אריאל', sample: "'Arimo', sans-serif", load: 'family=Arimo:wght@400;700', more: true },
    { id: 'tinos', name: 'טיימס', desc: 'כמו עיתון או מסמך רשמי', sample: "'Tinos', serif", load: 'family=Tinos:wght@400;700', more: true },
    { id: 'cardo', name: 'קארדו', desc: 'סריף עתיק, כמו דפוס ישן', sample: "'Cardo', serif", load: 'family=Cardo:wght@400;700', more: true },
    { id: 'libertinus', name: 'ליברטינוס', desc: 'סריף ספרותי ועדין', sample: "'Libertinus Serif', serif", load: 'family=Libertinus+Serif:wght@400;700', more: true },
    { id: 'bonanova', name: 'בונה נובה', desc: 'סריף קליגרפי ומעוצב', sample: "'Bona Nova', serif", load: 'family=Bona+Nova:wght@400;700', more: true },
    { id: 'rounded', name: 'עגול', desc: 'קווים עגולים ונקיים', sample: "'M PLUS Rounded 1c', sans-serif", load: 'family=M+PLUS+Rounded+1c:wght@400;700;800', more: true },
    { id: 'karantina', name: 'קרנטינה', desc: 'צר וגבוה, לכותרות גדולות', sample: "'Karantina', sans-serif", load: 'family=Karantina:wght@400;700', more: true },
    { id: 'handjet', name: 'נקודות', desc: 'כמו לוח אלקטרוני', sample: "'Handjet', sans-serif", load: 'family=Handjet:wght@400;700', more: true },
    { id: 'amatic', name: 'אמטיק', desc: 'כתב יד דק וגבוה', sample: "'Amatic SC', cursive", load: 'family=Amatic+SC:wght@400;700', more: true },
    { id: 'playpen', name: 'מחברת', desc: 'כתב יד ברור ונעים', sample: "'Playpen Sans Hebrew', cursive", load: 'family=Playpen+Sans+Hebrew:wght@400;700', more: true },
    { id: 'gveret', name: 'גברת לוין', desc: 'כתב יד עברי מחובר', sample: "'Gveret Levin', cursive", load: 'family=Gveret+Levin', more: true },
    { id: 'solitreo', name: 'סוליטראו', desc: 'כתב יד ספרדי מסורתי', sample: "'Solitreo', cursive", load: 'family=Solitreo', more: true },
    { id: 'rashi', name: 'כתב רש״י', desc: 'אותיות רש״י — לטקסט תורני', sample: "'Noto Rashi Hebrew', serif", load: 'family=Noto+Rashi+Hebrew:wght@400;700', more: true },
    // digits — ספרות ולטינית בלבד. מוצעים רק לשעון ולשעות; מילה בעברית נופלת ל-Heebo
    { id: 'bebas', name: 'בבאס', desc: 'גבוה ונקי', sample: "'Bebas Neue', 'Heebo', sans-serif", load: 'family=Bebas+Neue', more: true, digits: true },
    { id: 'oswald', name: 'אוסוולד', desc: 'צר ועבה', sample: "'Oswald', 'Heebo', sans-serif", load: 'family=Oswald:wght@400;700', more: true, digits: true },
    { id: 'anton', name: 'אנטון', desc: 'עבה ובולט מרחוק', sample: "'Anton', 'Heebo', sans-serif", load: 'family=Anton', more: true, digits: true },
    { id: 'bigshoulders', name: 'כתפיים', desc: 'צר וגבוה מאוד', sample: "'Big Shoulders Display', 'Heebo', sans-serif", load: 'family=Big+Shoulders+Display:wght@400;700', more: true, digits: true },
    { id: 'montserrat', name: 'מונסראט', desc: 'מודרני ורחב', sample: "'Montserrat', 'Heebo', sans-serif", load: 'family=Montserrat:wght@400;700', more: true, digits: true },
    { id: 'rajdhani', name: 'ראג׳דהני', desc: 'מרובע ומודרני', sample: "'Rajdhani', 'Heebo', sans-serif", load: 'family=Rajdhani:wght@400;700', more: true, digits: true },
    { id: 'righteous', name: 'רייצ׳ס', desc: 'עגול בסגנון רטרו', sample: "'Righteous', 'Heebo', sans-serif", load: 'family=Righteous', more: true, digits: true },
    { id: 'poiret', name: 'פוארה', desc: 'דק ועדין מאוד', sample: "'Poiret One', 'Heebo', sans-serif", load: 'family=Poiret+One', more: true, digits: true },
    { id: 'cinzel', name: 'סינזל', desc: 'חרוט באבן, מכובד', sample: "'Cinzel', 'Heebo', sans-serif", load: 'family=Cinzel:wght@400;700', more: true, digits: true },
    { id: 'dmserif', name: 'סריף קלאסי', desc: 'סריף מעודן', sample: "'DM Serif Display', 'Heebo', sans-serif", load: 'family=DM+Serif+Display', more: true, digits: true },
    { id: 'abril', name: 'אבריל', desc: 'סריף עבה ומנוגד', sample: "'Abril Fatface', 'Heebo', sans-serif", load: 'family=Abril+Fatface', more: true, digits: true },
    { id: 'limelight', name: 'אור במה', desc: 'ארט דקו', sample: "'Limelight', 'Heebo', sans-serif", load: 'family=Limelight', more: true, digits: true },
    { id: 'orbitron', name: 'אורביטרון', desc: 'דיגיטלי עתידני', sample: "'Orbitron', 'Heebo', sans-serif", load: 'family=Orbitron:wght@700', more: true, digits: true },
    { id: 'oxanium', name: 'אוקסניום', desc: 'דיגיטלי מרובע', sample: "'Oxanium', 'Heebo', sans-serif", load: 'family=Oxanium:wght@400;700', more: true, digits: true },
    { id: 'audiowide', name: 'אודיוויד', desc: 'רחב, כמו לוח מחוונים', sample: "'Audiowide', 'Heebo', sans-serif", load: 'family=Audiowide', more: true, digits: true },
    { id: 'sharetech', name: 'טק', desc: 'דק, כמו מסך מכשיר', sample: "'Share Tech Mono', 'Heebo', sans-serif", load: 'family=Share+Tech+Mono', more: true, digits: true },
    { id: 'vt323', name: 'מסוף', desc: 'פיקסלים, כמו מחשב ישן', sample: "'VT323', 'Heebo', sans-serif", load: 'family=VT323', more: true, digits: true },
    { id: 'spacemono', name: 'ספייס', desc: 'רוחב אחיד, טכני', sample: "'Space Mono', 'Heebo', sans-serif", load: 'family=Space+Mono:wght@400;700', more: true, digits: true },
  ];

  // חלקים בצג שאפשר לתת להם גופן משלהם (config.design.fonts). ריק = הגופן הכללי.
  // אילו אלמנטים שייכים לכל חלק — ב-css/board.css, תחת data-font-<id>.
  const FONT_PARTS = [
    { id: 'titles', name: 'כותרות',      sample: 'זמני תפילות' },
    { id: 'times',  name: 'שעות התפילה והזמנים', sample: '06:30 · 19:45' },
    { id: 'clock',  name: 'שעון',        sample: '12:34' },
    { id: 'text',   name: 'טקסט והודעות', sample: 'לעילוי נשמת' },
    // parent — כשלא נבחר גופן, החלק נראה כמו החלק הזה (ואם גם הוא ריק — הגופן הכללי)
    { id: 'dedications', name: 'הקדשות וברכות', sample: 'לרפואת כל חולי ישראל', parent: 'text' },
    { id: 'shiurim',     name: 'שיעורים',       sample: '20:30 · שיעור בגמרא', parent: 'text' },
    { id: 'learning',    name: 'לימוד יומי',    sample: 'הדף היומי · ברכות ב׳', parent: 'text' },
  ];

  // ---------- מראות מוכנים ----------
  // בחירת מראה כותבת את השדות theme/style/layout/font/accent לתוך config.design.
  // accent ריק = צבע הערכה; ערך = דריסה.
  const DESIGN_PRESETS = [
    { id: 'jerusalem',   name: 'ירושלים',        desc: 'אבן ירושלמית עם עיטורים מסורתיים', theme: 'stone',     style: 'traditional', layout: '3col',       font: 'classic' },
    { id: 'gilded',      name: 'לילה מוזהב',     desc: 'שחור עמוק, קווי זהב דקים והתפילה הבאה בזוהר — מרשים במיוחד באנגלית', theme: 'onyx', style: 'gilded', layout: '3col', font: 'elegant' },
    { id: 'pearl',       name: 'פנינה',          desc: 'מסגרת זהב דקה על קלף בהיר — שקט ויוקרתי', theme: 'ivory',     style: 'pearl',       layout: '3col',       font: 'classic' },
    { id: 'classic',     name: 'קלאסי כהה',      desc: 'הלוח המוכר — כהה, זהב ונקי',        theme: 'dark',      style: 'classic',     layout: '3col',       font: 'classic' },
    { id: 'midnight',    name: 'חצות',           desc: 'כחול לילה עמוק וזהב חם',            theme: 'midnight',  style: 'modern',      layout: '3col',       font: 'classic' },
    { id: 'royal',       name: 'כחול מלכותי',    desc: 'כחול עמוק עם טורקיז',               theme: 'blue',      style: 'modern',      layout: '2col',       font: 'sans' },
    { id: 'parchment',   name: 'קלף עתיק',       desc: 'כמו דף מסידור ישן',                 theme: 'parchment', style: 'ornate',      layout: '3col',       font: 'serif' },
    { id: 'carved',      name: 'עץ מגולף',       desc: 'ארון קודש — עץ כהה ומסגרת זהב',     theme: 'carved',    style: 'traditional', layout: '3col',       font: 'classic' },
    { id: 'emerald',     name: 'אזמרגד',         desc: 'ירוק עמוק וזהב, חגיגי ורגוע',       theme: 'emerald',   style: 'classic',     layout: '3col',       font: 'classic' },
    { id: 'burgundy',    name: 'בורדו',          desc: 'אדום עמוק עם עיטורים',              theme: 'burgundy',  style: 'ornate',      layout: '3col',       font: 'david' },
    { id: 'marble',      name: 'שיש',            desc: 'בהיר ויוקרתי',                      theme: 'marble',    style: 'classic',     layout: '3col',       font: 'classic' },
    { id: 'sand',        name: 'חול',            desc: 'בהיר וחם, נעים לעין ביום',          theme: 'sand',      style: 'classic',     layout: 'horizontal', font: 'david' },
    { id: 'sky',         name: 'תכלת',           desc: 'בהיר ומודרני',                      theme: 'sky',       style: 'modern',      layout: '2col',       font: 'heebo' },
    { id: 'clean',       name: 'נקי',            desc: 'מינימלי, בלי מסגרות',               theme: 'light',     style: 'minimalist',  layout: '2col',       font: 'sans' },
    { id: 'slate',       name: 'אפור מודרני',    desc: 'אפור-כחול עם תכלת',                 theme: 'slate',     style: 'minimalist',  layout: 'sidebar-right', font: 'rubik' },
    { id: 'wood',        name: 'עץ חם',          desc: 'עץ חום וזהב',                       theme: 'wood',      style: 'classic',     layout: 'horizontal', font: 'classic' },
    { id: 'royal',       name: 'סגול מלכותי',    desc: 'סגול עמוק, זהב ולוחות זכוכית',     theme: 'royal',     style: 'glass',       layout: '3col',       font: 'heebo' },
    { id: 'ocean',       name: 'ים',             desc: 'כחול-ירוק עמוק עם צהוב חם',         theme: 'ocean',     style: 'modern',      layout: '2col',       font: 'rubik' },
    { id: 'charcoal',    name: 'פחם',            desc: 'שחור-לבן נועז, קריא מכל מרחק',      theme: 'charcoal',  style: 'bold',        layout: '3col',       font: 'secular' },
    { id: 'olive',       name: 'זית',            desc: 'בהיר וטבעי, ירוק זית',              theme: 'olive',     style: 'classic',     layout: 'horizontal', font: 'alef' },
    { id: 'sunset',      name: 'שקיעה',          desc: 'סגול-כתום חם עם זכוכית',            theme: 'sunset',    style: 'glass',       layout: '3col',       font: 'varela' },
    { id: 'stone-glass', name: 'אבן וזכוכית',    desc: 'אבן ירושלמית עם לוחות זכוכית',      theme: 'stone',     style: 'glass',       layout: '3col',       font: 'classic' },
  ];

  // ---------- תבניות למסכים (רשת 24×18) ----------
  // כל תבנית מחליפה את הקוביות של המסך הנוכחי בלחיצה אחת.
  const B = (type, x, y, w, h, extra = {}) => ({ type, x, y, w, h, ...extra });
  const SCREEN_TEMPLATES = [
    // ארבע תבניות שכל הקוביות בהן מתמלאות לבד — זמנים, שבת, תאריך, לימוד והזכרות — כך
    // שהן נראות גמורות גם בבית כנסת שנרשם עכשיו ועוד לא הזין הנצחות, הודעות או לוגו.
    // הלוחות המוכנים (STARTER_BOARDS) בנויים עליהן.
    {
      id: 'grand', name: 'לוח מלכותי', desc: 'שעון וכותרת למעלה, תפילות וזמנים בגדול — נראה גמור מהרגע הראשון',
      blocks: [
        B('clock', 0, 0, 5, 3, { variant: 'digital', face: 'plain', seconds: false, showDate: true }),
        B('header', 5, 0, 19, 3, { showClock: false }), B('tefillot', 12, 3, 12, 13), B('zmanim', 0, 3, 12, 13),
        B('mentions', 0, 16, 24, 1), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'shabbat-center', name: 'שבת במרכז', desc: 'זמנים, לוח שבת ותפילות בשלוש עמודות שוות',
      blocks: [
        B('header', 0, 0, 24, 3), B('tefillot', 16, 3, 8, 13), B('shabbat', 8, 3, 8, 13), B('zmanim', 0, 3, 8, 13),
        B('mentions', 0, 16, 24, 1), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'dashboard-auto', name: 'שעון ותאריך גדולים', desc: 'שעון אנלוגי גדול, שבת, לימוד יומי, זמנים ותפילות',
      blocks: [
        B('clock', 18, 0, 6, 4, { variant: 'analog', face: 'hebrew', seconds: true }), B('header', 0, 0, 18, 4, { showClock: false }),
        B('zmanim', 16, 4, 8, 12), B('tefillot', 8, 4, 8, 12), B('shabbat', 0, 4, 8, 6), B('learning', 0, 10, 8, 6),
        B('mentions', 0, 16, 24, 1), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'vertical-auto', name: 'אנכי מוכן', desc: 'למסך מסובב (9:16): שעון, כותרת, תפילות, זמנים ושבת',
      aspect: '9:16',
      blocks: [
        B('clock', 0, 0, 24, 2, { variant: 'digital', face: 'plain', seconds: false }), B('header', 0, 2, 24, 2, { showClock: false }),
        B('tefillot', 0, 4, 24, 5), B('zmanim', 0, 9, 24, 5), B('shabbat', 0, 14, 24, 3), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'ornate', name: 'לוח מוזהב', desc: 'שעון ולוגו משני צידי הכותרת, שני לוחות גדולים ופס הודעות — הכי יפה בסגנון "פנינה"',
      blocks: [
        B('clock', 0, 0, 5, 3, { variant: 'digital', face: 'plain', seconds: false, showDate: true }),
        B('header', 5, 0, 14, 3), B('logo', 19, 0, 5, 3),
        B('tefillot', 12, 3, 12, 11), B('shiurim', 0, 3, 12, 11),
        B('mentions', 0, 14, 24, 1), B('announcements', 0, 15, 24, 3),
      ],
    },
    {
      id: 'classic3', name: 'קלאסי — 3 עמודות', desc: 'זמנים, תפילות והנצחות זו לצד זו',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 16, 3, 8, 11), B('tefillot', 8, 3, 8, 11), B('memorial', 0, 3, 8, 11),
        B('mentions', 0, 14, 24, 1), B('announcements', 0, 15, 24, 2), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'tefillot-center', name: 'תפילות במרכז', desc: 'התפילות גדולות, זמני היום בצד',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 17, 3, 7, 12), B('tefillot', 5, 3, 12, 12), B('memorial', 0, 3, 5, 12),
        B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'with-media', name: 'עם חלון מודעות', desc: 'מודעות משמאל, זמנים ותפילות מימין',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 17, 3, 7, 12), B('tefillot', 10, 3, 7, 12), B('media', 0, 3, 10, 12),
        B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'media-full', name: 'מסך מודעות', desc: 'כותרת למעלה, מודעה על כל המסך — טוב כמסך שני',
      blocks: [
        B('header', 0, 0, 24, 3), B('media', 0, 3, 24, 13), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'zmanim-tefillot', name: 'זמנים ותפילות בלבד', desc: 'שני לוחות גדולים, בלי הנצחות',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 12, 3, 12, 13), B('tefillot', 0, 3, 12, 13),
        B('mentions', 0, 16, 24, 1), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'with-logo', name: 'עם לוגו', desc: 'לוגו בפינה, שאר הלוח קלאסי',
      blocks: [
        B('logo', 0, 0, 4, 3), B('header', 4, 0, 20, 3), B('zmanim', 16, 3, 8, 11), B('tefillot', 8, 3, 8, 11), B('memorial', 0, 3, 8, 11),
        B('mentions', 0, 14, 24, 1), B('announcements', 0, 15, 24, 2), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'vertical', name: 'מסך אנכי', desc: 'למסך מסובב (9:16) — הכל בעמודה אחת',
      aspect: '9:16',
      blocks: [
        B('header', 0, 0, 24, 2), B('zmanim', 0, 2, 24, 5), B('tefillot', 0, 7, 24, 6), B('memorial', 0, 13, 24, 3),
        B('announcements', 0, 16, 24, 1), B('upcoming', 0, 17, 24, 1),
      ],
    },
    {
      id: 'dashboard', name: 'לוח מחוונים', desc: 'שעון ותאריך גדולים, שבת, זמנים, תפילות, היום ולימוד יומי',
      blocks: [
        B('clock', 18, 0, 6, 4), B('date', 6, 0, 12, 4), B('logo', 0, 0, 6, 4),
        B('zmanim', 16, 4, 8, 10), B('tefillot', 8, 4, 8, 10), B('shabbat', 0, 4, 8, 5), B('learning', 0, 9, 8, 5),
        B('today', 0, 14, 24, 1), B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'shabbat-board', name: 'לוח שבת', desc: 'שבת במרכז: הדלקת נרות, צאת השבת, פרשה, תפילות',
      blocks: [
        B('header', 0, 0, 24, 3), B('shabbat', 8, 3, 8, 12), B('tefillot', 16, 3, 8, 12), B('zmanim', 0, 3, 8, 12),
        B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'community', name: 'לוח קהילה', desc: 'הקדשות וברכות, שיעורים והודעות לצד הזמנים',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 17, 3, 7, 12), B('tefillot', 10, 3, 7, 12),
        B('dedications', 0, 3, 10, 6), B('shiurim', 0, 9, 10, 6),
        B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'learning-board', name: 'לוח לימוד', desc: 'לימוד יומי וטקסט מתחלף (הלכה יומית) לצד הזמנים',
      blocks: [
        B('header', 0, 0, 24, 3), B('zmanim', 17, 3, 7, 12), B('tefillot', 10, 3, 7, 12),
        B('learning', 0, 3, 10, 5), B('text', 0, 8, 10, 7),
        B('today', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
    {
      id: 'vertical-full', name: 'מסך אנכי מלא', desc: 'שעון, שבת, זמנים, תפילות והקדשות בעמודה — 9:16',
      aspect: '9:16',
      blocks: [
        B('clock', 0, 0, 24, 2), B('date', 0, 2, 24, 1), B('zmanim', 0, 3, 24, 5), B('tefillot', 0, 8, 24, 4),
        B('shabbat', 0, 12, 24, 2), B('dedications', 0, 14, 24, 2), B('announcements', 0, 16, 24, 1), B('today', 0, 17, 24, 1),
      ],
    },
    {
      id: 'memorial-focus', name: 'הנצחות מודגשות', desc: 'לוח הנצחות גדול בצד',
      blocks: [
        B('header', 0, 0, 24, 3), B('memorial', 14, 3, 10, 12), B('tefillot', 7, 3, 7, 12), B('zmanim', 0, 3, 7, 12),
        B('mentions', 0, 15, 24, 1), B('announcements', 0, 16, 24, 2),
      ],
    },
  ];

  // ---------- לוחות מוכנים ----------
  // מראה + תבנית מסך, שנבחרו כך שהלוח נראה מעוצב וגמור כבר בכניסה הראשונה: רק קוביות
  // שמתמלאות לבד, וזמני התפילה מהאשף. בגלריה כל כרטיס הוא הצג האמיתי של בית הכנסת
  // בהקטנה, עם השם והזמנים שלו. בחירה כותבת את המראה (בלי לגעת בלוגו) ומסדרת את המסך הראשון.
  const STARTER_BOARDS = [
    { id: 'gilded',    name: 'לילה מוזהב',      desc: 'שחור עמוק וקווי זהב, שעון ותאריך בפינה',     preset: 'gilded',    template: 'grand' },
    { id: 'pearl',     name: 'פנינה ושבת',      desc: 'קלף בהיר במסגרת זהב, לוח שבת במרכז',        preset: 'pearl',     template: 'shabbat-center' },
    { id: 'jerusalem', name: 'אבן ירושלמית',    desc: 'מסורתי ומפואר, זמנים ותפילות בגדול',        preset: 'jerusalem', template: 'zmanim-tefillot' },
    { id: 'midnight',  name: 'חצות',            desc: 'כחול לילה, שעון אנלוגי בעברית ולימוד יומי', preset: 'midnight',  template: 'dashboard-auto' },
    { id: 'parchment', name: 'קלף עתיק',        desc: 'כמו דף מסידור ישן, שבת במרכז',             preset: 'parchment', template: 'shabbat-center' },
    { id: 'sky',       name: 'תכלת',            desc: 'בהיר, מודרני ונקי — קריא באולם מואר',       preset: 'sky',       template: 'dashboard-auto' },
    { id: 'emerald',   name: 'אזמרגד',          desc: 'ירוק עמוק וזהב, חגיגי ורגוע',              preset: 'emerald',   template: 'grand' },
    { id: 'vertical',  name: 'מסך אנכי',        desc: 'עץ מגולף, למסך מסובב (9:16)',              preset: 'carved',    template: 'vertical-auto' },
  ];

  // ---------- ערים נפוצות — לאשף ההקמה ----------
  // tz קובע גם את לוח החגים: Asia/Jerusalem = ארץ ישראל, כל השאר = חוץ לארץ.
  const IL = 'Asia/Jerusalem';
  const CITIES = [
    { name: 'ירושלים',    lat: 31.7683, lon: 35.2137, candle: 40, elev: 754, tz: IL },
    { name: 'תל אביב',    lat: 32.0853, lon: 34.7818, candle: 18, elev: 15, tz: IL },
    { name: 'חיפה',       lat: 32.7940, lon: 34.9896, candle: 30, elev: 101, tz: IL },
    { name: 'בני ברק',    lat: 32.0809, lon: 34.8338, candle: 18, elev: 51, tz: IL },
    { name: 'באר שבע',    lat: 31.2530, lon: 34.7915, candle: 18, elev: 285, tz: IL },
    { name: 'פתח תקווה',  lat: 32.0871, lon: 34.8878, candle: 18, elev: 60, tz: IL },
    { name: 'אשדוד',      lat: 31.8014, lon: 34.6435, candle: 18, elev: 27, tz: IL },
    { name: 'נתניה',      lat: 32.3215, lon: 34.8532, candle: 18, elev: 38, tz: IL },
    { name: 'מודיעין',    lat: 31.8969, lon: 35.0104, candle: 18, elev: 276, tz: IL },
    { name: 'בית שמש',    lat: 31.7470, lon: 34.9880, candle: 18, elev: 282, tz: IL },
    { name: 'צפת',        lat: 32.9646, lon: 35.4960, candle: 18, elev: 779, tz: IL },
    { name: 'אילת',       lat: 29.5577, lon: 34.9519, candle: 18, elev: 63, tz: IL },
    // חוץ לארץ
    { name: 'אנטוורפן',   lat: 51.2194, lon: 4.4025,    candle: 18, tz: 'Europe/Brussels' },
    { name: 'לונדון',     lat: 51.5705, lon: -0.0727,   candle: 18, tz: 'Europe/London' },
    { name: 'מנצ׳סטר',    lat: 53.5070, lon: -2.2470,   candle: 18, tz: 'Europe/London' },
    { name: 'גייטסהד',    lat: 54.9527, lon: -1.6036,   candle: 18, tz: 'Europe/London' },
    { name: 'פריז',       lat: 48.8566, lon: 2.3522,    candle: 18, tz: 'Europe/Paris' },
    { name: 'ציריך',      lat: 47.3769, lon: 8.5417,    candle: 18, tz: 'Europe/Zurich' },
    { name: 'ברוקלין',    lat: 40.6250, lon: -73.9600,  candle: 18, tz: 'America/New_York' },
    { name: 'לייקווד',    lat: 40.0821, lon: -74.2097,  candle: 18, tz: 'America/New_York' },
    { name: 'מונסי',      lat: 41.1112, lon: -74.0685,  candle: 18, tz: 'America/New_York' },
    { name: 'מיאמי',      lat: 25.7617, lon: -80.1918,  candle: 18, tz: 'America/New_York' },
    { name: 'שיקגו',      lat: 41.8781, lon: -87.6298,  candle: 18, tz: 'America/Chicago' },
    { name: 'לוס אנג׳לס', lat: 34.0522, lon: -118.2437, candle: 18, tz: 'America/Los_Angeles' },
    { name: 'טורונטו',    lat: 43.6532, lon: -79.3832,  candle: 18, tz: 'America/Toronto' },
    { name: 'מונטריאול',  lat: 45.5017, lon: -73.5673,  candle: 18, tz: 'America/Toronto' },
    { name: 'בואנוס איירס', lat: -34.6037, lon: -58.3816, candle: 18, tz: 'America/Argentina/Buenos_Aires' },
    { name: 'יוהנסבורג',  lat: -26.2041, lon: 28.0473,  candle: 18, tz: 'Africa/Johannesburg' },
    { name: 'מלבורן',     lat: -37.8136, lon: 144.9631, candle: 18, tz: 'Australia/Melbourne' },
  ];

  // ---------- מנהגי הערים מלוח עתים לבינה ----------
  // [lat, lon, דקות הדלקת נרות, רדיוס בק״מ, מעלות סוף הצום (בחו״ל)]. העיר הקרובה בתוך
  // הרדיוס שלה קובעת; בשאר המקומות 20 דקות בארץ ו-18 בחו״ל, וסוף צום בחו״ל ב-7.1°.
  const LUACH_CITIES = [
    [31.769, 35.216, 40, 9], [31.7, 35.117, 40, 3], [31.731, 34.993, 40, 4], [31.861, 35.169, 40, 3], [31.777, 35.299, 40, 4],
    [32.089, 34.887, 40, 5], [31.532, 35.122, 40, 3], // ירושלים, ביתר עילית, בית שמש, גבעת זאב, מעלה אדומים, פתח תקווה, קריית ארבע
    [31.314, 34.62, 30, 3], [32.106, 35.184, 30, 3], [32.813, 34.999, 30, 7], [32.794, 35.532, 30, 4], [32.91, 35.298, 30, 4],
    [31.951, 34.889, 30, 3], [31.932, 35.044, 30, 3], [31.423, 34.589, 30, 3], [32.609, 35.289, 30, 3], [32.965, 35.496, 30, 4],
    [33.212, 35.57, 30, 3], // אופקים, אריאל, חיפה, טבריה, כרמיאל, לוד, מודיעין עילית, נתיבות, עפולה, צפת, קריית שמונה
    [31.792, 34.65, 22, 5], [32.081, 34.834, 22, 3], [31.071, 35.033, 22, 4], [32.166, 34.825, 22, 4], [32.333, 34.859, 22, 5],
    [31.259, 35.213, 22, 4], [31.61, 34.764, 22, 4], [31.729, 34.746, 22, 3], [31.971, 34.789, 22, 5], [31.894, 34.812, 22, 4],
    [32.184, 34.874, 22, 3], [32.081, 34.781, 22, 6], // אשדוד, בני ברק, דימונה, הרצליה, נתניה, ערד, קריית גת, קריית מלאכי, ראשון לציון, רחובות, רעננה, תל אביב
    [52.374, 4.89, 30, 15], [51.509, -0.126, 15, 25, 7.1], // אמסטרדם, לונדון
    [40.082, -74.21, 18, 12, 7], // לייקווד (הצומות לפי האגרות משה)
  ];
  /** מנהג המקום לפי הלוח: { candle: דקות לפני השקיעה, fast: מעלות סוף הצום בחו״ל } */
  function luachCustom(lat, lon, israel) {
    let best = null, bd = Infinity;
    for (const [la, lo, mins, r, fast] of LUACH_CITIES) {
      const d = Math.hypot(la - lat, (lo - lon) * Math.cos(la * Math.PI / 180)) * 111.2;
      if (d <= r && d < bd) { best = { candle: mins, fast }; bd = d; }
    }
    return { candle: best ? best.candle : (israel ? 20 : 18), fast: (best && best.fast) || 7.1 };
  }

  // ---------- קוביות המסך ----------
  // single = עוטפת אלמנט יחיד בדף ולכן פעם אחת למסך; השאר נבנות מחדש בכל ציור.
  const BLOCKS = [
    { type: 'header',        name: 'כותרת ושעון',     desc: 'שם בית הכנסת, תאריך, פרשה ושעון', single: true },
    { type: 'zmanim',        name: 'זמני היום',       desc: 'הזמנים ההלכתיים שסימנתם', single: true },
    { type: 'tefillot',      name: 'זמני תפילות',     desc: 'המניינים של היום, עם הדגשת הבא', single: true },
    { type: 'memorial',      name: 'לעילוי נשמת',     desc: 'לוח ההנצחות, יארצייט מודגש', single: true },
    { type: 'mentions',      name: 'הזכרות בתפילה',   desc: 'משיב הרוח, יעלה ויבוא, תחנון, הלל', single: true },
    { type: 'announcements', name: 'הודעות רצות',     desc: 'פס ההודעות', single: true },
    { type: 'upcoming',      name: 'אירוע קרוב',      desc: 'החג הקרוב וספירת ימים', single: true },
    { type: 'media',         name: 'חלון מודעות',     desc: 'תמונות ו-PDF בסבב' },
    { type: 'logo',          name: 'לוגו',            desc: 'הלוגו שבחרתם' },
    { type: 'clock',         name: 'שעון גדול',       desc: 'דיגיטלי (רגיל, דק, לד, קלפים) או אנלוגי (שנתות, ספרות, רומי, עברי, מינימלי, מודרני)' },
    { type: 'date',          name: 'תאריך גדול',      desc: 'תאריך עברי, לועזי ופרשה' },
    { type: 'shabbat',       name: 'לוח שבת',         desc: 'הדלקת נרות, צאת השבת, פרשה' },
    { type: 'today',         name: 'היום',            desc: 'חגים, ראש חודש, צום, שבת מברכים ומולד' },
    { type: 'learning',      name: 'לימוד יומי',      desc: 'דף היומי, משנה יומית, רמב״ם ועוד' },
    { type: 'dedications',   name: 'הקדשות וברכות',   desc: 'לעילוי נשמת, לרפואה, מזל טוב — בסבב' },
    { type: 'shiurim',       name: 'שיעורים',         desc: 'השיעורים של היום והשבוע' },
    { type: 'text',          name: 'טקסט מתחלף',      desc: 'הלכה יומית, פסוק, דבר תורה' },
    { type: 'omer',          name: 'ספירת העומר',     desc: 'הספירה בגדול, בימי הספירה' },
    { type: 'weather',       name: 'מזג אוויר',       desc: 'טמפרטורה ותחזית (Open-Meteo)' },
    { type: 'countdown',     name: 'התפילה הבאה',     desc: 'ספירה לאחור למניין הקרוב' },
    { type: 'contact',       name: 'פרטי קשר',        desc: 'כתובת, קו הודעות, טלפון, מייל וקופות נדרים פלוס' },
    { type: 'needs',         name: 'בקשות לתרומה',    desc: 'מה חסר לבית הכנסת וכמה זה עולה' },
    { type: 'graphic',       name: 'גרפיקה חופשית',   desc: 'עיצוב שנוצר עם עוזר AI או בקוד HTML/SVG' },
    { type: 'members',       name: 'חברי בית הכנסת',  desc: 'רשימת החברים, מצטרפים חדשים מודגשים' },
  ];

  // גופן לקובייה בודדת (block.fonts) — גובר על הבחירה לפי חלקים. title/times מוצעים רק
  // בקוביות שיש בהן כותרת או שעות. אילו אלמנטים — ב-css/board.css, תחת data-bf-<id>.
  const BLOCK_FONTS = [
    { id: 'all',   name: 'גופן הקובייה' },
    { id: 'title', name: 'גופן הכותרת', types: ['header', 'zmanim', 'tefillot', 'memorial', 'shabbat', 'today', 'learning', 'dedications', 'shiurim', 'text', 'omer', 'weather', 'countdown', 'contact', 'needs', 'members'] },
    { id: 'times', name: 'גופן השעות',  types: ['header', 'zmanim', 'tefillot', 'shabbat', 'shiurim', 'countdown'] },
  ];
  // לאילו קוביות יש כותרת — שם מציגים גם "גודל הכותרת"
  const hasTitle = (type) => BLOCK_FONTS[1].types.includes(type);
  const digitFontsOk = (partId, type) => partId === 'times' || partId === 'clock' || type === 'clock';
  const blockFonts = (type) => ['media', 'logo', 'graphic'].includes(type) ? [] : BLOCK_FONTS.filter(p => !p.types || p.types.includes(type));

  // ---------- לימוד יומי (hebcal/learning) ----------
  const LEARNING = [
    { id: 'dafyomi',            name: 'דף היומי' },
    { id: 'mishnayomi',         name: 'משנה יומית' },
    { id: 'rambam1',            name: 'רמב״ם — פרק ליום' },
    { id: 'rambam3',            name: 'רמב״ם — ג׳ פרקים' },
    { id: 'seferhamitzvot',     name: 'ספר המצוות' },
    { id: 'nachyomi',           name: 'נ״ך יומי' },
    { id: 'tanakhyomi',         name: 'תנ״ך יומי' },
    { id: 'psalms',             name: 'תהלים יומי' },
    { id: 'yerushalmi-vilna',   name: 'ירושלמי יומי' },
    { id: 'dafweekly',          name: 'דף השבוע' },
    { id: 'perekyomi',          name: 'משנה — פרק ליום' },
    { id: 'kitzurshulchanaruch', name: 'קיצור שולחן ערוך' },
    { id: 'arukhhashulchanyomi', name: 'ערוך השולחן יומי' },
    { id: 'chofetzchaim',       name: 'חפץ חיים' },
    { id: 'shemirathalashon',   name: 'שמירת הלשון' },
    { id: 'pirkeiavotsummer',   name: 'פרקי אבות (קיץ)' },
  ];

  // ---------- סוגי הקדשות ----------
  const DEDICATION_TYPES = [
    { id: 'neshama',   name: 'לעילוי נשמת',   icon: '🕯️' },
    { id: 'refua',     name: 'לרפואה שלמה',   icon: '💗' },
    { id: 'hatzlacha', name: 'להצלחה',        icon: '✨' },
    { id: 'zechut',    name: 'לזכות',         icon: '🙏' },
    { id: 'donation',  name: 'נתרם על ידי',   icon: '🎁' },
    { id: 'mazal',     name: 'מזל טוב',       icon: '🎉' },
    { id: 'welcome',   name: 'ברוכים הבאים',  icon: '🤝' },
  ];

  // ---------- זמני היום — מפתחות ושמות (משותף לניהול ולצג) ----------
  const ZMANIM = [
    ['alotHaShachar',    'עלות השחר'],
    ['misheyakir',       'משיכיר'],
    ['sunrise',          'הנץ החמה'],
    ['sunriseVisible',   'הנץ הנראה'],
    ['sofZmanShmaMGA',   'סוף זמן ק״ש (מג״א)'],
    ['sofZmanShma',      'סוף זמן ק״ש (גר״א)'],
    ['sofZmanTfillaMGA', 'סוף זמן תפילה (מג״א)'],
    ['sofZmanTfilla',    'סוף זמן תפילה (גר״א)'],
    ['chatzot',          'חצות היום'],
    ['minchaGedola',     'מנחה גדולה'],
    ['minchaKetana',     'מנחה קטנה'],
    ['plagHaMincha',     'פלג המנחה'],
    ['sunset',           'שקיעת החמה'],
    ['tzeit',            'צאת הכוכבים'],
    ['tzeit72',          'צאת הכוכבים (ר״ת)'],
    ['tzeit72deg',       'ר״ת במעלות'],
    ['chatzotNight',     'חצות הלילה'],
  ];

  // ---------- חישוב הזמנים — משותף לצג ולניהול ----------
  // שתי שיטות (config.location.zmanimMethod):
  // 'itim' — כמו לוח עתים לבינה (נבדק מול טבלאות תשפ״ז לירושלים,
  //   לונדון ולייקווד): עלות 16.02°, מג״א מ-90 במעלות (19.75°) בארץ ומ-72 במעלות (16.02°)
  //   בחו״ל, מנחה גדולה המאוחר מבין חצי שעה זמנית לחצי שעה אחרי חצות, בארץ השקיעה לפי
  //   הגובה ("מן ההר") ובחו״ל בגובה פני הים, ור״ת 72 דקות אחרי השקיעה המוצגת.
  // 'classic' — ברירות המחדל של hebcal, כפי שהיה לפני כן.
  // d = { itim, il, sunset() } — השיטה, ארץ/חו״ל והשקיעה שמוצגת; z — Zmanim בגובה פני הים.
  const ALOT90 = 19.75, ALOT72 = 16.02, FAST_END_IL = 4.61;
  // זמן במעלות; איפה שהשמש לא יורדת כל כך (קיץ בצפון הרחוק) — בחצות הלילה, כמו בטבלאות
  // לונדון של הלוח
  const byDeg = (z, deg, rising) => {
    const t = z.timeAtAngle(deg, rising);
    return t instanceof Date && !isNaN(t) ? t : new Date(z.chatzot().getTime() + (rising ? -12 : 12) * 3600000);
  };
  // שעות זמניות של המג״א, מעלות עד צאת באותן מעלות
  const mgaHours = (z, deg, h) => {
    const s = byDeg(z, deg, true), e = byDeg(z, deg, false);
    return new Date(s.getTime() + (e - s) / 12 * h);
  };
  const plus = (d, mins) => new Date(d.getTime() + mins * 60000);
  const ZMAN_FNS = {
    alotHaShachar:    (z, d) => d.itim ? byDeg(z, ALOT72, true) : z.alotHaShachar(),
    misheyakir:       z => z.misheyakir(),
    sunrise:          z => z.sunrise(),
    // מעל ההרים, מהמדידה ששמורה במיקום (horizon.js); בלי מדידה אין שעה
    sunriseVisible:   (z, d) => d.visibleSunrise(),
    sofZmanShmaMGA:   (z, d) => d.itim ? mgaHours(z, d.il ? ALOT90 : ALOT72, 3) : z.sofZmanShmaMGA(),
    sofZmanShma:      z => z.sofZmanShma(),
    sofZmanTfillaMGA: (z, d) => d.itim ? mgaHours(z, d.il ? ALOT90 : ALOT72, 4) : z.sofZmanTfillaMGA(),
    sofZmanTfilla:    z => z.sofZmanTfilla(),
    chatzot:          z => z.chatzot(),
    // שער הציון רל״ג:ח
    minchaGedola:     (z, d) => d.itim ? plus(z.chatzot(), Math.max((z.sunset() - z.sunrise()) / 24 / 60000, 30)) : z.minchaGedola(),
    minchaKetana:     z => z.minchaKetana(),
    plagHaMincha:     z => z.plagHaMincha(),
    sunset:           (z, d) => d.sunset(),
    tzeit:            z => z.tzeit(),
    tzeit72:          (z, d) => d.itim ? plus(d.sunset(), 72) : z.sunsetOffset(72),
    tzeit72deg:       z => byDeg(z, ALOT72, false),
    chatzotNight:     z => z.chatzotNight(),
  };
  // היום בשיטה שנבחרה. make(elevation, useElevation) בונה Zmanim לתאריך.
  // shift — כמה הזמנים ש-make מחזיר מוזזים מהזמן האמיתי (tzShift בצג)
  function zmanimDay(loc, il, elevation, make, shift = 0) {
    const z = make(0, false);
    const itim = (loc && loc.zmanimMethod) !== 'classic';
    const high = itim && il && elevation > 0 ? make(elevation, true) : null;
    const visibleSunrise = () => {
      const t = window.SB_HORIZON?.sunrise(loc, new Date(z.chatzot().getTime() - shift));
      return new Date(t ? t.getTime() + shift : NaN);
    };
    return { z, itim, il, sunset: () => (high || z).sunset(), visibleSunrise };
  }
  const ZMAN_CALC = { ALOT72, ALOT90, FAST_END_IL, byDeg, mgaHours, FNS: ZMAN_FNS, day: zmanimDay };

  const byId = (list, id) => list.find(x => x.id === id) || (list === FONTS ? uploadedFont(id) : null);

  // ---------- גופן שהגבאי העלה ----------
  // המזהה נושא את מזהה הקובץ (up-<media id>), ולכן הצג לא צריך רשימה נפרדת של גופנים.
  // קובץ שנמחק נופל להיבו.
  function uploadedFont(id) {
    const m = /^up-([A-Za-z0-9-]{8,64})$/.exec(typeof id === 'string' ? id : '');
    return m ? { id, name: 'גופן שהועלה', desc: 'גופן שהעליתם', url: `/m/${m[1]}`, sample: `'sb-${id}', 'Heebo', sans-serif` } : null;
  }
  const _faces = new Set();
  function loadUploadedFont(f, src) {
    if (!f?.url || _faces.has(f.id)) return;
    _faces.add(f.id);
    const face = new FontFace(`sb-${f.id}`, `url("${src || f.url}")`, { display: 'swap' });
    document.fonts.add(face);
    // נכשל (רשת נפלה) — הרענון הבא ינסה שוב
    face.load().catch(() => { document.fonts.delete(face); _faces.delete(f.id); });
  }

  // מפענח design שמור לערכי תצוגה מלאים — עם ברירות מחדל לכל שדה חסר.
  function resolveDesign(design) {
    const d = design || {};
    const preset = byId(DESIGN_PRESETS, d.preset) || DESIGN_PRESETS[0];
    return {
      preset: d.preset || preset.id,
      theme:  byId(THEMES, d.theme) ? d.theme : preset.theme,
      style:  byId(STYLES, d.style) ? d.style : preset.style,
      layout: byId(LAYOUTS, d.layout) ? d.layout : preset.layout,
      font:   byId(FONTS, d.font) ? d.font : preset.font,
      fonts:  Object.fromEntries(FONT_PARTS.map(p => [p.id, byId(FONTS, d.fonts?.[p.id]) ? d.fonts[p.id] : ''])),
      accent: /^#[0-9a-f]{6}$/i.test(d.accent || '') ? d.accent : '',
      scale:  typeof d.scale === 'number' ? Math.min(1.5, Math.max(0.7, d.scale)) : 1,
      density: ['auto', 'normal', 'compact', 'dense'].includes(d.density) ? d.density : 'auto',
      titleScale:  typeof d.titleScale === 'number' ? Math.min(2, Math.max(0.5, d.titleScale)) : 1,
      headerScale: typeof d.headerScale === 'number' ? Math.min(2, Math.max(0.5, d.headerScale)) : 1,
      scroll: ['slower', 'slow', 'normal', 'fast', 'faster', 'off'].includes(d.scroll) ? d.scroll : 'normal',
      tickerSpeed: ['slower', 'slow', 'normal', 'fast', 'faster'].includes(d.tickerSpeed) ? d.tickerSpeed : 'normal',
      customCss: typeof d.customCss === 'string' ? d.customCss : '',
      backgroundImage: typeof d.backgroundImage === 'string' ? d.backgroundImage.trim() : '',
      backgroundOverlay: typeof d.backgroundOverlay === 'number' ? d.backgroundOverlay : 0.45,
      backgroundFit: ['cover', 'contain', 'stretch', 'tile'].includes(d.backgroundFit) ? d.backgroundFit : 'cover',
      backgroundBlur: typeof d.backgroundBlur === 'number' ? Math.min(20, Math.max(0, d.backgroundBlur)) : 0,
      logo: d.logo && typeof d.logo === 'object' ? d.logo : { url: '' },
    };
  }

  // ---------- ימים ללא תחנון ----------
  // המזהים משמשים גם את הצג (הכללים עצמם ב-display.js) וגם את הניהול (רשימת הסימון).
  // כיבוי כלל = הצג יאמר תחנון באותו יום. ימים נוספים מוגדרים ב-config.tachanun.extra.
  const TACHANUN_RULES = [
    { id: 'rc',          name: 'ראש חודש' },
    { id: 'nisan',       name: 'כל חודש ניסן' },
    { id: 'pesachSheni', name: 'פסח שני — י״ד באייר' },
    { id: 'lagBaomer',   name: 'ל״ג בעומר — י״ח באייר' },
    { id: 'sivan',       name: 'א׳–י״ב בסיוון — שבועות וימי התשלומין' },
    { id: 'tishaBav',    name: 'תשעה באב' },
    { id: 'tuBav',       name: 'ט״ו באב' },
    { id: 'erevRH',      name: 'ערב ראש השנה — כ״ט באלול' },
    { id: 'tishrei',     name: 'מערב יום כיפור עד סוף תשרי' },
    { id: 'chanukah',    name: 'חנוכה' },
    { id: 'tuBishvat',   name: 'ט״ו בשבט' },
    { id: 'purim',       name: 'פורים ושושן פורים' },
    { id: 'purimKatan',  name: 'פורים קטן — י״ד וט״ו באדר א׳' },
    { id: 'shabbat',     name: 'שבת' },
  ];

  // ---------- גרפיקה חופשית: { id, name, html, css } ----------
  // המסמך שרץ ב-iframe עם sandbox ריק: בלי סקריפטים, ו-CSP שמתיר רק תמונות, סגנון וגופני
  // Google. {{שם}} מוחלף בערך מהלוח (אחרי בריחה מ-HTML); בלי values הוא נשאר כמו שהוא.
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function graphicDoc(g, values, vars = {}, dir = 'rtl') {
    const fill = (t) => String(t || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, k) => (values ? escHtml(values[k]) : m));
    const root = Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
    return `<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' ${location.origin} data: https:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;900&family=Frank+Ruhl+Libre:wght@400;700;900&display=swap">
<style>:root{${root}}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color:var(--text);font-family:Heebo,sans-serif}
${fill(g?.css).replace(/<\/style/gi, '')}</style></head><body>${fill(g?.html)}</body></html>`;
  }

  return { graphicDoc, THEMES, STYLES, LAYOUTS, FONTS, FONT_PARTS, BLOCK_FONTS, blockFonts, digitFontsOk, hasTitle, DESIGN_PRESETS, SCREEN_TEMPLATES, STARTER_BOARDS, CITIES, luachCustom, BLOCKS, LEARNING, DEDICATION_TYPES, ZMANIM, ZMAN_CALC, TACHANUN_RULES, byId, resolveDesign, uploadedFont, loadUploadedFont };
})();
