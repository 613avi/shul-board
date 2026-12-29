// הנץ הנראה: הרגע שבו קצה השמש העליון נראה מעל האופק האמיתי של המקום, בניכוי ההרים
// הקרובים לפי מנהג המקום בלוח עתים לבינה. window.SB_HORIZON.
//
// החישוב הוא מ-RAD עד sunEvent; התחתית, מ"החיבור ללוח", מחברת אותו לצג ולניהול.
//
// המדידה (computeProfile) קוראת 5–15MB ממפת הגבהים, ולכן רצה רק בניהול ופעם אחת לכל
// מיקום. התוצאה — זווית האופק לכל רבע מעלה, כ-2KB — נשמרת ב-config.location.horizon,
// והצג רק מחשב ממנה את הרגע של כל יום. לכן זה עובד גם בטלוויזיה חלשה ובלי רשת.
// מפת הגבהים: GEDTM30 v1.2, OpenGeoHub, רישיון CC-BY 4.0.
window.SB_HORIZON = (() => {
const RAD = Math.PI / 180;
const R_EARTH = 6371000;
const K_REFR = 0.13;                   // terrestrial refraction: the earth's curve seen as if its radius were R/(1-k)
const R_EFF = R_EARTH / (1 - K_REFR);
const EYE = 1.6;                       // the observer's eyes above the ground, m
const NEAR = 300;                      // the first metres are skipped: within the data's own cell there is no horizon
const SHAVE = 1000;                    // the near terrain deducted from a high place (ניכוי הרים; ChaiTables: SRTM 1 km, about a techum)
const VANTAGE_N = 12;                  // the high places of the search circle that are measured
const AZ_STEP = 0.25;                  // profile resolution, degrees of azimuth
const SD = 0.2667;                     // the sun's semidiameter, degrees (the upper limb rises first and sets last)

// ---- the elevation data: GEDTM30's 240 m overview ----
const DTM_URL = 'https://s3.opengeohub.org/global/dtm/v1.2/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif';
const DTM_RES = 0.000277777777777993 * 8, DTM_X0 = -180.00125, DTM_Y0 = 85.00125, TILE = 2048;

// Byte ranges: fetch() (the server allows any origin).
let io = {
  range: async (url, start, len) => {
    const r = await fetch(url, { headers: { Range: `bytes=${start}-${start + len - 1}` } });
    if (r.status === 403 || r.status === 404) return null;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  },
};
/** For tests: replace the byte-range reader. */
function setIo(x) { io = { ...io, ...x }; level = null; }

// The overview's IFD (a BigTIFF; the overviews' IFDs follow the header): its size and where its tile index is.
let level = null;
async function dtmLevel() {
  if (level) return level;
  const b = await io.range(DTM_URL, 0, 16384);
  if (!b) throw new Error('dtm');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u64 = o => Number(dv.getBigUint64(o, true));
  if (dv.getUint16(2, true) !== 43) throw new Error('dtm format');
  for (let off = 880, k = 0; off && off + 8 < b.length && k < 12; k++) {
    const n = u64(off), d = {};
    for (let i = 0; i < n; i++) {
      const e = off + 8 + i * 20, tag = dv.getUint16(e, true), typ = dv.getUint16(e + 2, true), cnt = u64(e + 4);
      d[tag] = cnt === 1 ? (typ === 3 ? dv.getUint16(e + 12, true) : typ === 4 ? dv.getUint32(e + 12, true) : u64(e + 12)) : u64(e + 12);
    }
    if (d[256] === 162001) {   // the 240 m overview (the full image is 1296009 wide: 1/8 of it)
      if (d[259] !== 8 || d[317] !== 2 || d[322] !== TILE) throw new Error('dtm format');
      return (level = { w: d[256], h: d[257], offs: d[324], cnts: d[325], across: Math.ceil(d[256] / TILE) });
    }
    off = u64(off + 8 + n * 20);
  }
  throw new Error('dtm format');
}

// One tile's first `rows` rows, in whole metres (Int16Array, row 0 at the north edge). The tile is one DEFLATE
// stream with horizontal differencing of the 32-bit samples: it is fetched a megabyte at a time and decoded as it
// comes, and the download stops once the rows needed are in. The sea (no data) is 0.
async function dtmTile(tx, ty, rows) {
  const L = await dtmLevel(), i = ty * L.across + tx;
  const ob = await io.range(DTM_URL, L.offs + 8 * i, 8), cb = await io.range(DTM_URL, L.cnts + 4 * i, 4);
  const start = Number(new DataView(ob.buffer, ob.byteOffset, 8).getBigUint64(0, true)), len = new DataView(cb.buffer, cb.byteOffset, 4).getUint32(0, true);
  const z = new Int16Array(TILE * rows);
  if (!len) return { tx, ty, rows, z };
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(), rd = ds.readable.getReader();
  const rowB = TILE * 4, row = new Uint8Array(rowB), u = new Uint32Array(row.buffer), f = new Float32Array(row.buffer);
  let fill = 0, r = 0, done = false;
  const feed = (async () => {
    for (let s = 0; s < len && !done; s += 1 << 20) {
      const part = await io.range(DTM_URL, start + s, Math.min(1 << 20, len - s));
      if (!part || done) break;
      await w.write(part).catch(() => {});
    }
    if (!done) w.close().catch(() => {});
  })();
  while (r < rows) {
    const { done: end, value } = await rd.read();
    if (end) break;
    let p = 0;
    while (p < value.length && r < rows) {
      const n = Math.min(rowB - fill, value.length - p);
      row.set(value.subarray(p, p + n), fill); fill += n; p += n;
      if (fill === rowB) {
        for (let j = 1; j < TILE; j++) u[j] = (u[j] + u[j - 1]) >>> 0;
        const base = r * TILE;
        for (let j = 0; j < TILE; j++) { const v = f[j]; z[base + j] = v > -1000 && v < 9000 ? Math.round(v) : 0; }
        r++; fill = 0;
      }
    }
  }
  done = true; rd.cancel().catch(() => {}); await feed.catch(() => {});
  return { tx, ty, rows: r, z };
}
const pixel = (lat, lon) => [(lon - DTM_X0) / DTM_RES - 0.5, (DTM_Y0 - lat) / DTM_RES - 0.5];

// Height at a point from the loaded tiles, bilinear; 0 where no tile (or a row not loaded) covers it.
function heightAt(tiles, lat, lon) {
  const [x, y] = pixel(lat, lon), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (c, rr) => { const t = tiles.get(`${Math.floor(c / TILE)},${Math.floor(rr / TILE)}`); if (!t) return 0; const lr = rr - t.ty * TILE; return lr < t.rows ? t.z[lr * TILE + (c - t.tx * TILE)] : 0; };
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}

// A point at distance d (m) and azimuth az (deg) from (lat, lon) on the sphere.
function dest(lat, lon, az, d) {
  const p1 = lat * RAD, l1 = lon * RAD, b = az * RAD, s = d / R_EARTH;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(s) + Math.cos(p1) * Math.sin(s) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(s) * Math.cos(p1), Math.cos(s) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, ((l2 / RAD + 540) % 360) - 180];
}

/** The azimuths where the sun rises and sets at a latitude: [[from, to] east, [from, to] west], degrees, with a margin. */
function sectors(lat) {
  const c = Math.sin(23.45 * RAD) / Math.cos(Math.min(89, Math.abs(lat)) * RAD);
  if (c >= 0.95) return [[0, 180], [180, 360]];   // near the poles: everything
  const a = Math.acos(c) / RAD;                   // the solstice's azimuth from north
  return [[Math.max(0, a - 8), Math.min(180, 180 - a + 8)], [Math.max(180, 180 + a - 8), Math.min(360, 360 - a + 8)]];
}

// The sampling distances along a ray: dense near (the full-resolution tile), sparser far.
function steps(maxM) {
  const out = [];
  for (let d = NEAR; d <= maxM; d += Math.max(45, d * 0.004)) out.push(d);
  return out;
}

// One ray fan from a point: the highest view angle per azimuth over the sectors, terrain from `near` m on (and, when
// `all`, also over all of it from NEAR on).
function fan(tiles, lat, lon, h0, sec, ds, near, all) {
  const dip = -Math.acos(R_EFF / (R_EFF + Math.max(0, h0))) / RAD, out = [];
  for (const [a0, a1] of sec) {
    const a = [], f = [];
    for (let az = a0; az <= a1 + 1e-9; az += AZ_STEP) {
      let cust = dip, full = dip;
      for (const d of ds) {
        if (!all && d < near) continue;
        const [la, lo] = dest(lat, lon, az, d);
        const ang = Math.atan((heightAt(tiles, la, lo) - h0) / d - d / (2 * R_EFF)) / RAD;
        if (ang > full) full = ang;
        if (d >= near && ang > cust) cust = ang;
      }
      a.push(Math.round(cust * 1000) / 1000); if (all) f.push(Math.round(full * 1000) / 1000);
    }
    out.push(all ? { from: a0, step: AZ_STEP, a, f } : { from: a0, step: AZ_STEP, a });
  }
  return { dip: Math.round(dip * 1000) / 1000, sectors: out };
}

// The high places of a circle (ChaiTables' vantage points): the highest grid points of the circle, at least `sep` m
// apart, the place itself among them.
function vantagePoints(tiles, lat, lon, radiusM, n, sep = 1500) {
  const step = 300, cands = [];
  const dLat = step / 111320, dLon = step / (111320 * Math.cos(lat * RAD));
  const k = Math.ceil(radiusM / step);
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
    if ((i * i + j * j) * step * step > radiusM * radiusM) continue;
    const la = lat + i * dLat, lo = lon + j * dLon;
    cands.push({ lat: la, lon: lo, h: heightAt(tiles, la, lo) });
  }
  cands.sort((x, y) => y.h - x.h);
  const out = [];
  const far = (x, y) => Math.hypot((x.lat - y.lat) * 111320, (x.lon - y.lon) * 111320 * Math.cos(lat * RAD)) >= sep;
  for (const c of cands) { if (out.length >= n) break; if (out.every(o => far(o, c))) out.push(c); }
  return out;
}

