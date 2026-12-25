// Clock the Wind – where the routes of the models part, by when a side has to be chosen, what a wrong choice costs, and
// which side the measured wind supports. Only calculations; the "Odluka" tab is js/decisiontab.js.
import { distNm, D2R } from './geo.js';
import { sample } from './field.js';
import { segmentHitsLand } from './landmask.js';

const H1 = 3600000;
const xy = (o, p) => [(p.lon - o.lon) * 60 * Math.cos(o.lat * D2R), (p.lat - o.lat) * 60];
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// a route cut into its legs (the router marks the point where each mark is reached)
export function cutLegs(track) {
  const L = []; let c = [track[0]];
  for (let i = 1; i < track.length; i++) { c.push(track[i]); if (track[i].mark) { L.push(c); c = [track[i]]; } }
  return L;
}
// position across the leg (nm, + = right looking at the next mark) at 49 stages of the way
function across(leg, S) {
  const a = leg[0], b = leg[leg.length - 1], [bx, by] = xy(a, b), L = Math.hypot(bx, by), ux = bx / L, uy = by / L, q = leg.map(p => { const [x, y] = xy(a, p); return [x * ux + y * uy, x * uy - y * ux]; });
  let i = 0; return S.map(s => { while (i < q.length - 2 && q[i + 1][0] < s * L) i++; const d = q[i + 1][0] - q[i][0], f = d > 1e-9 ? Math.max(0, Math.min(1, (s * L - q[i][0]) / d)) : 0, p = leg[i], n = leg[i + 1];
    return { off: q[i][1] + (q[i + 1][1] - q[i][1]) * f, lat: p.lat + (n.lat - p.lat) * f, lon: p.lon + (n.lon - p.lon) * f, t: p.t + (n.t - p.t) * f }; });
}
// routes: [{ id, track }] over the same marks. Returns the places where they part, the widest first
export function findSplits(routes, mask) {
  const legs = routes.map(r => cutLegs(r.track)), out = [], S = Array.from({ length: 49 }, (_, i) => (i + 1) / 50);
  for (let l = 0; l < Math.min(...legs.map(x => x.length)); l++) {
    const a = legs[0][l][0], b = legs[0][l][legs[0][l].length - 1], L = distNm(a.lat, a.lon, b.lat, b.lon); if (L < 2) continue;
    const P = legs.map(x => across(x[l], S)), thr = Math.max(.5, Math.min(3, .06 * L));
    const cuts = k => { const o = P.map((p, i) => [p[k].off, i]).sort((x, y) => x[0] - y[0]), g = [];
      for (let i = 1; i < o.length; i++) { const d = o[i][0] - o[i - 1][0], u = P[o[i - 1][1]][k], v = P[o[i][1]][k]; if (d >= thr || d >= .3 && mask && segmentHitsLand(mask, u.lat, u.lon, v.lat, v.lon)) g.push([d, i]); }
      return { o, g: g.sort((x, y) => y[0] - x[0]).slice(0, 2) }; };
    let best = null; for (let k = 0; k < S.length; k++) { const c = cuts(k); if (c.g.length && (!best || c.g[0][0] > best.gap)) best = { k, gap: c.g[0][0], ...c }; }
    if (!best) continue;
    const at = best.g.map(x => x[1]).sort((x, y) => x - y), G = []; let from = 0;
    for (const c of [...at, best.o.length]) { G.push(best.o.slice(from, c).map(x => x[1])); from = c; }
    // the route that stands for each group, and back along the way to where those were still together
    const rep = G.map(m => { const c = median(m.map(x => P[x][best.k].off)); return m.reduce((p, x) => Math.abs(P[x][best.k].off - c) < Math.abs(P[p][best.k].off - c) ? x : p, m[0]); });
    const near = Math.max(.2, .25 * thr), apart = k => Math.min(...rep.slice(1).map((x, i) => Math.abs(P[x][k].off - P[rep[i]][k].off)));
    let kd = best.k; while (kd > 0 && apart(kd - 1) > near) kd--; if (kd > 0) kd--;
    const all = rep.map(x => P[x][kd]), D = kd === 0 && apart(0) > near ? { lat: a.lat, lon: a.lon, t: Math.min(...legs.map(x => x[l][0].t)), s: 0, atStart: true } : { lat: all[0].lat, lon: all[0].lon, t: Math.min(...all.map(p => p.t)), s: S[kd] };
    const sides = G.length === 2 ? ['Lijevo', 'Desno'] : ['Lijevo', 'Sredina', 'Desno'];
    const options = G.map((m, i) => { const r = rep[i], g = P[r][best.k]; return { side: sides[i], models: m.map(x => routes[x].id), rep: routes[r].id, gate: { lat: g.lat, lon: g.lon, t: g.t }, track: legs[r][l], tD: D.atStart ? 0 : P[r][kd].t, at: D.atStart ? null : { lat: P[r][kd].lat, lon: P[r][kd].lon } }; });
    out.push({ leg: l, from: a, to: b, L, gap: best.gap, D, options, t0: median(legs.map(x => x[l][0].t)), end: median(legs.map(x => x[l][x[l].length - 1].t)) });
  }
  return out.sort((x, y) => y.gap / Math.sqrt(y.L) - x.gap / Math.sqrt(x.L));
}
// T[k][j] = hours of option k if model j is right, T0[j] = the best route of model j. Loss in minutes; null where unknown
export function losses(T, T0) {
  return T.map(r => r.map((v, j) => { const m = Math.min(...T.map(q => q[j] ?? Infinity), T0[j] ?? Infinity); return v == null || m === Infinity ? null : (v - m) * 60; }));
}

