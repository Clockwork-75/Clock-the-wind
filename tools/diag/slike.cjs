// pictures of the map with the online land tiles (not reachable from the development container) → artifact "slike"
const { chromium } = require('playwright'), fs = require('fs');
(async () => { fs.mkdirSync('slike', { recursive: true }); const b = await chromium.launch();
  await Promise.all([['dk', { width: 1280, height: 800 }, 1], ['ph', { width: 390, height: 844 }, 2]].map(async ([d, viewport, deviceScaleFactor]) => {
    const g = await b.newPage({ viewport, deviceScaleFactor }), err = []; g.on('pageerror', e => err.push(e.message)); await g.addInitScript(() => localStorage.setItem('ctw.intro', 'off'));
    await g.goto('http://localhost:8097/'); await g.waitForTimeout(9000); await g.evaluate(() => { document.querySelectorAll('#intro,.intro').forEach(e => e.remove()); ctw.state.particles = false; });
    for (const [n, ll, z] of [['hvar10', [43.15, 16.6], 10], ['hvar11', [43.17, 16.5], 11.25], ['velebit10', [44.55, 14.95], 10], ['korn12', [43.8, 15.3], 12.5], ['obala9', [43.3, 16.6], 9.5]]) { await g.evaluate(([a, z]) => ctw.map.setView(a, z, { animate: false }), [ll, z]); await g.waitForTimeout(4500); { const j = await g.screenshot({ type: 'jpeg', quality: 62 }); fs.writeFileSync(`slike/${d}-${n}.jpg`, j); if (d === 'ph' ? n !== 'velebit10' : n === 'hvar11' || n === 'velebit10') console.log(`SLIKA ${d}-${n} ${j.toString('base64')}`); } console.log(d, n, await g.evaluate(() => ({ detalj: ctw.state.landDetail, reljef: !!ctw.state.relief }))); }
    console.log(d, 'ERR', JSON.stringify(err)); }));
  await b.close(); })();
// 1798203204
