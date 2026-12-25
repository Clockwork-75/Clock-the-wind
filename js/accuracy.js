// Clock the RSH – which forecast is closest to what is really happening. No DOM here (runs in the app, in node on the server
// and in the tests). Two witnesses:
//   stations – the measured wind on the coast and the islands (Bureau of Meteorology): speed and direction, in knots;
//   fleet    – the tracker sends no wind, only position, speed and course. So the question is turned round: does the way all
//              the boats move make sense in the wind of this model (their polars, the current taken off)?
// Tested on the race of 2025 (54 boats with polars, 6 models): a front 6 h late was noticed in 11 of 11 windows of 3 h, a wind
// 40 % too weak in 23 of 24, a direction wrong by 30° in 40 of 48 – but two almost equally good models the fleet cannot tell
// apart. Hence the stations lead the ranking, and the fleet weighs less.
import { sample } from './field.js';
import { speedDirFromUV, angDiff } from './geo.js';
import { nm } from './rsh.js';
const H = 3600000, D = Math.PI / 180, avg = a => a.reduce((x, y) => x + y, 0) / a.length, med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const FLEET_KN = 2.5, FLEET_W = 0.4;                         // one unit of misfit in knots; the most the fleet weighs against the stations

// ---------- the fleet ----------
// what offshore crews really make of their polars, by wind angle (medians of 2025)
const EF = [[0, .92], [50, .90], [70, .88], [90, .98], [135, 1.03], [160, 1.08], [180, 1.1]];
const eff = a => { let i = 1; while (EF[i][0] < a) i++; const [p, u] = EF[i - 1], [q, v] = EF[i]; return u + (v - u) * (a - p) / (q - p); };
// → [misfit 0…5, speed over the water / expected]; an angle nobody sails counts as a wrong direction, not as a wrong speed
export function misfit(b, tws, twd) {
  const w = Math.abs(angDiff(b.cog, twd)), o = b.pol.optimal(tws), lo = o.beat - 6, hi = o.gybe + 12, z = Math.max(lo, Math.min(hi, w)), v = eff(z) * b.pol.speed(z, tws);
  const x = w < lo ? (lo - w) / 14 : w > hi ? (w - hi) / 14 : 0, r = (b.sog - v) / (.5 + .13 * v), q = r * r + x * x; return [q / (1 + q / 5), x ? null : b.sog / Math.max(1, v)];
}
export const usable = b => b.lat != null && b.sog > 2 && b.cog != null && !b.fin && !b.ret && b.pol && b.dtg < 612 && b.dtg > 45;   // not in the harbour or the river
export function overWater(b, marine, t) {
  let x = b.sog * Math.sin(b.cog * D), y = b.sog * Math.cos(b.cog * D); const q = [];
  if (marine && marine.vars && marine.vars.cu) { sample(marine, ['cu', 'cv'], b.lat, b.lon, t, q); if (q[0] === q[0]) { x -= q[0]; y -= q[1]; } }
  return { lat: b.lat, lon: b.lon, pol: b.pol, sog: Math.hypot(x, y), cog: (Math.atan2(x, y) / D + 360) % 360 };
}

