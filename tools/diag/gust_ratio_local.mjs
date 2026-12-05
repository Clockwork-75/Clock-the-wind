// Diagnostic: the locally built ICON-EU / ICON-D2 / ARPEGE – time span, grid, wind and gust at a few Adriatic points
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { importPackage } from '../../js/direct.js';
import { sample } from '../../js/field.js';
const H = 3600000, iso = t => new Date(t + H).toISOString().slice(5, 16).replace('T', ' ');
for (const id of ['dir_icon_eu', 'dir_icon_d2', 'dir_arpege']) {
  const p = `data/models/${id}.ctw`; if (!existsSync(p)) { console.log(id, 'NEMA'); continue; }
  let buf = readFileSync(p); if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  const set = importPackage(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), f = set.fields[id];
  console.log(`\n== ${id}: ${f.nx}×${f.ny} od ${f.lat0.toFixed(2)}N ${f.lon0.toFixed(2)}E korak ${f.dlat}° · ${iso(f.times[0])} → ${iso(f.times[f.times.length - 1])} (${f.times.length} koraka) · varijable ${Object.keys(f.vars).join(',')}`);
  const t = Date.now() + 6 * H, o = [];
  for (const [n, la, lo] of [['Split', 43.45, 16.35], ['Vis', 43.0, 16.1], ['Kvarner', 45.0, 14.3], ['Jabuka', 43.1, 15.45], ['Dubrovnik', 42.6, 18.0], ['Venecija', 45.3, 12.6]]) {
    sample(f, ['u', 'v', 'gust', 'mslp'], la, lo, t, o);
    console.log(`   ${n.padEnd(10)} za 6 h: vjetar ${Math.hypot(o[0], o[1]).toFixed(1)} kn iz ${((Math.atan2(-o[0], -o[1]) * 180 / Math.PI + 360) % 360).toFixed(0)}° · udar ${o[2].toFixed(1)} · tlak ${o[3] === o[3] ? o[3].toFixed(1) : '–'}`);
  }
}
