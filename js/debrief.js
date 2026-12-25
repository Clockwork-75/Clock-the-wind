// Clock the Wind – analysis after the race: the track really sailed against the wind, the polar and the best possible route,
// and what the boat's real polar looks like. Calculations only (no screen, no network): js/debrieftab.js shows them.
import { distNm, bearing } from './geo.js';
import { sample } from './field.js';
import { Polar } from './polar.js';

const R = Math.PI / 180, D = 180 / Math.PI;
const norm = a => (a % 360 + 360) % 360, dif = (a, b) => ((a - b) % 360 + 540) % 360 - 180;   // a − b, −180…180
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
export const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---------------- reading a track: GPX, NMEA 0183, CSV (Expedition, exports of other programs) ----------------
// → { pts: [{ lat, lon, t, tws?, twd?, twa?, bsp? }], wind: instruments gave the true wind }
export function parseTrack(text, day = null) {
  const s = text.replace(/^\uFEFF/, '');
  let pts = /<(?:\w+:)?trkpt|<(?:\w+:)?gpx/i.test(s) ? gpx(s) : /^[$!](?:[A-Z]{2})(RMC|GGA|GLL|MWV|MWD|VHW)/m.test(s) || /[$][A-Z]{2}RMC/.test(s) ? nmea(s) : csv(s);
  pts = pts.filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && (p.lat || p.lon));
  if (pts.length < 2) throw new Error('u datoteci nema traga (točaka s pozicijom)');
  if (!pts.some(p => p.t > 0)) throw new Error('trag nema vremena – bez toga se ne može usporediti s vjetrom');
  pts = pts.filter(p => p.t > 0).sort((a, b) => a.t - b.t).filter((p, i, a) => !i || p.t > a[i - 1].t);
  if (pts.length < 2) throw new Error('trag nema upotrebljivih vremena');
  const w = pts.filter(p => p.tws != null && p.twd != null).length;
  return { pts, wind: w > 0.3 * pts.length };
}
function gpx(s) {
  const out = [];
  for (const m of s.matchAll(/<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>/gi)) {
    const g = k => { const x = m[1].match(new RegExp(k + '\\s*=\\s*["\']([^"\']+)')); return x ? +x[1] : NaN; };
    const t = m[2].match(/<(?:\w+:)?time>\s*([^<]+)/i); out.push({ lat: g('lat'), lon: g('lon'), t: t ? Date.parse(t[1].trim()) : 0 });
  }
  return out;
}
function nmea(s) {
  const out = []; let day = null, w = {}, bsp = null, hdg = null;
  const deg = (v, h) => { const n = parseFloat(v); if (!(n >= 0)) return NaN; const d = Math.floor(n / 100); return (d + (n - d * 100) / 60) * (/[SW]/.test(h) ? -1 : 1); };
  for (const line of s.split(/\r?\n/)) {
    const m = line.match(/[$!]([A-Z]{2})([A-Z]{3}),(.*?)(\*|$)/); if (!m) continue; const f = m[3].split(',');
    if (m[2] === 'MWD') { const kn = parseFloat(f[4]); if (f[0] !== '' && kn >= 0) w = { twd: +f[0], tws: kn }; }
    else if (m[2] === 'MWV' && f[1] === 'T') { const u = { N: 1, M: 1.943844, K: 1 / 1.852 }[f[3]] || 1; w = { ...w, twa: dif(+f[0], 0), tws: parseFloat(f[2]) * u }; if (hdg != null) w.twd = norm(hdg + +f[0]); }
    else if (m[2] === 'VHW') { if (parseFloat(f[4]) >= 0) bsp = parseFloat(f[4]); if (f[0] !== '') hdg = +f[0]; }
    else if (m[2] === 'HDT') hdg = +f[0];
    else if (m[2] === 'RMC' && f[1] === 'A') {
      const h = f[0], d = f[8]; if (!/^\d{6}/.test(h) || !/^\d{6}$/.test(d)) continue;
      const t = Date.UTC(2000 + +d.slice(4), +d.slice(2, 4) - 1, +d.slice(0, 2), +h.slice(0, 2), +h.slice(2, 4), +h.slice(4, 6));
      out.push({ lat: deg(f[2], f[3]), lon: deg(f[4], f[5]), t, ...(w.tws != null && w.twd != null ? { tws: w.tws, twd: w.twd } : {}), ...(bsp != null ? { bsp } : {}) });
    }
  }
  return out;
}
function csv(s) {
  const L = s.split(/\r?\n/).filter(l => l.trim()); const hi = L.findIndex(l => /lat/i.test(l) && /lon|lng/i.test(l)); if (hi < 0) throw new Error('nepoznat zapis – podržano: GPX, NMEA 0183 i CSV sa stupcima vrijeme, lat, lon');
  const sep = [';', '\t', ','].sort((a, b) => L[hi].split(b).length - L[hi].split(a).length)[0], H = L[hi].replace(/^!/, '').split(sep).map(x => x.trim().toLowerCase().replace(/^"|"$/g, ''));
  const col = (...n) => { for (const x of n) { const i = H.findIndex(h => h === x || h.replace(/[^a-z]/g, '') === x); if (i >= 0) return i; } return -1; };
  const c = { lat: col('lat', 'latitude'), lon: col('lon', 'lng', 'long', 'longitude'), t: col('utc', 'time', 'timestamp', 'datetime', 'vrijeme', 'boattime'), d: col('date', 'datum'), tws: col('tws'), twd: col('twd'), bsp: col('bsp', 'stw'), twa: col('twa') };
  const num = v => { const x = parseFloat(String(v).replace(/"/g, '').replace(sep === ';' ? ',' : ' ', '.')); return Number.isFinite(x) ? x : null; };
  const time = (v, d) => { v = String(v || '').replace(/"/g, '').trim(); if (/^\d+(\.\d+)?$/.test(v)) { const x = +v; return x > 1e12 ? x : x > 1e9 ? x * 1000 : x > 20000 && x < 80000 ? Math.round((x - 25569) * 86400000) : 0; }   // Expedition: Excel day number, UTC
    const y = (d ? d.replace(/"/g, '').trim() + ' ' : '') + v; const iso = /Z|[+-]\d\d:?\d\d$/.test(y) ? y : y.replace(' ', 'T') + 'Z'; return Date.parse(iso) || 0; };
  return L.slice(hi + 1).map(l => l.split(sep)).map(r => ({ lat: num(r[c.lat]), lon: num(r[c.lon]), t: time(r[c.t], c.d >= 0 ? r[c.d] : ''),
    ...(c.tws >= 0 && num(r[c.tws]) != null ? { tws: num(r[c.tws]) } : {}), ...(c.twd >= 0 && num(r[c.twd]) != null ? { twd: norm(num(r[c.twd])) } : {}), ...(c.bsp >= 0 && num(r[c.bsp]) != null ? { bsp: num(r[c.bsp]) } : {}) }))
    .filter(p => p.lat != null && p.lon != null);
}

// ---------------- even samples with speed and course ----------------
const STEP = 15000, GAP = 180000;   // ms
export function resample(pts, t0 = pts[0].t, t1 = pts[pts.length - 1].t) {
  const out = []; let i = 0;
  for (let t = Math.ceil(t0 / STEP) * STEP; t <= t1; t += STEP) {
    while (i < pts.length - 2 && pts[i + 1].t < t) i++;
    const a = pts[i], b = pts[i + 1]; if (!b || a.t > t || b.t < t || b.t - a.t > GAP) continue;
    const f = (t - a.t) / (b.t - a.t), near = f < 0.5 ? a : b;
    out.push({ t, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, tws: near.tws, twd: near.twd, bsp: near.bsp });
  }
  const at = new Map(out.map(p => [p.t, p]));
  for (const p of out) {   // speed and course over ±30 s: short enough for a tack, long enough against the GPS noise
    const a = at.get(p.t - 2 * STEP) || at.get(p.t - STEP) || p, b = at.get(p.t + 2 * STEP) || at.get(p.t + STEP) || p; if (a === b) { p.sog = NaN; p.cog = NaN; continue; }
    p.sog = distNm(a.lat, a.lon, b.lat, b.lon) / ((b.t - a.t) / 3600000); p.cog = bearing(a.lat, a.lon, b.lat, b.lon);
  }
  return out.filter(p => p.sog === p.sog && p.sog < 45);
}

// ---------------- manoeuvres: found from the track itself ----------------
// a quick change of course between two steady ones. Wind only says which kind it was (tack / gybe) – and the middle of the two
// courses says where the wind really came from.
export function manoeuvres(S) {
  const vec = (i0, i1) => { let x = 0, y = 0, n = 0, sp = 0, R_ = 0; for (let i = Math.max(0, i0); i <= Math.min(S.length - 1, i1); i++) { x += Math.sin(S[i].cog * R); y += Math.cos(S[i].cog * R); sp += S[i].sog; n++; } if (!n) return null; R_ = Math.hypot(x, y) / n; return { cog: norm(Math.atan2(x, y) * D), sog: sp / n, steady: R_, n }; };
  const cand = [];
  for (let i = 8; i < S.length - 8; i++) {
    if (S[i + 7].t - S[i - 7].t > 15 * STEP) continue;
    const a = vec(i - 7, i - 3), b = vec(i + 3, i + 7); if (a.steady < 0.985 || b.steady < 0.985 || a.sog < 1.8 || b.sog < 1.8) continue;
    const d = dif(b.cog, a.cog); if (Math.abs(d) < 35 || Math.abs(d) > 150) continue;
    cand.push({ i, t: S[i].t, a, b, d, q: Math.abs(dif(S[i + 1].cog, S[i - 1].cog)) });
  }
  const out = [];
  for (const c of cand) { const l = out[out.length - 1]; if (l && c.t - l.t < 90000) { if (c.q > l.q) out[out.length - 1] = c; } else out.push(c); }
  for (const c of out) c.mid = norm(c.a.cog + c.d / 2);
  return out;
}

// ---------------- the whole analysis ----------------
// S = resampled track; polar = Polar; field = wind (u, v on a grid) or null when the instruments logged the wind; marks = the course
export function analyse({ pts, field, instr, polar, marine, marks, t0, t1, trustDir = true }) {
  const S = resample(pts.filter(p => (!t0 || p.t >= t0 - 60000) && (!t1 || p.t <= t1 + 60000)), t0 || undefined, t1 || undefined); if (S.length < 20) throw new Error('premalo traga za analizu (treba barem 5 minuta)');
  const o = [], c = [];
  for (const p of S) {
    if (instr && p.tws != null && p.twd != null) { p.src = 'i'; }
    else if (field) { sample(field, ['u', 'v'], p.lat, p.lon, p.t, o); if (o[0] === o[0]) { p.tws = Math.hypot(o[0], o[1]); p.twd = norm(Math.atan2(-o[0], -o[1]) * D); } else { p.tws = NaN; p.twd = NaN; } }
    else { p.tws = NaN; p.twd = NaN; }
    p.v = p.sog; p.h = p.cog;   // through the water when the current is known
    if (marine) { sample(marine, ['cu', 'cv'], p.lat, p.lon, p.t, c); if (c[0] === c[0]) { const x = p.sog * Math.sin(p.cog * R) - c[0], y = p.sog * Math.cos(p.cog * R) - c[1]; p.v = Math.hypot(x, y); p.h = norm(Math.atan2(x, y) * D); } }
  }
  if (!S.some(p => p.tws > 0)) throw new Error('za vrijeme i mjesto traga nema podataka o vjetru');
  // tacks and gybes; those upwind and dead downwind show the true wind direction
  const M = manoeuvres(S);
  for (const m of M) {
    const w = S[m.i], off = dif(m.mid, w.twd); if (w.twd !== w.twd) { m.kind = '?'; continue; }
    const wide = Math.abs(m.d);
    if (Math.abs(off) <= 40 && wide >= 55) { m.kind = 'tack'; m.shift = off; }
    else if (Math.abs(dif(off, 180)) <= 45 && wide >= 35) { m.kind = 'gybe'; m.shift = dif(off, 180); }
    else m.kind = 'turn';
  }
  // the model's direction corrected with the tacks (upwind they show it within a few degrees); between them smoothly
  let corr = null;
  const T = M.filter(m => (m.kind === 'tack' || m.kind === 'gybe') && Math.abs(m.shift) <= 35), wt = m => m.kind === 'tack' ? 1 : 0.6;   // downwind the two angles are less equal
  if (trustDir && !instr && T.length >= 2) {
    const all = median(T.map(m => m.shift)), ok = T.filter(m => Math.abs(m.shift - all) <= 15);
    if (ok.length >= 2) corr = { deg: median(ok.map(m => m.shift)), n: ok.length, at: t => { let a = 0, w = 0; for (const m of ok) { const k = wt(m) * Math.exp(-Math.pow((t - m.t) / 2400000, 2) / 2); a += k * m.shift; w += k; } const g = 0.35; return (a + g * all) / (w + g); } };
  }
  const mt = M.map(m => m.t), busy = t => mt.some(x => t > x - 45000 && t < x + 105000);
  for (const p of S) {
    if (corr) p.twd = norm(p.twd + corr.at(p.t));
    p.twa = dif(p.h, p.twd); const a = Math.abs(p.twa);
    p.pol = p.tws > 0 ? polar.speed(a, p.tws) : NaN; p.pct = p.pol >= 1.5 && p.tws >= 3.5 ? p.v / p.pol : NaN;
    p.busy = busy(p.t); p.vmg = p.v * Math.cos(p.twa * R);
  }
  // steady sailing only: for the polar (no manoeuvres, no swinging course or speed)
  for (let i = 0; i < S.length; i++) {
    const w = S.slice(Math.max(0, i - 3), i + 4), sp = mean(w.map(p => p.sog));
    S[i].steady = !S[i].busy && w.length === 7 && w[6].t - w[0].t === 6 * STEP && w.every(p => Math.abs(dif(p.cog, S[i].cog)) < 12 && Math.abs(p.sog - sp) < Math.max(0.7, sp * 0.14)) && S[i].pct === S[i].pct;
  }
  // cost of a manoeuvre: time lost against going on at the speed of the minute and a half before (progress along the middle course)
  for (const m of M) {
    if (m.kind !== 'tack' && m.kind !== 'gybe') continue;
    const ax = m.kind === 'tack' ? m.mid : m.mid, prog = (a, b) => distNm(a.lat, a.lon, b.lat, b.lon) * Math.cos(dif(bearing(a.lat, a.lon, b.lat, b.lon), ax) * R);
    const i0 = m.i - 3, i1 = m.i + 7, b0 = m.i - 9; if (b0 < 0 || i1 >= S.length || S[i1].t - S[b0].t > 17 * STEP) continue;
    const v0 = prog(S[b0], S[i0]) / (S[i0].t - S[b0].t), v1 = i1 + 6 < S.length ? prog(S[i1], S[i1 + 6]) / (S[i1 + 6].t - S[i1].t) : v0, v = (v0 + Math.max(v1, 0)) / 2; if (!(v > 0) || !(v0 > 0)) continue;
    m.loss = Math.max(-10, Math.min(120, ((S[i1].t - S[i0].t) - prog(S[i0], S[i1]) / v) / 1000));
  }
  const durH = i => i ? Math.min(GAP, S[i].t - S[i - 1].t) / 3600000 : 0;
  let dist = 0; for (let i = 1; i < S.length; i++) if (S[i].t - S[i - 1].t <= GAP) dist += distNm(S[i - 1].lat, S[i - 1].lon, S[i].lat, S[i].lon);
  const group = f => { const q = S.filter(p => p.pct === p.pct && !p.busy && f(p)); return { h: q.length * STEP / 3600000, pct: mean(q.map(p => p.v)) / mean(q.map(p => p.pol)), sog: mean(q.map(p => p.v)), tws: mean(q.map(p => p.tws)), twa: mean(q.map(p => Math.abs(p.twa))), vmg: mean(q.map(p => Math.abs(p.vmg))) }; };
  const A = p => Math.abs(p.twa), sec = { up: p => A(p) < 65, reach: p => A(p) >= 65 && A(p) < 120, down: p => A(p) >= 120 };
  const sectors = Object.fromEntries(Object.entries(sec).map(([k, f]) => [k, { all: group(f), P: group(p => f(p) && p.twa > 0), S: group(p => f(p) && p.twa < 0) }]));
  // upwind and downwind targets: the angle really sailed against the one with the best VMG
  const tgt = (f, up) => { const q = S.filter(p => f(p) && p.steady); if (q.length < 20) return null; let a = 0; for (const p of q) { let b = 0, bv = -1; for (let x = up ? 25 : 100; x <= (up ? 65 : 178); x++) { const v = polar.speed(x, p.tws) * Math.abs(Math.cos(x * R)); if (v > bv) { bv = v; b = x; } } a += b; } return { twa: mean(q.map(A)), best: a / q.length }; };
  const res = { S, M, corr, dist, t0: S[0].t, t1: S[S.length - 1].t, hours: (S[S.length - 1].t - S[0].t) / 3600000, all: group(() => true), sectors, target: { up: tgt(p => A(p) < 60, true), down: tgt(p => A(p) > 130, false) }, instr: !!instr };
  for (const k of ['tack', 'gybe']) { const q = M.filter(m => m.kind === k), l = q.map(m => m.loss).filter(x => x != null); res[k] = { n: q.length, loss: median(l), sum: l.reduce((a, b) => a + b, 0) }; }
  res.legs = legs(S, marks); return res;
}
// legs between the marks: the closest passage of every mark, in order
export function legs(S, marks) {
  if (!marks || marks.length < 2) return null;
  const hit = []; let from = 0;
  for (const mk of marks) {
    let b = null; for (let i = from; i < S.length; i++) { const d = distNm(S[i].lat, S[i].lon, mk.lat, mk.lon); if (!b || d < b.d) b = { i, d }; else if (b.d < 0.35 && d > b.d + 1.2) break; }
    if (!b || b.d > 1.5) return null; hit.push(b); from = b.i;
  }
  const out = []; for (let k = 1; k < hit.length; k++) {
    const q = S.slice(hit[k - 1].i, hit[k].i + 1); if (q.length < 4) return null; let d = 0; for (let i = 1; i < q.length; i++) d += distNm(q[i - 1].lat, q[i - 1].lon, q[i].lat, q[i].lon);
    const v = q.filter(p => p.pct === p.pct); out.push({ name: marks[k].name || `Oznaka ${k}`, t: q[q.length - 1].t, h: (q[q.length - 1].t - q[0].t) / 3600000, dist: d, direct: distNm(marks[k - 1].lat, marks[k - 1].lon, marks[k].lat, marks[k].lon), pct: mean(v.map(p => p.v)) / mean(v.map(p => p.pol)), tws: mean(v.map(p => p.tws)) });
  }
  return out;
}
// start and finish: the last crossing near the start mark at/after the given time, the first passage of the finish
export function startFinish(pts, marks) {
  if (!marks || marks.length < 2) return null; const S = resample(pts), g = legs(S, marks); if (!g) return null;
  return { t0: g[0].t - g[0].h * 3600000, t1: g[g.length - 1].t };
}

// ---------------- the boat's real polar ----------------
// one race → minutes of steady sailing: [TWA, TWS, part of the polar speed, weight in minutes]
export function polarSamples(res) {
  const out = []; let acc = null;
  const flush = () => { if (acc && acc.n >= 2) out.push([+(acc.a / acc.n).toFixed(1), +(acc.w / acc.n).toFixed(1), +(acc.p / acc.n).toFixed(3), acc.n * STEP / 60000]); acc = null; };
  for (const p of res.S) {
    if (!p.steady || !(Math.abs(p.twa) >= 28) || !(p.pct > 0.4 && p.pct < 1.6)) { flush(); continue; }
    if (acc && (acc.n >= 4 || Math.sign(p.twa) !== acc.s || p.t - acc.t > STEP)) flush();
    acc = acc || { a: 0, w: 0, p: 0, n: 0, s: Math.sign(p.twa) }; acc.a += Math.abs(p.twa); acc.w += p.tws; acc.p += p.pct; acc.n++; acc.t = p.t;
  }
  flush(); return out;
}
// races: [{ instr, samples }]. The designer's polar stays the base; every place of it moves towards what was sailed, the more minutes the
// boat has spent near that angle and wind, the further. Wind of a model is less certain than the instruments: it weighs a third.
export function learnPolar(baseSrc, races) {
  const Q = []; for (const r of races) for (const [a, w, p, m] of r.samples) Q.push([a, w, p, m * (r.instr ? 1 : 1 / 3)]);
  const med = median(Q.map(q => q[2])), minutes = races.reduce((s, r) => s + r.samples.reduce((x, q) => x + q[3], 0), 0);
  const ok = Q.filter(q => q[2] > med * 0.62 && q[2] < med * 1.45), K = 12;
  const base = Math.min(1.02, Math.max(0.8, med));                                    // where nothing was sailed: half way to the boat's usual level
  const at = (twa, tws) => {
    let s = 0, w = 0; for (const q of ok) { const k = q[3] * Math.exp(-(((q[0] - twa) / 11) ** 2 + ((q[1] - tws) / 2.8) ** 2) / 2); s += k * q[2]; w += k; }
    return { f: Math.max(0.7, Math.min(1.15, (s + K * (1 + base) / 2) / (w + K))), conf: w / (w + K) };
  };
  const mul = (v, a, i, src) => +(v * at(a, src.tws[i]).f).toFixed(3), s = baseSrc, src = { ...s, tws: [...s.tws], table: s.table.map(r => ({ twa: r.twa, bsp: r.bsp.map((v, i) => mul(v, r.twa, i, s)) })) };
  if (s.beatAngle) { src.beatVMG = s.beatVMG.map((v, i) => mul(v, s.beatAngle[i], i, s)); src.runVMG = s.runVMG.map((v, i) => mul(v, s.gybeAngle[i], i, s)); }
  return { src, at, minutes, level: med, n: ok.length };
}
export { Polar };