// ---------- one hour of comparing ----------
// stations near the fleet tell more about the race than those far away
export function stationObs(places, series, t, fleet) {
  const o = [];
  for (const p of places) {
    if (p.zone === 'planina') continue; const s = series[p.id]; let b = null;
    if (s) for (const k in s) { const d = Math.abs(k * 1000 - t); if (d <= 21 * 60000 && s[k].wspd != null && (!b || d < b.d)) b = { d, v: s[k] }; }
    if (!b || b.v.wspd >= 1 && b.v.wdir == null) continue;
    const d = fleet && fleet.length ? Math.min(...fleet.map(f => nm(p.lat, p.lon, f.lat, f.lon))) : 0;
    o.push({ name: p.name, lat: p.lat, lon: p.lon, d, tws: b.v.wspd, twd: b.v.wdir == null ? 0 : b.v.wdir, w: (p.zone === 'otoci' ? 1 : 0.6) * (0.1 + 0.9 / (1 + (d / 60) ** 2)) });
  }
  return o;
}
const covers = (f, t) => f && f.vars && f.vars.u && t >= f.times[0] - 60000 && t <= (f.validUntil || f.times[f.times.length - 1]);
// → { id: { s: [Σw, Σw·vector error, Σw·(model − measured), Σw·sin Δ, Σw·cos Δ, n], b: [n, Σ misfit, median speed ratio] } }
export function scoreHour(fields, stations, boats, marine, t, min = [4, 6]) {
  const out = {}, q = [], B = boats.filter(usable).map(b => overWater(b, marine, t));
  for (const id in fields) {
    const f = fields[id]; if (!covers(f, t)) continue; const c = [0, 0, 0, 0, 0, 0], r = {};
    for (const o of stations) {
      sample(f, ['u', 'v'], o.lat, o.lon, t, q); if (q[0] !== q[0]) continue;
      const [s, d] = speedDirFromUV(q[0], q[1]), dd = angDiff(d, o.twd) * D;
      c[0] += o.w; c[1] += o.w * Math.hypot(q[0] + o.tws * Math.sin(o.twd * D), q[1] + o.tws * Math.cos(o.twd * D)); c[2] += o.w * (s - o.tws); if (o.tws >= 5 && s >= 4) { c[3] += o.w * Math.sin(dd); c[4] += o.w * Math.cos(dd); } c[5]++;
    }
    if (c[5] >= min[0]) r.s = c.map(x => +x.toFixed(3));
    let n = 0, m = 0; const k = []; for (const b of B) { sample(f, ['u', 'v'], b.lat, b.lon, t, q); if (q[0] !== q[0]) continue; const [s, d] = speedDirFromUV(q[0], q[1]); if (s < 3) continue; const [x, y] = misfit(b, s, d); n++; m += x; if (y != null) k.push(y); }
    if (n >= min[1]) r.b = [n, +m.toFixed(3), k.length >= 4 ? +med(k).toFixed(3) : null];
    if (r.s || r.b) out[id] = r;
  }
  return out;
}

