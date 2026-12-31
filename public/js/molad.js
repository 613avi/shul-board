// המולד בשלוש דרכים: כפי שמכריזים, מתורגם לשעון שלנו בארבע שיטות, והמולד האמיתי (האסטרונומי).
// נבדק מול לוח "עתים לבינה" תשפ״ז: node tools/molad-check.mjs
//
// המוכרז: חשבון חז״ל הקבוע (כ״ט י״ב תשצ״ג לחודש, מבהר״ד). השעות שלו הן שעות ירושלים מתחילת הלילה,
// והשיטות חלוקות מה הן השעות האלה:
//   tuk   הגרימ״ט טוקצינסקי: שעון שמש. תחילת הלילה היא שש שעות אחרי חצות היום שלפניו.
//   marz  מרצבך: שעון ממוצע של ירושלים, תמיד 21 דקות פחות משעון החורף של ישראל.
//   tash  תשב״ץ: שעות שוות מהשקיעה.
//   rosh  רא״ש: שעות זמניות, 12 מהשקיעה לנץ ו-12 מהנץ לשקיעה.
// האמיתי: הרגע שבו הירח עובר את השמש (Meeus, Astronomical Algorithms, פרק 49), אותו רגע בכל העולם.
window.SB_MOLAD = (() => {
const RAD = Math.PI / 180, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, CHELEK = HOUR / 1080;
const LAT = 31.7767, LON = 35.2345;
const ZEN_SET = 90.77, ZEN_RISE = 91.68; // sunset on the plain; sunrise as seen from the city's height (800 m)
const MONTH_CH = 765433; // 29d 12h 793ch
const FIRST = -(719163 + 1373427 + 1) * DAY + 18 * HOUR; // 18:00 before Monday, 1 Tishrei of year 1

const METHODS = ['tuk', 'marz', 'tash', 'rosh'];
const HALF_MONTH = (MONTH_CH / 2) * CHELEK; // the Rama's end of Kiddush Levana

// The announced molad. `ms` is the Yerushalayim hour written as if it were UTC (a label, not a moment).
// Months as in hebcal: 1 Nisan … 7 Tishrei … 13 Adar II.
function announced(year, month) {
  const y = month < 7 ? year + 1 : year;
  const n = month - 7 + Math.floor((235 * y - 234) / 19); // months since the first Tishrei
  const ch = 5604 + n * MONTH_CH, c = ch % 1080, h = Math.floor(ch / 1080) % 24; // BaHaRaD: 5h 204ch
  return { ms: FIRST + ch * CHELEK, dow: (1 + Math.floor(ch / 25920)) % 7, night: h < 12, // the day begins with its night
    hour12: (h + 5) % 12 + 1, minute: Math.floor(c / 18), chelek: c % 18, simanHours: h, simanChalakim: c };
}

const deltaT = ms => { const t = (ms - Date.UTC(2000, 0, 1)) / (365.25 * DAY); return (62.92 + 0.32217 * t + 0.005589 * t * t) * 1000; };
const jde = ms => (ms + deltaT(ms)) / DAY + 2440587.5;
function sun(ms) {
  const T = (jde(ms) - 2451545) / 36525;
  const l0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) * RAD, m = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
  const e = 0.016708634 - T * 0.000042037, om = (125.04 - 1934.136 * T) * RAD;
  const c = (1.914602 - T * 0.004817) * Math.sin(m) + (0.019993 - 0.000101 * T) * Math.sin(2 * m) + 0.000289 * Math.sin(3 * m);
  const lam = l0 + (c - 0.00569 - 0.00478 * Math.sin(om)) * RAD, eps = (23.4392911 - 0.0130042 * T + 0.00256 * Math.cos(om)) * RAD;
  const y = Math.tan(eps / 2) ** 2;
  const eot = y * Math.sin(2 * l0) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l0)
    - y * y / 2 * Math.sin(4 * l0) - 1.25 * e * e * Math.sin(2 * m);
  return { eot: eot / RAD * 4 * MIN, dec: Math.asin(Math.sin(eps) * Math.sin(lam)) };
}
// `day`: midnight of the civil day, written as UTC
function noon(day) {
  const mean = day + 12 * HOUR - LON * 4 * MIN;
  let t = mean;
  for (let i = 0; i < 3; i++) t = mean - sun(t).eot;
  return t;
}
function horizon(day, dir, zenith) {
  const mean = day + 12 * HOUR - LON * 4 * MIN;
  let t = mean + dir * 6 * HOUR;
  for (let i = 0; i < 5; i++) {
    const { dec, eot } = sun(t);
    const h = Math.acos((Math.cos(zenith * RAD) - Math.sin(LAT * RAD) * Math.sin(dec)) / (Math.cos(LAT * RAD) * Math.cos(dec)));
    t = mean - eot + dir * h / RAD * 4 * MIN;
  }
  return t;
}

