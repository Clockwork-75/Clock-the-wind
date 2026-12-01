// Diagnostic: how strong each model's gusts are against its mean wind over the Adriatic sea, next 72 h (live package).
import { gunzipSync } from 'node:zlib';
import { importPackage } from '../../js/direct.js';
const base = 'https://clockwork-75.github.io/Clock-the-wind/data/models/';
const idx = await (await fetch(base + 'index.json?t=' + Date.now())).json();
const files = idx.models.filter(m => m.id !== 'marine').map(m => m.id + '.ctw');
const H = 3600000, now = Date.now();
const pts = [[43.0, 16.0], [43.3, 15.6], [42.6, 17.2], [44.0, 14.6], [43.8, 15.2], [43.4, 16.3], [42.9, 16.6], [44.5, 13.9], [43.2, 15.0], [42.4, 16.8]];
for (const fn of [...new Set(files)]) {
  let buf = Buffer.from(await (await fetch(base + fn + '?t=' + now)).arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  const set = importPackage(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  for (const id of set.models) {
    const f = set.fields[id], N = f.nx * f.ny;
    if (!f.vars.gust) { console.log(id.padEnd(30), 'NEMA UDARA u paketu'); continue; }
    const bins = { '3-8': [], '8-14': [], '14-22': [], '22+': [] }; let nanG = 0, tot = 0;
    for (let ti = 0; ti < f.times.length; ti++) {
      const t = f.times[ti]; if (t < now || t > now + 72 * H) continue;
      for (const [la, lo] of pts) {
        const j = Math.round((la - f.lat0) / f.dlat), i = Math.round((lo - f.lon0) / f.dlon); if (i < 0 || j < 0 || i >= f.nx || j >= f.ny) continue;
        const o = ti * N + j * f.nx + i, w = Math.hypot(f.vars.u[o], f.vars.v[o]), g = f.vars.gust[o]; if (w !== w) continue; tot++;
        if (g !== g) { nanG++; continue; }
        const b = w < 3 ? null : w < 8 ? '3-8' : w < 14 ? '8-14' : w < 22 ? '14-22' : '22+'; if (b) bins[b].push(g / w);
      }
    }
    const q = (a, p) => a.length ? a.sort((x, y) => x - y)[Math.floor(p * (a.length - 1))].toFixed(2) : '–';
    const step = f.times.length > 1 ? (f.times[1] - f.times[0]) / H : 0;
    console.log(id.padEnd(30), `korak ${step}h · udar/vjetar medijan (p90):`, Object.entries(bins).map(([k, a]) => `${k} kn: ${q(a, .5)} (${q(a, .9)}) n=${a.length}`).join(' | '), nanG ? ` · bez udara ${nanG}/${tot}` : '');
  }
}