// ---------- the verdict ----------
// hours { t: scoreHour(…) } → ranking over the last `win` hours; newer hours weigh more. Every hour counts as the difference from
// the average of the models present in it, so a model that is missing somewhere is neither favoured nor punished.
export function rank(hours, now, win = 12, half = 6) {
  const T = Object.keys(hours).map(Number).filter(t => t > now - win * H && t <= now + H / 2).sort((a, b) => a - b), M = {}; let allW = 0, base = 0, baseW = 0;
  for (const t of T) {
    const h = hours[t], ids = Object.keys(h), w0 = Math.pow(0.5, (now - t) / H / half), S = ids.filter(i => h[i].s), F = ids.filter(i => h[i].b); if (Math.max(S.length, F.length) < 2) continue;
    const eS = i => h[i].s[1] / h[i].s[0], eF = i => FLEET_KN * h[i].b[1] / h[i].b[0], ms = S.length > 1 ? avg(S.map(eS)) : 0, mf = F.length > 1 ? avg(F.map(eF)) : 0;
    const wS = S.length > 1 ? Math.min(1, h[S[0]].s[0] / 2.5) : 0, wF = F.length > 1 ? FLEET_W * Math.min(1, h[F[0]].b[0] / 25) : 0; allW += w0 * (wS + wF); base += w0 * wS * ms; baseW += w0 * wS;
    for (const id of ids) {
      const m = M[id] || (M[id] = { id, w: 0, x: 0, hrs: {}, s: [0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0] }); let w = 0, x = 0;
      if (h[id].s && wS) { w += wS; x += wS * (eS(id) - ms); for (let i = 0; i < 6; i++) m.s[i] += (i < 5 ? w0 : 1) * h[id].s[i]; }
      if (h[id].b && wF) { w += wF; x += wF * (eF(id) - mf); m.b[0] += w0 * h[id].b[0]; m.b[1] += w0 * h[id].b[1]; if (h[id].b[2] != null) { m.b[2] += w0; m.b[3] += w0 * h[id].b[2]; } }
      if (!w) continue; m.w += w0 * w; m.x += w0 * x; m.hrs[t] = x / w;
    }
  }
  const R = Object.values(M).filter(m => m.w >= 0.5 * allW).map(m => ({ id: m.id, x: m.x / m.w, hrs: m.hrs,
    s: m.s[0] ? { err: m.s[1] / m.s[0], bias: m.s[2] / m.s[0], dir: Math.hypot(m.s[3], m.s[4]) > 0 ? Math.atan2(m.s[3], m.s[4]) / D : null, n: m.s[5] } : null, b: m.b[0] ? { fit: m.b[1] / m.b[0], ratio: m.b[2] ? m.b[3] / m.b[2] : null } : null })).sort((a, b) => a.x - b.x);
  for (const r of R) { r.gap = r.x - R[0].x; const c = Object.keys(r.hrs).filter(t => R[0].hrs[t] != null); r.lost = r === R[0] || !c.length ? null : c.filter(t => R[0].hrs[t] < r.hrs[t]).length / c.length; }
  // clearly behind: at least 0.4 kn on average and beaten in most hours – otherwise the difference is within the noise
  for (const r of R) r.worse = r !== R[0] && T.length >= 3 && r.gap >= 0.4 && r.lost >= 0.6;
  return { list: R, n: T.length, from: T[0] || null, to: T[T.length - 1] || null, close: R.filter(r => !r.worse).map(r => r.id) };
}
// measured against one model right now, the places nearest to the fleet first
export function nowAt(f, stations, t, n = 6) {
  const q = []; return covers(f, t) ? stations.slice().sort((a, b) => a.d - b.d).slice(0, n).map(o => { sample(f, ['u', 'v'], o.lat, o.lon, t, q); if (q[0] !== q[0]) return null; const [s, d] = speedDirFromUV(q[0], q[1]); return { ...o, s, dir: d, err: Math.hypot(q[0] + o.tws * Math.sin(o.twd * D), q[1] + o.tws * Math.cos(o.twd * D)) }; }).filter(Boolean) : [];
}
// what to tell the sailor about the model on the map → null | { key, level, kind, best, … }
export function advice(R, cur, near) {
  if (!R || !R.list.length) return null; const b = R.list[0], c = R.list.find(r => r.id === cur), big = near && near.length >= 3 ? near.filter(o => o.err >= Math.max(9, 0.6 * o.tws)) : [];
  const off = big.length >= Math.max(2, near ? near.length / 2 : 9) ? big.slice().sort((x, y) => y.err - x.err)[0] : null;
  if (c && c.worse && c.gap >= 0.6) return { key: `switch:${cur}:${b.id}`, level: off ? 'jako' : 'umjereno', kind: 'switch', best: b, cur: c, off };
  if (off) return { key: `off:${cur}:${off.name}`, level: 'jako', kind: 'off', best: c && c.worse ? b : null, cur: c, off };
  return null;
}

