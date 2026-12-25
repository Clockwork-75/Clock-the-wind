// "Vjetar za start" – how the wind fills in towards the race area before the start, without a route. Pure calculation (js/fillingtab.js shows it).
// The estimate is "what is measured now + what the models say will change": in the comparison with measurements the best rule for 1–1.5 h ahead.
const H = 3600000, R = Math.PI / 180, KM = 1.852;
export const km = (a, b) => Math.hypot((b.lat - a.lat) * 111.2, (b.lon - a.lon) * 111.2 * Math.cos((a.lat + b.lat) / 2 * R));
export const bearing = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos((a.lat + b.lat) / 2 * R), b.lat - a.lat) / R + 360) % 360;
export const angle = (a, b) => Math.abs((a - b + 540) % 360 - 180);
export const toVec = (s, d) => [-s * Math.sin(d * R), -s * Math.cos(d * R)], spd = v => Math.hypot(v[0], v[1]), dir = v => (Math.atan2(-v[0], -v[1]) / R + 360) % 360;
const sorted = a => a.slice().sort((x, y) => x - y), q = (a, p) => { const s = sorted(a), i = (s.length - 1) * p, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const add = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f];
// measured at the time t (ms): the nearest reading within tol, never one from the future
export function reading(s, t, tol = 60 * 60000) { let b = null; for (const x of s.s) if (x[0] <= t && t - x[0] <= tol && (!b || x[0] > b[0])) b = x; return b; }
// A station behind a hill or in a bay says little about the wind at sea: compared with the models over the last 12 h it must show at least 60 % of their wind
export function exposed(s, models, t) {
  if (s.kind === 'buoy') return true; const o = [], m = [];
  for (let h = 0; h <= 12; h++) { const x = reading(s, t - h * H); if (!x) continue; const v = Object.values(models).map(f => f(s, x[0])).filter(Boolean).map(spd); if (v.length) { o.push(x[1]); m.push(mean(v)); } }
  return o.length >= 5 && mean(m) > 3 && mean(o) / mean(m) >= .6 && mean(o) / mean(m) <= 1.7;
}
// c = { now, start, field: {lat, lon}, stations: [{ id, name, lat, lon, kind, s: [[t, kn, °]…] }], models: { id: (p, t) => [u, v] | null }, mark, speed: (twa, tws) => kn }
export function analyse(c) {
  const { now, start, field, models } = c, ids = Object.keys(models), near = c.stations.map(s => ({ ...s, km: km(field, s), brg: bearing(field, s) })).filter(s => s.km <= 120), use = [], shade = [];
  // the open sea counts most: a station on land weighs a tenth of a buoy or lighthouse, and one that now shows under 60 % of the models' wind stands
  // in the lee (Komiža and Ruda in a northerly) – checked on 22–25 Dec 2026: with equal weights such stations made the estimate worse than the models alone
  const lee = (s, x) => { const v = ids.map(id => models[id](s, x[0])).filter(Boolean).map(spd); return v.length > 0 && mean(v) >= 6 && x[1] < .6 * mean(v); };
  for (const s of near) { const x = reading(s, now), sea = s.kind === 'buoy' || s.kind === 'lighthouse'; if (!x) continue; if (exposed(s, models, now) && (sea || !lee(s, x))) use.push({ ...s, x, g: sea ? 1 : .1 }); else if (s.km < 40) shade.push(s); }
  // correction of every model: what the exposed stations measure now minus what the model says there, nearer ones count more; without measurements near by it fades out.
  // It holds in full for 3 h and is gone after 9 h: what blows now says nothing about tomorrow
  const fix = {}; for (const id of ids) fix[id] = use.map(s => { const m = models[id](s, s.x[0]); if (!m || s.x[2] == null) return null; const o = toVec(s.x[1], s.x[2]); return { s, r: [o[0] - m[0], o[1] - m[1]] }; }).filter(Boolean);
  const est = (id, p, t) => { const m = models[id](p, t); if (!m) return null; let a = 0, b = 0, w = 1 / 1600; const g = Math.max(0, Math.min(1, (9 - (t - now) / H) / 6)); if (!g) return m; for (const { s, r } of fix[id]) { const d = km(p, s), k = s.g / (d * d + 36); a += r[0] * k; b += r[1] * k; w += k; } return [m[0] + g * a / w, m[1] + g * b / w]; };
  const all = (p, t) => ids.map(id => est(id, p, t)).filter(Boolean), mid = (p, t) => { const v = all(p, t); return v.length ? { s: q(v.map(spd), .5), d: dir([mean(v.map(x => x[0])), mean(v.map(x => x[1]))]), lo: Math.max(0, q(v.map(spd), .1) - 1.5), hi: q(v.map(spd), .9) + 1.5, n: v.length } : null; };
  const own = use.filter(s => s.km <= 12).sort((a, b) => a.km - b.km)[0] || null, at0 = own ? { s: own.x[1], d: own.x[2] } : mid(field, now), at = mid(field, start); if (!at0 || !at) return { ok: false, why: 'Prognoza ne pokriva vrijeme starta.' };
  const curve = []; for (let t = now; t <= Math.max(start + 1.5 * H, now + 3 * H); t += 10 * 60000) { const m = mid(field, t); if (m) curve.push({ t, ...m }); }
  const horizon = curve.filter(x => x.t <= start + 1.5 * H), peak = horizon.reduce((a, x) => x.s > a.s ? x : a, horizon[0]), grow = peak.s - at0.s;
  // "filled in" = most of the expected rise is here
  const kind = grow >= 3 && peak.s >= 7 ? 'puni' : at0.s - q(horizon.map(x => x.s), 0) >= 3 && horizon[horizon.length - 1].s < at0.s - 2.5 ? 'slabi' : 'stoji', thr = Math.round(at0.s + Math.max(2.5, .65 * grow));
  let eta = null; if (kind === 'puni') { const T = ids.map(id => { for (const { t } of curve) { const v = est(id, field, t); if (v && spd(v) >= thr) return t; } return null; }), ok = T.filter(Boolean); if (ok.length >= ids.length / 2) { const lo = q(ok, .15), hi = Math.max(q(ok, .85), lo + 20 * 60000); eta = { lo, hi, mid: q(ok, .5), n: ok.length, of: ids.length }; } }
  // what the models themselves said for the start, before any correction, and which part of the race area gets more (3 NM from its middle)
  const rv = ids.map(id => models[id](field, start)).filter(Boolean), raw = rv.length ? { lo: Math.min(...rv.map(spd)), hi: Math.max(...rv.map(spd)), s: q(rv.map(spd), .5), d: dir([mean(rv.map(v => v[0])), mean(rv.map(v => v[1]))]), n: rv.length } : null;
  const off = d => ({ lat: field.lat + 3 * KM / 111.2 * Math.cos(d * R), lon: field.lon + 3 * KM / (111.2 * Math.cos(field.lat * R)) * Math.sin(d * R) }), P = [0, 45, 90, 135, 180, 225, 270, 315].map(d => ({ d, w: mid(off(d), start) })).filter(x => x.w), most = P.reduce((a, x) => !a || x.w.s > a.w.s ? x : a, null), least = P.reduce((a, x) => !a || x.w.s < a.w.s ? x : a, null), part = most ? { d: most.d, s: most.w.s, diff: most.w.s - least.w.s } : null;
  // evidence: the stations towards the side the wind comes from
  const from = at.d, row = s => { const a = s.x, b = reading(s, now - H, 25 * 60000), h = reading(s, now - H / 2, 20 * 60000), up = b ? a[1] - b[1] : null, same = a[2] != null && angle(a[2], from) <= 50; return { s, now: a, half: h, hour: b, up, same, state: same && a[1] >= thr * .9 && kind === 'puni' ? 'stigao' : up != null && up >= 1.5 ? 'raste' : up != null && up <= -1.5 ? 'slabi' : 'miran', other: !same && a[1] >= 3 }; };
  const rows = use.filter(s => s !== own && angle(s.brg, from) <= 65).sort((a, b) => b.km - a.km).map(row), field0 = own && row(own);
  const here = rows.filter(r => r.state === 'stigao'), rise = rows.filter(r => r.state === 'raste'), said = mid0(models, own || field, own ? own.x[0] : now), behind = said == null ? null : at0.s - said;
  // confidence, said plainly: every reason is shown
  const why = []; let pts = 0; const spread = eta ? (eta.hi - eta.lo) / 60000 : null;
  if (eta) { const good = eta.n >= .8 * eta.of && spread <= 50; pts += good; why.push([good, `${eta.n} od ${eta.of} modela vidi porast, razlika među njima ${Math.round(spread)} min`]); } else { const good = at.hi - at.lo <= 7; pts += good; why.push([good, `modeli se za start razlikuju ${Math.round(at.hi - at.lo - 3)} čv`]); }
  if (kind === 'puni') { const g = here.length > 0; pts += g; why.push([g, g ? `${here.map(r => r.s.name).slice(0, 3).join(', ')}: vjetar je već tamo` : 'niti jedna postaja s te strane još nema novi vjetar']); }
  if (field0 && field0.up != null) { const g = kind === 'puni' ? field0.up >= 1 : Math.abs(field0.up) < 3; pts += g; why.push([g, `${own.name}, na samom polju: ${sign(field0.up)} čv u zadnjih sat vremena`]); } else why.push([false, own ? `${own.name}: nema mjerenja od prije sat vremena` : 'na samom polju nema mjerenja']);
  const conf = pts >= 3 || kind !== 'puni' && pts >= 2 ? 'dobra' : pts === 2 || kind !== 'puni' && pts === 1 ? 'srednja' : 'slaba';
  const advice = advise(c, mid, from, at);
  // stations along the way (within 8 NM of the whole course), in the order the boat passes them, with what is expected there at that time
  const line = c.route && c.route.length > 1 ? c.route : c.mark ? [field, c.mark] : [], along = []; if (line.length > 1) { let sum = 0; const v = advice && advice.base ? advice.D / (advice.base / 60) : Math.max(4, c.speed ? c.speed(90, at.s) : 6);
    const seen = new Map(); for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], L = km(a, b), h = bearing(a, b); for (const s of near) { const d = km(a, s), g = (bearing(a, s) - h) * R, u = Math.max(0, Math.min(L, d * Math.cos(g))), off = Math.hypot(d * Math.sin(g), d * Math.cos(g) - u); if (off <= 8 * KM && (!seen.has(s.id) || seen.get(s.id).off > off)) seen.set(s.id, { s, off, nm: (sum + u) / KM, d }); } sum += L; }
    for (const x of seen.values()) { const a = reading(x.s, now); if (!a) continue; const t = start + x.nm / v * H, open = use.some(q => q.id === x.s.id); along.push({ ...x, now: a, hour: reading(x.s, now - H, 25 * 60000), t, open, then: open ? mid(x.s, t) : null }); } along.sort((a, b) => a.nm - b.nm); }
  return { ok: true, now, start, at0, at, curve, kind, thr, peak, eta, from, raw, part, rows, own, field0, shade, use, behind, said, conf, why, here, rise, along, advice };
}
const mid0 = (models, p, t) => { const v = Object.values(models).map(f => f(p, t)).filter(Boolean).map(spd); return v.length ? q(v, .5) : null; }, sign = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(0);
const move = (p, h, nm) => ({ lat: p.lat + nm * KM / 111.2 * Math.cos(h * R), lon: p.lon + nm * KM / (111.2 * Math.cos(p.lat * R)) * Math.sin(h * R) }), turn = (a, b) => (b - a + 540) % 360 - 180;
// The first hour decides the place in the fleet: the wind on the way of the boat at the start and every 15 min, and 1.5 NM to the left and right of it;
// then with the boat's polar whether 5 or 10° above or below the course for that hour pays off at the first mark
function advise(c, mid, from, at) {
  const { field, mark, speed, start } = c; if (!mark || !speed) return null; const D = km(field, mark) / KM, crs = bearing(field, mark), diff = turn(crs, from), twa0 = Math.abs(diff); if (D < 1) return null;
  const beat = twa0 < 50, s = diff >= 0 ? 1 : -1, best = w => { let v = 0; for (let a = 34; a < 60; a += 2) v = Math.max(v, speed(a, w) * Math.cos(a * R)); return v; };
  const sail = (up, keep) => { let p = field, t = start; const way = []; for (let i = 0; i < 500; i++) { if (keep) way.push({ t, ...p }); const left = km(p, mark) / KM; if (left < .15) return keep ? { way, end: t } : t; const h = up && t < start + H ? crs + s * up : bearing(p, mark), w = mid(p, t); if (!w) return keep ? { way, end: null } : null; const twa = angle(h, w.d), v = twa < 48 ? best(w.s) / Math.cos(Math.min(twa, 40) * R) * .98 : speed(twa, w.s); if (!(v > .3)) return keep ? { way, end: null } : null; const dt = Math.min(5 / 60, left / v); p = move(p, h, v * dt); t += dt * H; } return keep ? { way, end: null } : null; };
  const { way, end } = sail(0, true), pos = t => { let b = way[0]; for (const x of way) if (Math.abs(x.t - t) < Math.abs(b.t - t)) b = x; return b; }, last = way[way.length - 1].t;
  const hour = [0, 15, 30, 45, 60].map(m => start + m * 60000).filter(t => t <= last + 5 * 60000).map(t => { const p = pos(t), w = mid(p, t), l = mid(move(p, crs - 90, 1.5), t), r = mid(move(p, crs + 90, 1.5), t); return w && l && r ? { t, p, w, l: l.s, r: r.s, nm: km(field, p) / KM } : null; }).filter(Boolean); if (hour.length < 2) return null;
  const e = hour[hour.length - 1], late = hour.slice(1), side = mean(late.map(x => x.r - x.l)), shift = turn(hour[0].w.d, e.w.d), out = { beat, crs, D, twa: twa0, up: s > 0 ? 'desno' : 'lijevo', hour, way, side, shift, rise: e.w.s - hour[0].w.s, base: end && (end - start) / 60000 };
  if (!beat && end) { const L = [5, 10, -5, -10].map(up => { const x = angle(crs + s * up, from) < 48 ? null : sail(up); return x && { up, gain: (end - x) / 60000 }; }).filter(Boolean); out.L = L; if (L.length) { out.best = L.reduce((a, x) => x.gain > a.gain ? x : a); out.high = L.find(x => x.up === 5) || null; out.pays = out.best.gain >= Math.max(1, .015 * out.base); } }
  return out;
}
// half an hour before the start: does the earlier report still hold?
export function compare(a, b) { if (!a || !a.ok || !b.ok) return null; const ds = b.at.s - a.at.s, dd = angle(a.at.d, b.at.d), dt = a.eta && b.eta ? (b.eta.mid - a.eta.mid) / 60000 : null; return { ds, dd, dt, holds: Math.abs(ds) <= 3 && dd <= 30 && (a.kind === b.kind || b.at0.s >= a.thr - 1) }; }
