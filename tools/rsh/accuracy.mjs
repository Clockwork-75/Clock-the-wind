// Clock the RSH – the accuracy of the models hour by hour, on the server: accuracy.mjs <folder with models/> <obs folder>
// Adds the hours the current package covers to <obs folder>/acc.json (js/accuracy.js does the comparing, the app only ranks).
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { importPackage } from '../../js/direct.js'; import { Polar } from '../../js/polar.js'; import { RACES, loadStatus } from '../../js/race.js'; import { MODEL_INFO } from '../../js/rsh.js'; import * as AC from '../../js/accuracy.js';
const [, , dir, obsDir] = process.argv, H = 3600000, race = RACES[199], J = f => JSON.parse(readFileSync(f)), F = J(new URL('../../rsh/data/fleet.json', import.meta.url)), now = Date.now();
const load = id => { const f = `${dir}/models/${id}.ctw`; if (!existsSync(f)) return null; const b = readFileSync(f), r = b[0] === 0x1f ? gunzipSync(b) : b; return importPackage(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)).fields[id]; };
const obs = J(`${obsDir}/obs.json`), old = existsSync(`${obsDir}/acc.json`) ? J(`${obsDir}/acc.json`) : { hours: {} }, fields = {}; for (const m of MODEL_INFO) { const f = load(m.id); if (f) fields[m.id] = f; }
const marine = load('marine'), pol = new Map(F.boats.filter(b => b.entry).map(b => [b.entry, new Polar(F.polars[b.polar], b.name)])), t0 = Math.min(...Object.values(fields).map(f => f.times[0])); let n = 0;
for (let t = Math.ceil(t0 / H) * H; t <= now - 10 * 60000; t += H) {
  if (old.hours[t] && t < now - 4 * H) continue;           // measurements still arrive for a few hours
  let boats = []; if (t > race.start + H / 2) try { boats = [...(await loadStatus(race, t)).boats.values()].map(b => ({ ...b, pol: pol.get(b.e) })); } catch (e) { console.log('tracker', new Date(t).toISOString(), e.message); if (old.hours[t]) continue; }
  const at = boats.filter(b => b.lat != null && !b.fin && !b.ret), r = AC.scoreHour(fields, AC.stationObs(obs.places, obs.series, t, at), boats, marine, t); if (Object.keys(r).length) { old.hours[t] = r; n++; }
}
for (const t in old.hours) if (+t < now - 10 * 24 * H) delete old.hours[t];
writeFileSync(`${obsDir}/acc.json`, JSON.stringify({ made: now, hours: old.hours }));
const R = AC.rank(old.hours, now); console.log(`točnost: ${n} sati izračunato, ${Object.keys(old.hours).length} ukupno;`, R.list.map(r => `${r.id.slice(4)} ${r.s ? r.s.err.toFixed(1) : '–'} kn ${r.b ? 'flota ' + r.b.fit.toFixed(2) : ''} (${r.x.toFixed(2)})`).join(', '));