// ---------- what is happening where ----------
export const REGIONS = [['Sydney – Jervis Bay', -33, -35.2], ['Jervis Bay – Green Cape', -35.2, -37.3], ['Ulaz u Bassov prolaz', -37.3, -38.6], ['Bassov prolaz', -38.6, -40.9], ['Istok Tasmanije', -40.9, -42.8], ['Tasman – Hobart', -42.8, -44]];
export const inReg = (r, lat) => lat <= r[1] && lat > r[2];
const nearest = (s, t, tol) => { let b = null; for (const k in s) { const d = Math.abs(k * 1000 - t); if (d <= tol && s[k].wspd != null && (!b || d < b.d)) b = { d, t: k * 1000, v: s[k] }; } return b; };
// mean wind of the stations of one stretch at one time (islands count more) → { tws, twd, n }
export function regionWind(places, series, r, t) {
  let u = 0, v = 0, w = 0, q = 0, n = 0;
  for (const p of places) { if (p.zone === 'planina' || !inReg(r, p.lat) || !series[p.id]) continue; const b = nearest(series[p.id], t, 21 * 60000); if (!b || b.v.wdir == null && b.v.wspd >= 1) continue; const k = p.zone === 'otoci' ? 1 : 0.5, a = (b.v.wdir || 0) * D; u += k * b.v.wspd * Math.sin(a); v += k * b.v.wspd * Math.cos(a); q += k * b.v.wspd; w += k; n++; }
  return n ? { tws: q / w, twd: (Math.atan2(u, v) / D + 360) % 360, n } : null;
}
// a real change of the wind in the last two hours: turned by 45° or more, or 10 kn stronger / weaker – and it must last (the
// last two readings agree), at one island or at two places of the same stretch
// big enough for a notice on the map: a front (60° in a real breeze), 12 kn more and at least 20 kn, or a park-up
const big = c => c.kind === 'smjer' ? Math.abs(angDiff(c.to.twd, c.from.twd)) >= 60 && Math.min(c.to.tws, c.from.tws) >= 10 : c.kind === 'jače' ? c.to.tws >= 20 && c.to.tws - c.from.tws >= 12 : c.from.tws >= 15 && c.to.tws <= 7;
export function windChanges(places, series, now) {
  const o = [];
  for (const r of REGIONS) {
    const L = [];
    for (const p of places) {
      if (p.zone === 'planina' || !inReg(r, p.lat) || !series[p.id]) continue; const s = series[p.id], T = Object.keys(s).map(k => k * 1000).filter(t => t <= now + 60000 && t > now - 75 * 60000 && s[t / 1000].wspd != null).sort((a, b) => b - a); if (T.length < 2) continue;
      const a = s[T[0] / 1000], a2 = s[T[1] / 1000], b = nearest(s, T[0] - 2 * H, 25 * 60000) || nearest(s, T[0] - H, 21 * 60000); if (!b) continue; const v = b.v, turn = x => v.wdir == null || x.wdir == null ? 0 : angDiff(x.wdir, v.wdir);
      const t1 = turn(a), t2 = turn(a2), min = Math.min(a.wspd, v.wspd), dv = a.wspd - v.wspd, dv2 = a2.wspd - v.wspd;
      const kind = Math.abs(t1) >= 45 && Math.abs(t2) >= 30 && t1 * t2 > 0 && min >= 7 ? 'smjer' : dv >= 10 && dv2 >= 7 ? 'jače' : dv <= -10 && dv2 <= -7 ? 'slabije' : null;
      if (kind) L.push({ kind, name: p.name, isl: p.zone === 'otoci', lat: p.lat, lon: p.lon, from: { tws: v.wspd, twd: v.wdir, t: b.t }, to: { tws: a.wspd, twd: a.wdir, t: T[0] }, size: kind === 'smjer' ? Math.abs(t1) / 45 : Math.abs(dv) / 10 });
    }
    for (const k of ['smjer', 'jače', 'slabije']) { const q = L.filter(x => x.kind === k); if (q.length >= 2 || q.some(x => x.isl)) { q.sort((a, b) => b.isl - a.isl || b.size - a.size); o.push({ ...q[0], region: r[0], n: q.length, big: q.some(big) }); break; } }
  }
  return o;
}
// the best forecast changes only when the old one is clearly behind, or two equal models would take turns every hour: 0.6 kn over
// the last eight hours, or 1 kn in each of the last three (tested on 336 invented hours: 4 h to notice, 5 needless changes)
export function holder(prev, hours, now) {
  const R = rank(hours, now, 8, 2), K = rank(hours, now, 3, 3); if (R.n < 3 || !R.list.length) return { id: prev || null, R };
  const f = (Q, p, gap, lost) => { const b = Q.list[0], o = Q.list.find(r => r.id === p); return !o ? b.id : o !== b && o.gap >= gap && o.lost >= lost ? b.id : p; };
  let id = prev ? f(R, prev, 0.6, 0.6) : R.list[0].id; if (id === prev && K.n >= 3) id = f(K, prev, 1, 0.99); return { id, R };
}
