// pictures of the map with the online land tiles (not reachable from the development container), printed into the log:
// S = the published version (port 8098), T = new, topographic land, F = new, satellite land
const { chromium } = require('playwright');
const V = { jadran6: [[43.6, 15.9], 6.75], dalm8: [[43.6, 15.9], 8], sibenik10: [[43.72, 15.75], 10], hvar11: [[43.17, 16.5], 11.25], korn12: [[43.8, 15.3], 12.5], split9: [[43.35, 16.5], 9.25] };
(async () => { const b = await chromium.launch();
  await Promise.all([['S', 8098], ['T', 8097], ['F', 8097]].flatMap(([k, port]) => [['ph', { width: 390, height: 844 }], ['dk', { width: 1280, height: 800 }]].map(async ([d, viewport]) => {
    const g = await b.newPage({ viewport, deviceScaleFactor: d === 'ph' ? 2 : 1 }), err = []; g.on('pageerror', e => err.push(e.message)); await g.addInitScript(() => localStorage.setItem('ctw.intro', 'off'));
    await g.goto(`http://localhost:${port}/`); await g.waitForTimeout(9000); await g.evaluate(k => { document.querySelectorAll('#intro,.intro').forEach(e => e.remove()); ctw.state.particles = false; if (k === 'F') { ctw.settings.landStyle = 'photo'; } }, k);
    for (const [n, [ll, z]] of Object.entries(V)) { if (d === 'dk' && n !== 'hvar11' && n !== 'sibenik10') continue; await g.evaluate(([a, z]) => ctw.map.setView(a, z, { animate: false }), [ll, z]); await g.waitForTimeout(4000); const j = await g.screenshot({ type: 'jpeg', quality: 70 }); console.log(`SLIKA ${k}-${d}-${n} ${j.toString('base64')}`); }
    console.log(k, d, 'ERR', JSON.stringify(err)); })));
  await b.close(); })();
// 1798207283
