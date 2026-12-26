// Clock the RSH – the whole fleet routed by every model, on a server: before the start from the start lines, during the race
// from everybody's real position on the official tracker. Same router and same polars as in the app; the app only shows it.
//   node tools/rsh/fleet_sim.mjs <folder with models/> <previous fleet.json or -> <out.json> [minutes to spend] [boats, for a test]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { cpus } from 'node:os';
import { importPackage } from '../../js/direct.js'; import { routingMask } from '../../js/bathy.js'; import { route } from '../../js/router.js'; import { Polar } from '../../js/polar.js';
import { START, REGATTAS, MODEL_INFO, marksAhead } from '../../js/rsh.js'; import { RACES, loadStatus } from '../../js/race.js';
const root = new URL('../../', import.meta.url), F = JSON.parse(readFileSync(new URL('rsh/data/fleet.json', root))), gz = f => { const b = readFileSync(f); const r = b[0] === 0x1f ? gunzipSync(b) : b; return r.buffer.slice(r.byteOffset, r.byteOffset + r.length); };
const load = (dir, id) => { const f = `${dir}/models/${id}.ctw`; return existsSync(f) ? importPackage(gz(f)).fields[id] : null; };
if (!isMainThread) {
  const buf = gz(new URL('rsh/data/depth.bin.gz', root)), dv = new DataView(buf), b = { NR: dv.getUint32(4, true), NC: dv.getUint32(8, true), lat0: dv.getFloat64(12, true), lat1: dv.getFloat64(20, true), lon0: dv.getFloat64(28, true), lon1: dv.getFloat64(36, true) };
  b.dlat = (b.lat1 - b.lat0) / b.NR; b.dlon = (b.lon1 - b.lon0) / b.NC; b.codes = new Uint8Array(buf, 44); const mask = routingMask(b, 7), marine = load(workerData, 'marine'), W = {}, P = {};
  parentPort.on('message', ({ mid, i, marks, t0 }) => {
    const x = F.boats[i], wind = W[mid] || (W[mid] = load(workerData, mid)), polar = P[i] || (P[i] = new Polar(F.polars[x.polar], x.name)); let r;
    try { r = route({ wind, marine, polar, mask, marks, startTime: t0, opts: { efficiency: 0.95, tackPenaltySec: 25, gybePenaltySec: 20, useCurrents: true, wavePenalty: true, maxHours: 200, long: true, secMin: 1, headSpan: 110, sectorDeg: 2, prune: 'sea', dtMin: 30, headingStep: 5, sails: false, waveScale: x.loa ? Math.max(0.35, Math.min(1.3, 12 / x.loa)) : 1 } }); } catch (e) { r = { ok: false, error: String(e) }; }
    let last = 0; const thin = r.ok && r.track.filter((p, k, a) => { const keep = k === 0 || k === a.length - 1 || p.t - last >= 2 * 3600000; if (keep) last = p.t; return keep; });
    parentPort.postMessage({ mid, i, err: r.ok ? null : r.error || r.reason || 'bez rute', eta: r.eta, up: r.ok ? r.stats.pctUp : null, max: r.ok ? r.stats.maxTws : null, tr: r.ok ? thin.map(p => [Math.round(p.t / 1000), +p.lat.toFixed(3), +p.lon.toFixed(3)]) : null });
  });
} else {
  const [, , dir, prev, out, mins = '15', only] = process.argv, T0 = Date.now(), old = prev !== '-' && existsSync(prev) ? JSON.parse(readFileSync(prev)) : null;
  let pos = null; if (Date.now() > START + 10 * 60000) { pos = await loadStatus(RACES[199], null); if (![...pos.boats.values()].some(b => b.lat != null)) { console.error('Utrka traje, a tracker nema pozicija – ostaje prethodno'); process.exit(3); } }
  const jobs = F.boats.map((b, i) => { const s = pos && pos.boats.get(b.entry); if (only && i >= +only || pos && (!s || s.lat == null || s.fin || s.ret)) return null;
    return { i, marks: pos ? [{ name: b.name, lat: s.lat, lon: s.lon }, ...marksAhead(s.lat, s.lon)] : REGATTAS[0].stages[b.line - 1].marks }; }).filter(Boolean);
  if (!jobs.length) { console.error('Nema više brodova na stazi'); process.exit(3); }
  const idx = JSON.parse(readFileSync(`${dir}/models/index.json`)).models, t0 = pos ? Math.floor(Math.max(pos.t, Date.now() - 20 * 60000) / 60000) * 60000 : START, mids = MODEL_INFO.map(m => m.id).filter(id => idx.some(m => m.id === id && m.until > t0 + 36 * 3600000));
  const list = mids.flatMap(mid => jobs.map(j => ({ mid, ...j, t0 }))), models = Object.fromEntries(mids.map(m => [m, { run: idx.find(x => x.id === m).run, boats: {}, bad: 0 }])), end = T0 + mins * 60000; let k = 0;
  await Promise.all(Array.from({ length: Math.max(1, cpus().length) }, () => new Promise((res, rej) => {
    const w = new Worker(new URL(import.meta.url), { workerData: dir }), next = () => { if (k >= list.length || Date.now() > end) { w.terminate(); return res(); } w.postMessage(list[k++]); };
    w.on('error', rej); w.on('message', m => { const M = models[m.mid], b = F.boats[m.i]; if (m.err) { M.bad++; if (M.bad < 3) console.log(m.mid, b.name, m.err); } else M.boats[b.entry || b.id] = { eta: m.eta, up: m.up, max: m.max, tr: m.tr }; next(); }); next();
  })));
  for (const m of mids) { const n = Object.keys(models[m].boats).length; if (!n || n + models[m].bad < jobs.length) { console.log(m, n, 'ruta – model se izostavlja (prognoza ne seže do cilja ili nije stigao na red)'); delete models[m]; } else console.log(m, n, 'brodova, bez rute', models[m].bad, '· prvi', new Date(Math.min(...Object.values(models[m].boats).map(b => b.eta))).toISOString().slice(5, 16)); }
  if (!Object.values(models).some(m => Object.keys(m.boats).length)) { console.error('Nijedan model'); process.exit(1); }
  const o = { made: Date.now(), t0, pre: !pos, models }; o.start = pos ? old && (old.start || old.pre && old.models) || null : null;   // what we expected before the start stays for comparison
  if (o.start === null) delete o.start; writeFileSync(out, JSON.stringify(o)); console.log('gotovo', Math.round((Date.now() - T0) / 1000), 's,', (JSON.stringify(o).length / 1e6).toFixed(2), 'MB');
}
