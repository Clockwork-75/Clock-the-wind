// Clock the RSH – the race itself: the official tracker (CYCA), and the arithmetic of comparing boats. No DOM here (tested in node).
import { FEED, toGo, nm } from './rsh.js';
const H = 3600000, M10 = 600000, OFF = 11 * H;               // race time is AEDT = UTC+11
export const RACES = {
  199: { id: 199, name: '2026', start: Date.UTC(2026, 11, 26, 2), lh: 1154, irc: 1155 },
  185: { id: 185, name: '2025 (prošla utrka)', days: 4, start: Date.UTC(2025, 11, 26, 2), lh: 1051, irc: 1052 },
};
export const snapOf = t => new Date(Math.floor(t / M10) * M10 + OFF).toISOString().slice(0, 16).replace(/[-T:]/g, '');
const loc = s => { const t = Date.parse(s + (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? '' : 'Z')); return t > 0 ? t - OFF : null; };   // race-local date → UTC ms
const num = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
async function get(p) { const r = await fetch(FEED + p, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }

// everybody's position at one moment → { t, live, boats: Map(entry → {...}) }
export function parseStatus(j, race) {
  const boats = new Map(); let t = 0;
  for (const e of j || []) {
    const p = e.position, c = n => (e.categories || []).find(x => x.name === n) || {};
    t = Math.max(t, loc(e.raceTime) || 0);
    const st = p ? p.raceStatus || '' : '', b = { e: e.raceEntryId, lh: c('Line Honours').catPlace || null, irc: c('IRC').catPlace || null, div: c('IRC').division || '', st,
      ret: !!(p && p.isRetired) || /retired/i.test(st), fin: !!(p && p.isFinished) };
    if (p && p.latitude && p.longitude) { b.lat = p.latitude; b.lon = p.longitude; b.sog = num(p.speedOverGround); b.cog = num(p.courseOverGround); b.dtg = p.distanceToGo > 0 ? p.distanceToGo : b.fin ? 0 : toGo(b.lat, b.lon); }
    if (race && e.raceId && e.raceId !== race.id) continue;   // the ghost of the 2017 record sails along in the feed: we draw it ourselves
    boats.set(b.e, b);
  }
  // in the first hours the organiser sends no places yet: until then by the distance to go
  const B = [...boats.values()], est = B.some(b => b.st === 'Racing') && !B.some(b => b.lh); if (est) B.filter(b => b.dtg != null && !b.ret).sort((a, b) => a.dtg - b.dtg).forEach((b, i) => { b.lh = i + 1; });
  return { t: Math.max(t, race ? race.start : 0), boats, est };
}
export async function loadStatus(race, t) { const live = t == null, s = parseStatus(await get(`${race.id}/at/${live ? 'live' : snapOf(t)}/status`), race); if (!live) s.t = Math.floor(t / M10) * M10; s.live = live; return s; }
// a boat's whole track: a position every 10 minutes from the start
export function parseTrack(j, race) {
  const o = [];
  (j || []).forEach((p, i) => { if (p.latitude && p.longitude) { const dtg = p.isFinished ? 0 : p.distanceToGo > 0 ? p.distanceToGo : toGo(p.latitude, p.longitude); if (p.isFinished && o.length && !o[o.length - 1].dtg) return; o.push({ t: race.start + i * M10, lat: p.latitude, lon: p.longitude, sog: num(p.speedOverGround), cog: num(p.courseOverGround), dtg }); } });
  return o;
}
export const loadTrack = async (race, entry, t) => parseTrack(await get(`${race.id}/entries/${entry}/track/at/${t == null ? 'live' : snapOf(t)}`), race);
// results of a category: names, handicap, (projected) corrected time, finish
export function parseResults(j, race) {
  return (j || []).map(r => { const cor = loc(r.correctedTime || ''), ela = loc(r.elapsedTime || ''), fin = loc(r.finishDateTime || '');
    return { e: r.raceEntryId, name: r.nameRace, sail: r.sailNumber, place: r.catPlace || null, div: r.divisionName || '', tcf: r.tcf || null, cor: cor > race.start ? cor - race.start : null, ela: ela > race.start ? ela - race.start : null,
      fin: r.isFinished ? (fin > race.start ? fin : ela > race.start ? ela : null) : null, st: r.status || '', where: r.positionDescription || '' }; });
}
export const loadResults = async (race, cat, t) => parseResults(await get(`${race.id}/categories/${cat}/results/at/${t == null ? 'live' : snapOf(t)}`), race);

// ---------- comparing ----------
// (the official positions come every 10 minutes and 10–15 minutes late: up to half an hour the last one holds)
export function at(tr, t) {      // position and distance to go at any moment (linear between two fixes)
  if (!tr || !tr.length || t < tr[0].t) return null; const z = tr[tr.length - 1]; if (t > z.t + 3 * M10) return z.dtg < 0.5 ? { ...z, t, sog: 0 } : null;
  let i = 1; while (i < tr.length && tr[i].t < t) i++;
  const a = tr[i - 1], b = tr[Math.min(i, tr.length - 1)], f = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0, l = k => a[k] == null || b[k] == null ? a[k] : a[k] + (b[k] - a[k]) * f;
  return { t, lat: l('lat'), lon: l('lon'), dtg: l('dtg'), sog: l('sog'), cog: (f < .5 ? a : b).cog };
}
// what a boat did between two moments: miles made good towards the finish, miles sailed, average speeds
export function between(tr, t0, t1) {
  const z = tr && tr.length ? tr[tr.length - 1].t : t1; if (t1 > z && t1 <= z + 3 * M10) t1 = z;   // the average only to the last position, not to this minute
  const a = at(tr, t0), b = at(tr, t1); if (!a || !b || t1 <= t0) return null;
  let d = 0, p = a, max = 0; for (const q of tr) if (q.t > t0 && q.t < t1) { d += nm(p.lat, p.lon, q.lat, q.lon); p = q; if (q.sog > max) max = q.sog; }
  d += nm(p.lat, p.lon, b.lat, b.lon); const h = (t1 - t0) / H;
  return { made: a.dtg - b.dtg, sailed: d, vmc: (a.dtg - b.dtg) / h, sog: d / h, max, h };
}
// when a boat first had only `dtg` miles left
export function timeAt(tr, dtg) {
  if (!tr || !tr.length) return null;
  for (let i = 0; i < tr.length; i++) if (tr[i].dtg <= dtg) { if (!i) return tr[0].t; const a = tr[i - 1], b = tr[i]; return a.t + (a.dtg - dtg) / ((a.dtg - b.dtg) || 1) * (b.t - a.t); }
  return null;
}
export const GATES = [['Jervis Bay', -35.10, 150.95], ['Montague Is.', -36.25, 150.52], ['Green Cape', -37.26, 150.16], ['Bassov prolaz – sredina', -39.4, 149.35], ['Eddystone Pt.', -41.0, 148.78], ['Freycinet', -42.1, 148.42], ['Tasman Is.', -43.23, 148.02], ['Iron Pot', -43.07, 147.43]]
  .map(([name, lat, lon]) => ({ name, dtg: toGo(lat, lon) }));
// the sections of the course: time over each, average speed towards the finish
export function sections(tr, race, fin = null) {
  const o = []; let t0 = race.start, d0 = tr && tr.length ? tr[0].dtg : 628;
  for (const g of [...GATES, { name: 'Cilj', dtg: 0 }]) {
    const t = g.dtg ? timeAt(tr, g.dtg) : fin; o.push(t == null || t0 == null ? { name: g.name, t: t || null, h: null } : { name: g.name, t, h: (t - t0) / H, kn: (d0 - g.dtg) / ((t - t0) / H || 1) });
    t0 = t; d0 = g.dtg;
  }
  return o;
}
// a computed route (our router) read like a boat's track, with the same distance to go
export const routeTrack = tr => tr.map(p => ({ t: p.t, lat: p.lat, lon: p.lon, sog: p.bsp, dtg: toGo(p.lat, p.lon) }));
