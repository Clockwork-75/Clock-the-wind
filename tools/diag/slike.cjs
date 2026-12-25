// the land from far to near with the online tiles: T = default (topographic at every zoom), F = satellite chosen in Postavke
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch();
  await Promise.all([['T', 'map'], ['F', 'photo']].map(async ([k, st]) => {
    const g = await b.newPage({ viewport: { width: 1000, height: 640 } }), err = []; g.on('pageerror', e => err.push(e.message)); await g.addInitScript(() => localStorage.setItem('ctw.intro', 'off'));
    await g.goto('http://localhost:8097/'); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 5, null, { timeout: 60000 }); await g.waitForTimeout(3000);
    console.log(k, 'zadano', await g.evaluate(() => ctw.settings.landStyle)); await g.evaluate(st => { document.querySelectorAll('#intro,.intro').forEach(e => e.remove()); ctw.state.particles = false; ctw.settings.landStyle = st; }, st);
    for (const z of [6.5, 8, 9.75, 10, 11.5]) { await g.evaluate(z => ctw.map.setView([43.4, 16.5], z, { animate: false }), z); await g.waitForTimeout(4500); const j = await g.screenshot({ type: 'jpeg', quality: 72 }); console.log(`SLIKA ${k}-${z} ${j.toString('base64')}`); }
    console.log('ERR', k, JSON.stringify(err)); }));
  await b.close(); })();
