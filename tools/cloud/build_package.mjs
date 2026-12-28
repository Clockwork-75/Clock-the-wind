// Clock the Wind – cloud forecast package builder.
// Runs on GitHub Actions (or any machine with Node 20+ and bzip2): downloads open-data GRIBs straight from
// DWD (ICON-D2, ICON-EU), DHMZ (ALADIN-HR), GeoSphere Austria (C-LAEF 1 km), Météo-France (ARPEGE), ECMWF (IFS 0.25°), NOAA (GFS) and ItaliaMeteo (ICON-2I 2.2 km), plus waves/currents
// (and, if MeteoHub fails, ICON-2I) from Open-Meteo, crops everything to the Adriatic and writes one compact package (data/latest.ctw).
// No API limits apply to the open-data sources.  Usage: node tools/cloud/build_package.mjs data/latest.ctw
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { decodeGrib, cropMsg, gribToField } from '../../js/grib.js';
import { exportPackage, importPackage, globalSteps } from '../../js/direct.js';
import { gunzipSync } from 'node:zlib';
import { downloadForecast, fetchOpenMeteoMarine, gridFor, MARINE_STEP } from '../../js/forecast.js';

const OUT = process.argv[2] || 'data/latest.ctw';
const BBOX = { s: 41.8, n: 45.9, w: 12.2, e: 19.8 };
// ECMWF and GFS (0.25°) also cover the wider Mediterranean, so the wind is there when you zoom out; the regional
// models (ICON-D2/EU/2I) and waves stay on the Adriatic
const WIDE = { s: 30.0, n: 46.5, w: -6.0, e: 36.5 };
const H = 3600000;
const HOURS = +(process.env.CTW_HOURS || 360);   // 15 days: ECMWF to 360 h, GFS to 384 h (6-hourly after 144/120 h); ICON 48/120 h
const t0 = Math.floor(Date.now() / H) * H - H, t1 = t0 + HOURS * H;
const pad = (n, l) => String(n).padStart(l, '0');
const ymd = t => { const d = new Date(t); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1, 2)}${pad(d.getUTCDate(), 2)}`; };
const hh = t => pad(new Date(t).getUTCHours(), 2);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const UA = { 'User-Agent': 'ClockTheWind-cloud/1.0 (sailing routing; github actions)' };

async function get(url, headers = {}, tries = 3) {
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers } });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status === 404) return null;
    } catch { /* retry */ }
    await new Promise(res => setTimeout(res, 1500 * (k + 1)));
  }
  return null;
}
const exists = async url => { try { const r = await fetch(url, { method: 'HEAD', headers: UA }); return r.ok; } catch { return false; } };
const bunzip = buf => { const r = spawnSync('bzip2', ['-dc'], { input: buf, maxBuffer: 512 * 1024 * 1024 }); return r.status === 0 ? r.stdout : null; };
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }
const toAB = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

// name: what the file holds when its own code says nothing we know (DWD 'lpi'), or to tell ECMWF's CAPE apart
function addMsgs(buf, msgs, box = BBOX, name = null) { for (const m of decodeGrib(toAB(buf), name ? { name } : {})) { const c = cropMsg(m, box); if (c) msgs.push(c); } }

// the regular-grid file the Python helpers write (icon_native.py, claef.py, icon2i.py): 'CTWN', header length, JSON header, Float32 fields
function readCTWN(tmp) {
  const buf = readFileSync(tmp), hl = buf.readUInt32LE(4), hdr = JSON.parse(buf.toString('utf8', 8, 8 + hl));
  const n = hdr.grid.ni * hdr.grid.nj, base = 8 + hl;
  const msgs = hdr.msgs.map((m, k) => ({ name: m.name, valid: m.valid, grid: hdr.grid, vals: new Float32Array(buf.buffer.slice(buf.byteOffset + base + k * n * 4, buf.byteOffset + base + (k + 1) * n * 4)) }));
  return { hdr, msgs };
}

// ---------------- DWD ICON (D2 / EU) ----------------
// Since December 2026 DWD publishes ICON only on its native triangular grid (weather/nwp/v1/…, CCSDS-packed GRIB2).
// tools/cloud/icon_native.py (eccodes) reads it and puts it on a regular lat-lon grid over the Adriatic.
async function dwd(kind) {
  const tmp = `/tmp/icon_${kind}.bin`;
  const r = spawnSync('python3', [join(dirname(new URL(import.meta.url).pathname), 'icon_native.py'), kind, String(t0), String(t1), String(BBOX.s), String(BBOX.n), String(BBOX.w), String(BBOX.e), tmp], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.stderr) log(r.stderr.trim());
  if (r.status !== 0) throw new Error((r.stderr || r.error && r.error.message || 'icon_native.py').trim().split('\n').pop());
  const { hdr, msgs } = readCTWN(tmp);
  log(`ICON-${kind.toUpperCase()} run ${ymd(hdr.run)} ${hh(hdr.run)}z: ${msgs.length} polja`);
  const f = gribToField(msgs, null, kind === 'd2' ? 'dir_icon_d2' : 'dir_icon_eu'); f.run = { runInit: hdr.run }; return f;
}

// ---------------- GeoSphere Austria C-LAEF 1 km (open data, CC BY 4.0) ----------------
// domain AlpeAdria down to 43.0° N (Kvarner, northern and central Dalmatia, Vis, Jabuka); runs every 3 h, ~60 h, hourly.
// tools/cloud/claef.py fetches u, v and gusts at 10 m from GeoSphere's dataset API (NetCDF) – since 7.4.2 the full 1 km grid.
const CLAEF_BOX = { s: 43.0, n: BBOX.n, w: BBOX.w, e: 17.8 };   // east of 17.8° E there is no sea north of 43° N
async function claef() {
  const tmp = '/tmp/claef.bin';
  const r = spawnSync('python3', [join(dirname(new URL(import.meta.url).pathname), 'claef.py'), String(CLAEF_BOX.s), String(CLAEF_BOX.n), String(CLAEF_BOX.w), String(CLAEF_BOX.e), '1', tmp], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 5 * 60000 });
  if (r.stderr) log(r.stderr.trim());
  if (r.status !== 0) throw new Error((r.error && r.error.message || r.stderr || 'claef.py').trim().split('\n').pop());
  const { hdr, msgs } = readCTWN(tmp);
  const f = gribToField(msgs.filter(m => m.valid >= t0 - H), null, 'dir_claef'); f.run = { runInit: hdr.run };
  f.meta = CLAEF_META;
  return f;
}
const CLAEF_META = { id: 'dir_claef', name: 'C-LAEF', res: '1 km · GeoSphere', color: '#c6ff00', note: 'GeoSphere Austria C-LAEF 1 km (CC BY 4.0) – Jadran sjeverno od 43° N (Kvarner – Vis, Jabuka), ~60 h, svaki sat' };

// ---------------- ItaliaMeteo ICON-2I 2.2 km (MeteoHub open data, CC BY 4.0) ----------------
// whole Adriatic, runs 00 and 12 UTC, 72 h, hourly. tools/cloud/icon2i.py reads the GRIB files of the model's own grid;
// until 7.5 ICON-2I came through Open-Meteo, only ~30×17 points for the whole Adriatic (its limit of calls).
// Besides the wind: rain, CAPE and lightning potential (LPI) – no other model of the package has LPI.
const ICON2I = 'italia_meteo_arpae_icon_2i';
async function icon2i() {
  const tmp = '/tmp/icon2i.bin';
  const extra = process.env.CTW_2I_EXTRA ?? 'TOT_PREC,CAPE_ML,LPI';
  const r = spawnSync('python3', [join(dirname(new URL(import.meta.url).pathname), 'icon2i.py'), String(BBOX.s), String(BBOX.n), String(BBOX.w), String(BBOX.e), tmp, extra], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 12 * 60000 });
  if (r.stderr) log(r.stderr.trim());
  if (r.status !== 0) throw new Error((r.stderr || r.error && r.error.message || 'icon2i.py').trim().split('\n').pop());
  const { hdr, msgs } = readCTWN(tmp);
  const f = gribToField(msgs.filter(m => m.valid >= t0 - H), null, ICON2I); f.run = { runInit: hdr.run };
  return f;
}

// ---------------- ECMWF open data (IFS 0.25°) ----------------
async function ecmwf() {
  const base = (run, h) => `https://data.ecmwf.int/forecasts/${ymd(run)}/${hh(run)}z/ifs/0p25/oper/${ymd(run)}${hh(run)}0000-${h}h-oper-fc`;
  const need = r => Math.max(144, Math.min(360, Math.ceil((t1 - r) / H / 6) * 6));   // the run must be published that far
  let run = Math.floor((Date.now() - 7 * H) / (12 * H)) * 12 * H;
  for (let k = 0; k < 3 && !(await exists(base(run, need(run)) + '.index')); k++) run -= 12 * H;
  const steps = globalSteps('ecmwf', run, t0, t1, 3);
  const msgs = [];
  await pool(steps, 6, async h => {
    const idx = await get(base(run, h) + '.index'); if (!idx) return;
    // gusts: '10fg' (max since the previous step) – later steps can carry it under another name ('10fg3', '10fg6');
    // take whichever the step has, otherwise the gusts end early and the map would show stale ones
    const idxs = idx.toString().trim().split('\n').map(l => JSON.parse(l));
    const g = ['10fg', '10fg3', '10fg6', 'i10fg'].find(n => idxs.some(j => j.param === n));
    // rain: 'tprate' (rate, kg/m²/s → mm/h); thunderstorms: 'mucape' (most-unstable CAPE)
    const want = new Set(['10u', '10v', 'msl', '2t', '2d', 'tprate', 'mucape', ...(g ? [g] : [])]);
    const RN = { tprate: 'precipRate', mucape: 'cape' };
    for (const j of idxs.filter(j => want.has(j.param))) {
      const b = await get(base(run, h) + '.grib2', { Range: `bytes=${j._offset}-${j._offset + j._length - 1}` });
      if (b) addMsgs(b, msgs, WIDE, RN[j.param] || null);
    }
  });
  log(`ECMWF run ${ymd(run)} ${hh(run)}z: ${msgs.length} polja`);
  const f = gribToField(msgs, null, 'dir_ecmwf'); f.run = { runInit: run }; return f;
}

