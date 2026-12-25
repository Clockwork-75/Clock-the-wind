// ICON-2I native (MeteoHub) against the one through Open-Meteo: grid, spacing, size, what each variable costs, and whether the
// two agree (same model: speeds and directions must be close at the same places and hours).
//   node icon2i_size.mjs <native .ctw> <old .ctw> <old models folder>
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { importPackage, exportPackage } from '../../js/direct.js';
import { sample } from '../../js/field.js';
const ID = 'italia_meteo_arpae_icon_2i', [A, B, DIR] = process.argv.slice(2);
const load = p => { const b = readFileSync(p), u = b[0] === 0x1f ? gunzipSync(b) : b; return importPackage(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
const mb = n => (n / 1048576).toFixed(2) + ' MB', iso = t => new Date(t).toISOString().slice(0, 13) + 'z';
const show = (name, f) => console.log(`${name}: ${f.nx}×${f.ny}, ${(f.dlat * 111.2).toFixed(2)}×${(f.dlon * 111.2 * Math.cos(44 * Math.PI / 180)).toFixed(2)} km, run ${iso(f.run.runInit)}, ${iso(f.times[0])} – ${iso(f.times.at(-1))} (${f.times.length} h), ${Object.keys(f.vars)}`);
const a = load(A), n = a.fields[ID], o = load(B).fields[ID];
show('NOVO', n); show('STARO', o);
const size = async keep => { const f = { ...n, vars: Object.fromEntries(Object.entries(n.vars).filter(([k]) => keep.includes(k))) }; return (await exportPackage({ ...a, models: [ID], fields: { [ID]: f } })).size; };
const wind = await size(['u', 'v', 'gust']), old = readFileSync(B).length;
console.log(`staro ${mb(old)} | novo samo vjetar + udari ${mb(wind)}`);
for (const k of Object.keys(n.vars).filter(k => !['u', 'v', 'gust'].includes(k))) console.log(`  + ${k}: ${mb(await size(['u', 'v', 'gust', k]) - wind)}`);
const idx = JSON.parse(readFileSync(DIR + '/index.json')), sum = idx.models.reduce((s, m) => s + readFileSync(`${DIR}/${m.id}.ctw`).length, 0);
console.log(`cijeli paket (svi modeli): staro ${mb(sum)} → novo ${mb(sum - old + readFileSync(A).length)} (samo vjetar ${mb(sum - old + wind)})`);
let c = 0, sa = 0, sb = 0, ve = 0, sab = 0, saa = 0, sbb = 0, gn = 0, ga = 0, gb = 0, x = [], y = [];
const t0 = Math.max(n.times[0], o.times[0]) + 3600000, t1 = Math.min(n.times.at(-1), o.times.at(-1));
for (let t = t0; t <= t1; t += 3 * 3600000) for (let la = 42; la < 45.6; la += 0.23) for (let lo = 12.8; lo < 19; lo += 0.31) {
  sample(n, ['u', 'v', 'gust'], la, lo, t, x); sample(o, ['u', 'v', 'gust'], la, lo, t, y);
  if (!(x[0] === x[0] && y[0] === y[0])) continue;
  const p = Math.hypot(x[0], x[1]), q = Math.hypot(y[0], y[1]); c++; sa += p; sb += q; ve += Math.hypot(x[0] - y[0], x[1] - y[1]); sab += p * q; saa += p * p; sbb += q * q;
  if (x[2] === x[2] && y[2] === y[2]) { gn++; ga += x[2]; gb += y[2]; }
}
const r = (sab - sa * sb / c) / Math.sqrt((saa - sa * sa / c) * (sbb - sb * sb / c));
console.log(`usporedba ${c} parova: brzina ${(sa / c).toFixed(1)} / ${(sb / c).toFixed(1)} kn, udari ${(ga / gn).toFixed(1)} / ${(gb / gn).toFixed(1)} kn, korelacija ${r.toFixed(3)}, prosječna vektorska razlika ${(ve / c).toFixed(1)} kn`);
const ok = n.dlat * 111.2 < 2.6 && n.dlon * 111.2 < 3 && r > 0.7;
console.log(ok ? 'OK   ICON-2I ~2,2 km u paketu, slaže se s Open-Meteo' : 'FAIL ICON-2I'); process.exit(ok ? 0 : 1);
