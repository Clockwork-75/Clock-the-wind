// Diagnostic: DWD open data new layout (weather/nwp/v1/…) – walk the directory tree towards ICON-EU / ICON-D2
const ls = async u => { try { const r = await fetch(u); const t = await r.text(); return { st: r.status, names: [...t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(n => n !== '../'), t }; } catch (e) { return { st: 'x ' + e.message, names: [] }; } };
const show = async u => { const r = await ls(u); console.log(`\n== ${u} HTTP ${r.st}, ${r.names.length}`); console.log(r.names.slice(0, 12).join('  ')); if (r.names.length > 12) console.log('… ' + r.names.slice(-5).join('  ')); return r.names; };
const root = 'https://opendata.dwd.de/weather/nwp/v1/';
const a = await show(root);
for (const n of a.slice(0, 8)) {
  const b = await show(root + n);
  for (const m of b.filter(x => /icon|eu|d2|grib|m\//i.test(x)).slice(0, 4)) {
    const c = await show(root + n + m);
    for (const o of c.slice(0, 2)) { const d = await show(root + n + m + o); for (const q of d.slice(0, 1)) { const e = await show(root + n + m + o + q); for (const z of e.slice(0, 1)) await show(root + n + m + o + q + z); } }
  }
}
const log = await fetch('https://opendata.dwd.de/weather/nwp/content.log.bz2').then(r => r.arrayBuffer()).catch(() => null);
if (log) { const { execSync } = await import('node:child_process'); const fs = await import('node:fs'); fs.writeFileSync('/tmp/c.bz2', Buffer.from(log)); const txt = execSync('bzcat /tmp/c.bz2 | grep -iE "icon-eu|icon_eu|icon-d2|icon_d2" | grep -iE "u_10m|U_10M" | head -8; bzcat /tmp/c.bz2 | wc -l').toString(); console.log('\n== content.log (ICON u_10m):\n' + txt); }