// ---------------- NOAA GFS (server-side subset) ----------------
async function gfs() {
  const b = WIDE;
  const url = (run, h) => `https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?dir=%2Fgfs.${ymd(run)}%2F${hh(run)}%2Fatmos&file=gfs.t${hh(run)}z.pgrb2.0p25.f${pad(h, 3)}&var_UGRD=on&var_VGRD=on&var_GUST=on&var_PRMSL=on&var_RH=on&var_TMP=on&lev_10_m_above_ground=on&lev_2_m_above_ground=on&lev_surface=on&lev_mean_sea_level=on&subregion=&toplat=${Math.ceil(b.n + 0.5)}&leftlon=${Math.floor(b.w - 0.5)}&rightlon=${Math.ceil(b.e + 0.5)}&bottomlat=${Math.floor(b.s - 0.5)}`;
  let run = Math.floor((Date.now() - 4.5 * H) / (6 * H)) * 6 * H, ok = false;
  const need = r => Math.max(120, Math.min(384, Math.ceil((t1 - r) / H / 6) * 6));
  for (let k = 0; k < 3 && !ok; k++) { const t = await get(url(run, need(run)), {}, 1); ok = !!(t && t.length > 100); if (!ok) run -= 6 * H; }
  const steps = globalSteps('gfs', run, t0, t1, 3);
  const msgs = [];
  await pool(steps, 2, async h => { const buf = await get(url(run, h)); if (buf) addMsgs(buf, msgs, WIDE); });   // NOMADS asks for gentle use
  log(`GFS run ${ymd(run)} ${hh(run)}z: ${msgs.length} polja`);
  const f = gribToField(msgs, null, 'dir_gfs'); f.run = { runInit: run }; return f;
}