// a side that is never clearly better than another one, whichever model is right, is no choice at all
export function dropWorse(split) {
  const L = split.loss, mean = r => { const v = r.filter(x => x != null); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : Infinity; }; let keep = L.map((_, k) => k);
  for (const k of [...keep].sort((a, b) => mean(L[b]) - mean(L[a]))) if (keep.length > 1 && keep.some(q => q !== k && L[k].every((v, j) => v == null || L[q][j] != null && L[q][j] <= v + .5))) keep = keep.filter(x => x !== k);
  split.options = keep.map(k => split.options[k]); split.loss = keep.map(k => L[k]); if (keep.length === 2) split.options.forEach((o, i) => { o.side = i ? 'Desno' : 'Lijevo'; });
  return split;
}

// ---- measurements ----
// distance (nm) from a point to a broken line
const toLine = (p, L) => { let m = Infinity; for (let i = 0; i < Math.max(1, L.length - 1); i++) { const a = xy(p, L[i]), b = xy(p, L[i + 1] || L[i]), dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, f = q ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / q)) : 0; m = Math.min(m, Math.hypot(a[0] + dx * f, a[1] + dy * f)); } return m; };
const vec = (p, r) => { if (!r || r.wspd == null) return null; const s = r.wspd * (p.h === 3 ? 1.12 : 1); if (s < .5) return [0, 0]; if (r.wdir == null) return null; const a = r.wdir * D2R; return [-s * Math.sin(a), -s * Math.cos(a)]; };
// stations that say something about this decision: within 45 nm of the water between the parting and the gates; sea ones count double
export function stations(split, places) {
  const line = [split.D, ...split.options.flatMap(o => [o.gate, split.D])];
  return places.filter(p => !p.off && p.zone !== 'planina' && (!p.vol || p.ok)).map(p => { const d = toLine(p, line); return { p, d, w: d < 45 ? (p.zone === 'more' ? 2 : 1) / (1 + (d / 15) ** 2) : 0 }; }).filter(x => x.w > 0).sort((a, b) => b.w - a.w);
}
// measured wind of a place at a time (reading within 20 min), from the series; the newest one also from the place itself
export function reading(p, series, t) {
  const s = series[p.id]; let b = null, bd = 20 * 60;
  if (s) for (const k in s) { const d = Math.abs(+k - t / 1000); if (d <= bd && s[k].wspd != null) { b = s[k]; bd = d; } }
  if (!b && !p.stale && p.wspd != null && Math.abs(p.t - t / 1000) <= bd) b = p;
  return vec(p, b);
}
const wind = (f, p, t) => { if (t < f.times[0] - 60000 || t > (f.validUntil || f.times[f.times.length - 1]) + 60000) return null; const o = sample(f, ['u', 'v'], p.lat, p.lon, t, []); return o[0] === o[0] ? o : null; };
// what a model said for a station at a past time (past.json of the measuring job), between two full hours
const said = (P, id, pid, t) => { const m = P && P[id]; if (!m) return null; const a = Math.floor(t / H1) * H1, f = (t - a) / H1, x = m[a] && m[a][pid], y = f > .02 ? m[a + H1] && m[a + H1][pid] : x; return x && y ? [x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f] : null; };
// mean vector error (kn) of every model at those stations over the 6 h before `t`, on the same readings for all of them
export function fit(fields, st, series, t, past, ids, hours = 6) {
  const M = fields.length, R = [];
  for (let h = 0; h < hours; h++) for (const { p, w } of st) { const tt = t - h * H1, o = reading(p, series, tt); if (!o) continue; const e = fields.map((f, j) => { const v = said(past, ids[j], p.id, tt) || wind(f, p, tt); return v ? Math.hypot(v[0] - o[0], v[1] - o[1]) : NaN; }); if (e.some(x => x === x)) R.push([w, e, h, p.id]); }
  const use = fields.map((_, j) => R.length > 0 && R.filter(r => r[1][j] === r[1][j]).length >= .6 * R.length), Q = R.filter(r => r[1].every((x, j) => !use[j] || x === x));
  const s = Q.reduce((a, r) => a + r[0], 0), err = Array.from({ length: M }, (_, j) => use[j] && s ? Q.reduce((a, r) => a + r[0] * r[1][j], 0) / s : NaN);
  return { err, n: Q.length, places: new Set(Q.map(r => r[3])).size, hours: new Set(Q.map(r => r[2])).size };
}
// Trust in the models by that fit. The strength comes from a test on 22–25 Dec 2026 (real packages, 58 places): the model that fitted
// the last 6 h better by 0.5–1 / 1–2 / 2–4 kn was the better one in 76 / 81 / 93 % of cases 1–3 h later and 70 / 71 / 79 % 4–6 h later
export const temper = lead => 1 + Math.max(0, Math.min(16, lead - 3)) * .25;
export function weights(err, lead) {
  const ok = err.filter(x => x === x); if (!ok.length) return err.map(() => 1 / err.length);
  const m = Math.min(...ok), avg = ok.reduce((a, x) => a + x, 0) / ok.length, w = err.map(x => Math.exp(-((x === x ? x : avg) - m) / temper(lead))), s = w.reduce((a, x) => a + x, 0); return w.map(x => x / s);
}
// loss[k][j], w[j] → expected loss of every option, the share of trust behind it, and the clearness of the measurements (kn)
export function lean(loss, w, err) {
  const K = loss.length, best = w.map((_, j) => { let b = -1; for (let k = 0; k < K; k++) if (loss[k][j] != null && (b < 0 || loss[k][j] < loss[b][j])) b = k; return b; });
  const exp = loss.map(r => { let s = 0, q = 0; r.forEach((v, j) => { if (v != null) { s += w[j] * v; q += w[j]; } }); return q ? s / q : null; });
  const share = loss.map((_, k) => w.reduce((s, x, j) => s + (best[j] === k ? x : 0), 0)), tot = share.reduce((a, x) => a + x, 0) || 1;
  const e = loss.map((_, k) => { const x = err.filter((v, j) => best[j] === k && v === v); return x.length ? x.reduce((a, v) => a + v, 0) / x.length : NaN; }), o = e.map((v, k) => [v, k]).filter(x => x[0] === x[0]).sort((a, b) => a[0] - b[0]);
  return { best, exp, share: share.map(x => x / tot), err: e, side: o.length > 1 ? o[0][1] : -1, clear: o.length > 1 ? o[1][0] - o[0][0] : 0, pick: exp.reduce((b, v, k) => v != null && (b < 0 || v < exp[b]) ? k : b, -1) };
}
// what every group of models says a station will show at time t: the mean wind of the group
export function groupWind(fields, best, K, p, t) {
  return Array.from({ length: K }, (_, k) => { const v = fields.map((f, j) => best[j] === k ? wind(f, p, t) : null).filter(Boolean); if (!v.length) return null; const m = [0, 1].map(i => v.reduce((s, x) => s + x[i], 0) / v.length); return { u: m[0], v: m[1], spread: v.reduce((s, x) => s + Math.hypot(x[0] - m[0], x[1] - m[1]), 0) / v.length }; });
}
// stations where the groups differ most – the ones worth watching
export function telling(fields, best, K, st, t) {
  return st.map(x => { const g = groupWind(fields, best, K, x.p, t), q = g.filter(Boolean); if (q.length < 2) return null; let d = 0; for (const a of q) for (const b of q) d = Math.max(d, Math.hypot(a.u - b.u, a.v - b.v)); return { ...x, g, diff: d, score: d / (1 + q.reduce((s, a) => s + a.spread, 0) / q.length * .5) * Math.sqrt(x.w) }; }).filter(x => x && x.diff >= 2).sort((a, b) => b.score - a.score);
}