/** Compute the horizon around a place out to distKm. Returns { elev (m, the ground there), dip, sectors: [{ from, step,
 *  a: [deg…] the place's own horizon with the nearest `shave` m deducted, f: [deg…] all of it }], vantage: [{ lat, lon,
 *  elev, dip, sectors: [{ from, step, a }] }] } — the high places within radiusKm (ChaiTables' search radius), each
 *  with the nearest `shave` m deducted; the customary time is the earliest sunrise and the latest sunset among them
 *  and the place itself. With custNear (m), the place's own `a` counts terrain only from there on (no vantage points).
 *  Throws when the data cannot be had (offline). */
async function computeProfile(lat, lon, distKm, { custNear = null, radiusKm = 0, shave = SHAVE, points = VANTAGE_N } = {}) {
  const maxM = distKm * 1000, sec = sectors(lat), ds = steps(maxM), rM = radiusKm * 1000;
  // the tiles the rays cross, from anywhere in the circle, and how far down each is needed: sample the rays coarsely
  const need = new Map();
  const add = (la, lo) => {
    const [x, y] = pixel(la, lo), k = `${Math.floor(x / TILE)},${Math.floor(y / TILE)}`;
    need.set(k, Math.max(need.get(k) || 0, Math.min(TILE, Math.floor(y) - Math.floor(y / TILE) * TILE + 3)));
  };
  const centers = [[lat, lon]];
  if (rM) for (let az = 0; az < 360; az += 45) centers.push(dest(lat, lon, az, rM));
  for (const [cl, cn] of centers) {
    for (const [a0, a1] of sec) for (let az = a0; az <= a1; az += 1) for (let d = 0; d <= maxM + 2000; d += 2000) add(...dest(cl, cn, az, Math.min(d, maxM)));
    for (let az = 0; az < 360; az += 30) add(...dest(cl, cn, az, 1000));   // the place's own neighbourhood, all round
  }
  const tiles = new Map();
  for (const [k, rows] of need) { const [tx, ty] = k.split(',').map(Number); tiles.set(k, await dtmTile(tx, ty, rows)); }
  const ground = heightAt(tiles, lat, lon);
  const own = fan(tiles, lat, lon, ground + EYE, sec, ds, custNear != null ? custNear : shave, true);
  const vantage = [];
  if (custNear == null && rM) for (const v of vantagePoints(tiles, lat, lon, rM, points)) {
    const f = fan(tiles, v.lat, v.lon, v.h + EYE, sec, ds, shave, false);
    vantage.push({ lat: Math.round(v.lat * 1e5) / 1e5, lon: Math.round(v.lon * 1e5) / 1e5, elev: Math.round(v.h), ...f });
  }
  return { elev: Math.round(ground), dip: own.dip, sectors: own.sectors, vantage };
}