// ---------------- Météo-France ARPEGE Europe 0.1° (open data on data.gouv.fr, no key) ----------------
// files of 12 h each (all hours inside), package SP1 = 10 m wind + gusts; runs 00/06/12/18 UTC, up to 102 h
async function arpege() {
  // since May 2026 Météo-France feeds files.data.gouv.fr (302 to their object storage); a public OVH mirror has the same layout
  const HOSTS = ['https://files.data.gouv.fr/meteofrance-pnt/pnt', 'https://meteofrance-pnt.s3.rbx.io.cloud.ovh.net/pnt', 'https://object.data.gouv.fr/meteofrance-pnt/pnt'];
  const SETS = [['000H012H', '013H024H', '025H036H', '037H048H', '049H060H', '061H072H', '073H084H', '085H096H', '097H102H'],
                ['000H024H', '025H048H', '049H072H', '073H102H']];
  const stamp = r => new Date(r).toISOString().slice(0, 19) + 'Z';   // 2026-11-10T00:00:00Z
  const url = (host, r, rg) => `${host}/${stamp(r)}/arpege/01/SP1/arpege__01__SP1__${rg}__${stamp(r)}.grib2`;
  const probe = async u => { try { const r = await fetch(u, { headers: { ...UA, Range: 'bytes=0-15' } }); const ok = r.ok || r.status === 206; try { await r.arrayBuffer(); } catch { } return ok; } catch { return false; } };
  let run = Math.floor((Date.now() - 3 * H) / (6 * H)) * 6 * H, host = null, RANGES = null;
  for (let k = 0; k < 6 && !host; k++) {
    for (const h of HOSTS) { for (const set of SETS) if (await probe(url(h, run, set[0])) && await probe(url(h, run, set[set.length - 1]))) { host = h; RANGES = set; break; } if (host) break; }   // the whole run must be published, its last part too
    if (!host) { log(`ARPEGE: run ${stamp(run)} nije nađen ili još nije cijeli`); run -= 6 * H; }
  }
  if (!host) throw new Error('ARPEGE: nijedan run nije dostupan');
  log(`ARPEGE: ${url(host, run, RANGES[0])}`);
  const msgs = [];
  for (const rg of RANGES) {
    if (run + parseInt(rg.slice(5, 8), 10) * H < t0) continue;   // all of it already in the past
    const buf = await get(url(host, run, rg));
    if (!buf) { log(`ARPEGE ${rg}: nema (run završava ranije)`); break; }
    const before = msgs.length;
    for (const m of decodeGrib(toAB(buf))) { if (!['U', 'V', 'gust', 'gu', 'gv', 'mslp', 'rh', 't2'].includes(m.name)) continue; const c = cropMsg(m, BBOX); if (c) msgs.push(c); }
    log(`ARPEGE ${rg}: ${(buf.length / 1048576).toFixed(0)} MB, ${msgs.length - before} polja`);
  }
  log(`ARPEGE run ${ymd(run)} ${hh(run)}z : ${msgs.length} polja`);
  const f = gribToField(msgs.filter(m => m.valid >= t0 - H), null, 'dir_arpege'); f.run = { runInit: run };
  f.meta = { id: 'dir_arpege', name: 'ARPEGE', res: '0.1° · Météo-France', color: '#e040fb', note: 'Météo-France ARPEGE Europe 0.1° (~11 km) – do ~4 dana, svaki sat' };
  return f;
}

