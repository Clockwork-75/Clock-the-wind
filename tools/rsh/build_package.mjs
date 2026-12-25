// Clock the RSH – forecast package for the Sydney–Hobart waters → rsh/data/latest.json + models/<id>.ctw + index.json + points.json
// (same files as the Adriatic package). Every model comes from tools/rsh/om_models.py; they run side by side.
// Usage: CTW_PY=<python with omfiles> node tools/rsh/build_package.mjs rsh/data
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { gribToField } from '../../js/grib.js';
import { exportPackage } from '../../js/direct.js';
import { sample, fillTimeGaps, lastTime } from '../../js/field.js';
import { MODEL_INFO, BBOX, WIDE } from '../../js/rsh.js';
const OUT = process.argv[2] || 'rsh/data', MD = join(OUT, 'models'); mkdirSync(MD, { recursive: true });
const H = 3600000, t0 = Math.floor(Date.now() / H) * H - H, t1 = t0 + (+process.env.RSH_DAYS || 9) * 24 * H, HERE = dirname(new URL(import.meta.url).pathname);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
function py(m, box) {
  return new Promise((res, rej) => {
    const out = `/tmp/rsh_${m}.bin`, p = spawn(process.env.CTW_PY || 'python3', [join(HERE, 'om_models.py'), m, t0, t1, box.s, box.n, box.w, box.e, out].map(String), { timeout: 8 * 60000 });
    let e = ''; p.stderr.on('data', d => { e += d; }); p.stdout.on('data', () => {});
    p.on('error', rej); p.on('close', c => { log(e.trim()); c === 0 ? res(read(out)) : rej(new Error(e.trim().split('\n').pop() || 'greška')); });
  });
}
function read(f) {
  const buf = readFileSync(f), hl = buf.readUInt32LE(4), hdr = JSON.parse(buf.toString('utf8', 8, 8 + hl)), n = hdr.grid.ni * hdr.grid.nj, base = 8 + hl;
  return { hdr, msgs: hdr.msgs.map((m, k) => ({ name: m.name, valid: m.valid, grid: hdr.grid, vals: new Float32Array(buf.buffer.slice(buf.byteOffset + base + k * n * 4, buf.byteOffset + base + (k + 1) * n * 4)) })) };
}
const fields = {}, errors = [];
const only = process.env.RSH_ONLY && process.env.RSH_ONLY.split(',');
const jobs = MODEL_INFO.filter(m => !only || only.includes(m.src)).map(async m => {
  try { const { hdr, msgs } = await py(m.src, m.wide ? WIDE : BBOX); const f = gribToField(msgs, null, m.id); f.run = { runInit: hdr.run }; f.meta = { id: m.id, name: m.name, res: m.res, color: m.color, note: m.note }; fields[m.id] = f; }
  catch (e) { errors.push(`${m.name}: ${e.message}`); log('!!', m.name, e.message); }
});
let marine = null;
jobs.push((async () => {
  // waves (3 h) and currents (East Australian Current and the tide) on Copernicus' 1/12° grid
  const [w, c] = await Promise.allSettled([py('waves', BBOX), py('currents', BBOX)]);
  const ok = [w, c].filter(x => x.status === 'fulfilled').map(x => x.value); [w, c].forEach((x, i) => { if (x.status !== 'fulfilled') { errors.push((i ? 'struje: ' : 'valovi: ') + x.reason.message); } });
  if (!ok.length) return;
  const g = ok[0].hdr.grid, N = g.ni * g.nj, times = [...new Set(ok.flatMap(x => x.msgs.map(m => m.valid)))].sort((a, b) => a - b), vars = {};
  for (const k of ['wave', 'waveDir', 'wavePer', 'cu', 'cv']) vars[k] = new Float32Array(times.length * N).fill(NaN);
  for (const x of ok) for (const m of x.msgs) { const o = times.indexOf(m.valid) * N, k = m.name === 'cu' || m.name === 'cv' ? 1.943844 : 1; for (let i = 0; i < N; i++) vars[m.name][o + i] = m.vals[i] * k; }
  marine = { lat0: g.la1, lon0: g.lo1, dlat: g.dj, dlon: g.di, nx: g.ni, ny: g.nj, model: 'marine', times, vars };
})());
await Promise.all(jobs);
const models = MODEL_INFO.map(m => m.id).filter(id => fields[id]);
if (!models.length) { console.error('Nijedan model', errors); process.exit(1); }
const times = []; for (let t = t0; t <= t1; t += H) times.push(t);
fields.marine = marine || { lat0: BBOX.s, lon0: BBOX.w, dlat: 1, dlon: 1, nx: 1, ny: 1, times, vars: Object.fromEntries(['wave', 'waveDir', 'wavePer', 'cu', 'cv'].map(k => [k, new Float32Array(times.length).fill(NaN)])) };
const set = { id: 'rsh-' + Date.now(), created: Date.now(), bbox: BBOX, quality: 'cloud', source: 'cloud', mode: 'forecast', window: { t0, t1 }, models, empty: [], errors, times };
const index = { created: set.created, window: set.window, models: [], errors };
for (const id of [...models, 'marine']) {
  const f = fields[id], b = await exportPackage({ ...set, id: set.id + ':' + id, models: id === 'marine' ? [] : [id], fields: { [id]: f } });
  writeFileSync(join(MD, id + '.ctw'), Buffer.from(await b.arrayBuffer()));
  index.models.push({ id, mb: +(b.size / 1048576).toFixed(1), run: f.run && f.run.runInit, until: f.validUntil || f.times[f.times.length - 1], name: f.meta && f.meta.name });
}
writeFileSync(join(MD, 'index.json'), JSON.stringify(index)); writeFileSync(join(OUT, 'latest.json'), JSON.stringify(index));
log('Po modelima:', index.models.map(m => `${m.id} ${m.mb} MB do ${new Date(m.until).toISOString().slice(5, 13)}z`).join(', '), errors);
// the models' wind at the measurement places, every hour for 72 h (for scoring them against what is then measured)
const PL = JSON.parse(readFileSync(join(HERE, 'stations.json'), 'utf8')).map(p => ({ id: 'b:' + p.wmo, lat: p.lat, lon: p.lon }));
const h0 = Math.ceil(Date.now() / H) * H - H, pts = { created: set.created, t0: h0, step: H, places: PL.map(p => p.id), uv: true, models: {} };
for (const id of models) {
  const f = fields[id], o = [], end = lastTime(f), rows = []; fillTimeGaps(f);
  for (let k = 0; k <= 72; k++) rows.push(h0 + k * H > end + H ? PL.map(() => null) : PL.map(p => { sample(f, ['u', 'v'], p.lat, p.lon, h0 + k * H, o); return o[0] === o[0] ? [Math.round(o[0] * 10) / 10, Math.round(o[1] * 10) / 10] : null; }));
  pts.models[id] = rows;
}
writeFileSync(join(MD, 'points.json'), JSON.stringify(pts)); log(`Točke mjerenja: ${PL.length} mjesta × ${models.length} modela`);