// ---- the sun ----
/** The sun's true altitude and azimuth (degrees) at a Date and place (NOAA's equations, ~0.01°). */
function sunPos(date, lat, lon) {
  const jd = date.getTime() / 864e5 + 2440587.5, T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
  const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60, eps = eps0 + 0.00256 * Math.cos(om * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lam * RAD));
  const y = Math.tan(eps * RAD / 2) ** 2;
  const eqt = 4 / RAD * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
  const mins = (date.getTime() / 6e4) % 1440, tst = (((mins + eqt + 4 * lon) % 1440) + 1440) % 1440;
  const ha = (tst / 4 - 180) * RAD, phi = lat * RAD;
  const cz = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(Math.max(-1, Math.min(1, cz)));
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD + 180;
  return { alt: 90 - zen / RAD, az: (az + 360) % 360 };
}
// Refraction (degrees) for an apparent altitude h (Bennett), scaled for the thinner air at height (m).
function refraction(h, heightM = 0) {
  const x = Math.max(-2, h);
  return (1 / Math.tan((x + 7.31 / (x + 4.4)) * RAD)) / 60 * Math.exp(-Math.max(0, heightM) / 8400);
}

function horizonAt(prof, az, actual = false) {
  for (const s of prof.sectors) {
    const v = (actual && s.f) || s.a, k = (az - s.from) / s.step;
    if (k >= 0 && k <= v.length - 1) { const i = Math.floor(k), f = k - i; return v[i] * (1 - f) + (v[Math.min(i + 1, v.length - 1)] * f); }
  }
  return prof.dip;
}