// ---------------- DHMZ ALADIN-HR20 (2 km, wind-optimised) – open GRIB data for sailors ----------------
// runs 00 and 12 UTC (ready ~02:50 / 14:50 UTC), 72 h, hourly, domain ADR = whole Adriatic. The login is DHMZ's
// shared open-data account, read from the GitHub secrets ALADIN_USER / ALADIN_PASS (not stored in the repository).
async function aladin() {
  const user = process.env.ALADIN_USER, pass = process.env.ALADIN_PASS;
  if (!user || !pass) throw new Error('ALADIN-HR: nema prijave (GitHub tajne ALADIN_USER / ALADIN_PASS)');
  const BASE = 'https://radar.dhz.hr/~aladinhr/opendata/sailing/';
  const auth = { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') };
  // two files, always the last 00 and the last 12 UTC run for the whole Adriatic: the newer one is used
  let best = null;
  for (const name of ['ALADIN-HR20_last_00_run_ADR.grb', 'ALADIN-HR20_last_12_run_ADR.grb']) {
    const buf = await get(BASE + name, auth); if (!buf) { log(`ALADIN-HR ${name}: nema`); continue; }
    // GRIB1 with DHMZ's local parameters 196/197 = u/v of the hourly maximum wind at 10 m
    const raw = decodeGrib(toAB(buf), { grib1: { 196: 'gu', 197: 'gv' } });
    const first = Math.min(...raw.map(m => m.valid));
    log(`ALADIN-HR ${name}: ${(buf.length / 1048576).toFixed(0)} MB, ${raw.length} polja, od ${new Date(first).toISOString().slice(0, 13)}z`);
    if (!best || first > best.first) best = { name, first, raw };
  }
  if (!best) throw new Error('ALADIN-HR: datoteke nisu dostupne');
  // 7.4.2: the full 2 km grid (until 7.4.1 every 2nd point, ~4 km, to keep the package light)
  const msgs = []; for (const m of best.raw) { const c = cropMsg(m, BBOX); if (c) msgs.push(c); }
  const all = msgs.filter(m => m.valid >= t0 - H);
  const f = gribToField(all.length ? all : msgs, null, 'dir_aladin');
  f.run = { runInit: best.first };
  f.meta = ALADIN_META;
  return f;
}
const ALADIN_META = { id: 'dir_aladin', name: 'ALADIN-HR', res: '2 km · DHMZ', color: '#ff1744', note: 'DHMZ ALADIN-HR20 – 2 km, optimiziran za vjetar, cijeli Jadran, 72 h, svaki sat' };
// server unreachable or stuck: the last forecast of that model from the published package stays in until it runs out
// (ALADIN-HR and C-LAEF, the two models of the Adriatic, must always be there; the app shows which run it is)
// 1) from the published app, 2) if it is not there either: from the applications published in the last 24 hours (GitHub keeps them a day)
async function previous(id, name, meta) {
  const live = async () => await get(`https://clockwork-75.github.io/Clock-the-wind/data/models/${id}.ctw?t=` + Date.now());
  const sh = c => spawnSync('bash', ['-c', 'set -o pipefail; ' + c], { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 4 * 60000 }), repo = process.env.GITHUB_REPOSITORY, old = n => async () => {
    if (!repo || !process.env.GH_TOKEN) return null;
    const l = sh(`gh api 'repos/${repo}/actions/artifacts?name=github-pages&per_page=12' --jq '.artifacts[]|select(.expired|not)|.id'`), aid = (l.stdout || '').trim().split('\n')[n]; if (!aid) return null;
    const f = `/tmp/prev-${id}.ctw`, r = sh(`rm -f ${f} /tmp/prev.zip; gh api repos/${repo}/actions/artifacts/${aid}/zip > /tmp/prev.zip && unzip -p /tmp/prev.zip artifact.tar | tar -xO --wildcards '*data/models/${id}.ctw' > ${f}`);
    if (l.status !== 0 || r.status !== 0) log(`${name}: objava ${n + 1} unatrag bez njega`, (l.stderr || r.stderr || '').trim().slice(-160)); return r.status === 0 ? readFileSync(f) : null;
  };
  for (const from of [live, ...[0, 1, 2, 3, 4, 5].map(old)]) {
    let prev = null; try { const buf = await from(); if (!buf || !buf.length) continue; prev = importPackage(toAB(buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf)).fields[id]; } catch (e) { log(`${name}: ${e.message}`); }
    if (!prev || (prev.validUntil || prev.times[prev.times.length - 1]) < Date.now()) continue;
    log(`${name}: zadržan prethodni run ${new Date(prev.run.runInit).toISOString().slice(0, 13)}z`);
    prev.meta = meta; return prev;
  }
  throw new Error(`${name}: nema ni prethodnog`);
}

// ---------------- build ----------------
const fields = {}, errors = [];
const times = []; for (let t = t0; t <= t1; t += H) times.push(t);
for (const [name, job] of [['ICON-EU', () => dwd('eu')], ['ALADIN', aladin], ['C-LAEF', claef], ['ICON-2I', icon2i], ['ARPEGE', arpege], ['ECMWF', ecmwf], ['GFS', gfs]].filter(([n]) => !process.env.CTW_ONLY || process.env.CTW_ONLY.split(',').includes(n))) {
  try { const f = await job(); fields[f.model] = f; }
  catch (e) {
    errors.push(`${name}: ${e.message}`); log('!!', name, e.message);
    const keep = { ALADIN: ['dir_aladin', 'ALADIN-HR', ALADIN_META], 'C-LAEF': ['dir_claef', 'C-LAEF', CLAEF_META] }[name];
    if (keep) try { fields[keep[0]] = await previous(...keep); } catch (e2) { log('!!', e2.message); }
  }
}
// waves/currents via Open-Meteo; ICON-2I too when MeteoHub did not give it (coarser: ~30 km)
const settings = { apiKey: process.env.OPEN_METEO_KEY || '' };
const w72 = { t0, t1: Math.min(t1, t0 + 72 * H) };
if (!fields[ICON2I]) try {
  const om = await downloadForecast({ bbox: BBOX, modelIds: [ICON2I], window: w72, quality: 'standard', settings, progress: () => {} });
  for (const id of om.models) fields[id] = om.fields[id];
  fields.marine = om.fields.marine;
  log('ICON-2I (rezerva, Open-Meteo) + valovi/struje: OK');
} catch (e) { errors.push('ICON-2I: ' + (e.daily ? 'Open-Meteo dnevni limit (dodaj OPEN_METEO_KEY tajnu za ICON-2I)' : e.message)); log('!! ICON-2I', e.message); }
if (!fields.marine) {
  // with ICON-2I: the same 72 h of waves as before; without it: 8 days
  try { fields.marine = await fetchOpenMeteoMarine({ grid: gridFor(BBOX, MARINE_STEP, 'standard'), times: times.filter(t => t <= (fields[ICON2I] ? w72.t1 : t0 + 8 * 24 * H)), settings, progress: () => {} }); log('valovi/struje: OK'); }
  catch (e2) { errors.push('valovi/struje: ' + e2.message); }
}
if (!fields.marine) fields.marine = { lat0: BBOX.s, lon0: BBOX.w, dlat: 1, dlon: 1, nx: 1, ny: 1, times, vars: { wave: new Float32Array(times.length).fill(NaN), waveDir: new Float32Array(times.length).fill(NaN), wavePer: new Float32Array(times.length).fill(NaN), cu: new Float32Array(times.length).fill(NaN), cv: new Float32Array(times.length).fill(NaN) } };
// 7.4.4: ICON-D2 is no longer in the cloud package – it covers only the north (to ~43.4° N, nothing south of Zlarin),
// C-LAEF 1 km covers the same area better, and its score was flattered by the north-only places
const order = ['dir_aladin', 'dir_claef', 'italia_meteo_arpae_icon_2i', 'dir_icon_eu', 'dir_arpege', 'dir_ecmwf', 'dir_gfs'];
const models = order.filter(id => fields[id]);
if (!models.length) { console.error('Nijedan model – paket se ne zapisuje', errors); process.exit(1); }
const set = { id: 'cloud-' + Date.now(), created: Date.now(), bbox: BBOX, quality: 'cloud', source: 'cloud', mode: 'forecast', window: { t0, t1 }, models, empty: [], errors, times, fields };
const blob = await exportPackage(set);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.from(await blob.arrayBuffer()));
writeFileSync(OUT.replace(/\.ctw$/, '.json'), JSON.stringify({ created: set.created, models: models.map(id => ({ id, run: fields[id].run && fields[id].run.runInit, until: fields[id].validUntil })), errors }, null, 1));
log(`Zapisano ${OUT}: ${(blob.size / 1048576).toFixed(1)} MB, modeli: ${models.join(', ')}`);
// the models' wind at the measurement places (buoys, lighthouses, stations), every hour for 72 h: the measurements
// workflow keeps these and scores the models against what was then measured
try {
  const ob = await get('https://raw.githubusercontent.com/Clockwork-75/Clock-the-wind/obs/obs.json?t=' + Date.now());
  const places = ob ? JSON.parse(ob.toString()).places.map(p => ({ id: p.id, lat: p.lat, lon: p.lon })) : [];
  if (places.length) {
    const { sample, fillTimeGaps, lastTime } = await import('../../js/field.js');
    const h0 = Math.ceil(Date.now() / H) * H - H, pts = { created: set.created, t0: h0, step: H, places: places.map(p => p.id), uv: true, models: {} };
    for (const id of models) {
      const f = fields[id]; fillTimeGaps(f); const rows = [], o = [];
      // the whole wind (u, v in kn): speed AND direction are scored, not the speed alone
      // past its own end a model would only repeat its last hour – that is no forecast and is not scored (null)
      const end = lastTime(f);
      for (let k = 0; k <= 72; k++) rows.push(h0 + k * H > end + H ? places.map(() => null) : places.map(p => { sample(f, ['u', 'v'], p.lat, p.lon, h0 + k * H, o); return o[0] === o[0] ? [Math.round(o[0] * 10) / 10, Math.round(o[1] * 10) / 10] : null; }));
      pts.models[id] = rows;
    }
    mkdirSync(join(dirname(OUT), 'models'), { recursive: true });
    writeFileSync(join(dirname(OUT), 'models', 'points.json'), JSON.stringify(pts));
    log(`Točke mjerenja: ${places.length} mjesta × ${models.length} modela × 73 h`);
  }
} catch (e) { log('!! točke mjerenja', e.message); }
// every model also as its own file, so the app downloads only the chosen ones (data/models/<id>.ctw + index.json)
const MD = join(dirname(OUT), 'models'); mkdirSync(MD, { recursive: true });
const index = { created: set.created, window: set.window, models: [] };
for (const id of [...models, 'marine']) {
  const one = { ...set, id: set.id + ':' + id, models: id === 'marine' ? [] : [id], fields: { [id]: fields[id] } };
  const b = await exportPackage(one);
  writeFileSync(join(MD, id + '.ctw'), Buffer.from(await b.arrayBuffer()));
  const f = fields[id];
  index.models.push({ id, mb: +(b.size / 1048576).toFixed(1), run: f.run && f.run.runInit, until: f.validUntil || (f.times && f.times[f.times.length - 1]), name: f.meta && f.meta.name });
}
writeFileSync(join(MD, 'index.json'), JSON.stringify(index));
log('Po modelima:', index.models.map(m => `${m.id} ${m.mb} MB`).join(', '));