// The real moment (ms) of a Yerushalayim hour `ms` by a method. For Kiddush Levana add the days to the announced
// hour and translate the sum, not the other way round: that is how the luach has it.
function moment(ms, method = 'tuk') {
  if (method === 'marz') return ms - (2 * HOUR + 21 * MIN);
  const eve = Math.floor((ms + 6 * HOUR) / DAY) * DAY - DAY; // the civil day whose night begins this Jewish day
  const h = (ms - eve - 18 * HOUR) / HOUR;
  if (method === 'tuk') return noon(eve) + (6 + h) * HOUR;
  const set = horizon(eve, 1, ZEN_SET);
  if (method === 'tash') return set + h * HOUR;
  const rise = horizon(eve + DAY, -1, ZEN_RISE);
  return h < 12 ? set + (rise - set) * h / 12 : rise + (horizon(eve + DAY, 1, ZEN_SET) - rise) * (h - 12) / 12;
}

const moladMoment = (year, month, method, plus = 0) => moment(announced(year, month).ms + plus, method);
const translated = (year, month, method) => moladMoment(year, month, method);
// 3 or 7 days after the molad, and the ends by the Rama (half a month) and the Beis Yosef (15 days)
const levana = (year, month, method) => ({ from3: moladMoment(year, month, method, 3 * DAY), from7: moladMoment(year, month, method, 7 * DAY),
  rama: moladMoment(year, month, method, HALF_MONTH), beisYosef: moladMoment(year, month, method, 15 * DAY) });

// The true molad (ms), within a few seconds of the ephemerides.
function trueMolad(year, month) {
  const near = announced(year, month).ms;
  const k = Math.round((jde(near) - 2451550.09766) / 29.530588861), T = k / 1236.85;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T, Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3, Om = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
  const s = x => Math.sin(x * RAD);
  let j = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  j += -0.4072 * s(Mp) + 0.17241 * E * s(M) + 0.01608 * s(2 * Mp) + 0.01039 * s(2 * F) + 0.00739 * E * s(Mp - M) - 0.00514 * E * s(Mp + M)
    + 0.00208 * E * E * s(2 * M) - 0.00111 * s(Mp - 2 * F) - 0.00057 * s(Mp + 2 * F) + 0.00056 * E * s(2 * Mp + M) - 0.00042 * s(3 * Mp)
    + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F) - 0.00024 * E * s(2 * Mp - M) - 0.00017 * s(Om) - 0.00007 * s(Mp + 2 * M)
    + 0.00004 * s(2 * Mp - 2 * F) + 0.00004 * s(3 * M) + 0.00003 * s(Mp + M - 2 * F) + 0.00003 * s(2 * Mp + 2 * F) - 0.00003 * s(Mp + M + 2 * F)
    + 0.00003 * s(Mp - M + 2 * F) - 0.00002 * s(Mp - M - 2 * F) - 0.00002 * s(3 * Mp + M) + 0.00002 * s(4 * Mp);
  const A = [[299.77, 0.107408, 325], [251.88, 0.016321, 165], [251.83, 26.651886, 164], [349.42, 36.412478, 126], [84.66, 18.206239, 110],
    [141.74, 53.303771, 62], [207.14, 2.453732, 60], [154.84, 7.30686, 56], [34.52, 27.261239, 47], [207.19, 0.121824, 42],
    [291.34, 1.844379, 40], [161.72, 24.198154, 37], [239.56, 25.513099, 35], [331.55, 3.592518, 23]];
  for (const [i, [a, b, c]] of A.entries()) j += c * 1e-6 * s(a + b * k - (i ? 0 : 0.009173 * T * T));
  const tt = (j - 2440587.5) * DAY;
  return tt - deltaT(tt);
}

return { METHODS, announced, translated, levana, trueMolad };
})();