/** The first moment the sun's upper limb shows over the horizon (rising) or the last before it is gone, on the day
 *  whose midday is `noon` (a Date), for a horizon function H(az) → apparent altitude (degrees). Null when it does not happen. */
function sunEvent(noon, lat, lon, H, rising, heightM = 0, near = null) {
  const f = t => { const p = sunPos(new Date(t), lat, lon), h = H(p.az); return p.alt + refraction(h, heightM) + SD - h; };
  const t0 = noon.getTime(), dir = rising ? 1 : -1;
  // from the night towards midday, a minute at a time: the first moment it is up (from an hour before `near`, a
  // nearby place's time, when that is still night)
  let start = t0 - dir * 12 * 36e5;
  if (near && f(near.getTime() - dir * 36e5) < 0) start = near.getTime() - dir * 36e5;
  let a = start, fa = f(a);
  if (fa >= 0) return null;
  for (let k = 1; k <= 720; k++) {
    const b = start + dir * k * 6e4, fb = f(b);
    if (fb >= 0) {
      let lo = a, hi = b;
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (f(m) >= 0) hi = m; else lo = m; }
      return new Date(Math.round(hi / 1000) * 1000);
    }
    a = b; fa = fb;
  }
  return null;
}

// ---- החיבור ללוח ----
const DEF_DIST = 150, DEF_NEAR = 25;       // ק״מ: עד איפה הרים נספרים, וכמה מנוכים כשאין מנהג למקום
const NEAR_IL = 40, NEAR_ABROAD = 150;     // ק״מ: עד איזה מרחק הולכים לפי העיר הקרובה בלוח

// המנהג של המקום: העיר שהמקום בתוכה, אחרת הקרובה ביותר
let customs = null;
async function loadCustoms() {
  if (!customs) {
    const r = await fetch('/data/netz-customs.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    customs = (await r.json()).places;
  }
  return customs;
}
function inside(area, lat, lon) {
  let r = false;
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [ya, xa] = area[i], [yb, xb] = area[j];
    if ((ya > lat) !== (yb > lat) && lon < (xb - xa) * (lat - ya) / (yb - ya) + xa) r = !r;
  }
  return r;
}
function customFor(places, lat, lon, il) {
  let best = null, bestSize = Infinity, near = null, nearKm = Infinity;
  for (const p of places) {
    if (p.area && inside(p.area, lat, lon)) {
      const size = p.area.reduce((s, q) => s + Math.abs(q[0] - p.lat) + Math.abs(q[1] - p.lon), 0);
      if (size < bestSize) { best = p; bestSize = size; }
    }
    const d = Math.hypot(lat - p.lat, (lon - p.lon) * Math.cos(lat * Math.PI / 180)) * 111.2;
    if (d < nearKm) { near = p; nearKm = d; }
  }
  return best || (nearKm <= (il ? NEAR_IL : NEAR_ABROAD) ? near : null);
}

const placeKey = (loc) => `${Number(loc?.latitude).toFixed(4)},${Number(loc?.longitude).toFixed(4)}`;
// הניכוי שהגבאי קבע, או 0 = לפי מנהג המקום
const chosenNear = (loc) => { const n = Number(loc?.visibleNear); return n > 0 && n <= 100 ? n : 0; };
/** האם הפרופיל השמור הוא של המיקום והניכוי הנוכחיים. */
const ready = (loc) => {
  const h = loc?.horizon;
  return !!(h && Array.isArray(h.sectors) && h.key === placeKey(loc) && (h.chosen || 0) === chosenNear(loc));
};

/** מודד את האופק המזרחי של המקום. מחזיר את מה שנשמר ב-location.horizon. */
async function measure(loc, il) {
  const lat = Number(loc.latitude), lon = Number(loc.longitude), chosen = chosenNear(loc);
  const place = customFor(await loadCustoms(), lat, lon, il);
  const near = chosen || place?.near || DEF_NEAR;
  const p = await computeProfile(lat, lon, DEF_DIST, { custNear: near * 1000 });
  const east = p.sectors[0];
  return {
    key: placeKey(loc), chosen, near, place: chosen ? '' : (place?.near ? place.he : ''),
    elev: p.elev, dip: p.dip, sectors: [{ from: east.from, step: east.step, a: east.a }],
  };
}

/** הנץ הנראה ביום שחצות שלו noon (Date אמיתי), או null כשאין מדידה למיקום הזה. */
function sunrise(loc, noon) {
  if (!ready(loc)) return null;
  const h = loc.horizon;
  return sunEvent(noon, Number(loc.latitude), Number(loc.longitude), az => horizonAt(h, az), true, h.elev);
}

return { measure, ready, sunrise };
})();
