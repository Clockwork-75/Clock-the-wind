// the published Clock the RSH from outside, as a user opens it: files, forecast, measurements, tracker, prediction, offline start
const pw = require('playwright'), fs = require('fs'), L = 'https://clockwork-75.github.io/Clock-the-wind/'; fs.mkdirSync('shots', { recursive: true });
setTimeout(() => { console.log('VRIJEME ISTEKLO'); process.exit(1); }, 100000);
(async () => {
  for (const u of ['', 'rsh/', 'rsh/manifest.webmanifest', 'rsh/data/record.json', 'rsh/data/models/index.json']) { const r = await fetch(L + u); console.log(r.status, u || 'Jadran'); }
  for (const u of ['sw.js', 'rsh/sw.js']) console.log(u, ((await (await fetch(L + u, { cache: 'no-store' })).text()).match(/(ctw|rsh)-shell-v\d+/) || [])[0]);
  await Promise.all(['iphone', 'mac', 'jadran'].map(async d => {
    const b = d === 'iphone' ? await pw.webkit.launch() : await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), c = await b.newContext(d === 'iphone' ? { viewport: { width: 393, height: 760 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, timezoneId: 'Europe/Zagreb' } : { viewport: { width: 1440, height: 860 }, timezoneId: 'Europe/Zagreb' }), g = await c.newPage(), err = [];
    g.on('pageerror', e => err.push(e.message)); g.on('response', r => { if (r.status() >= 400) err.push(r.status() + ' ' + r.url().slice(0, 100)); });
    const t = Date.now(); await g.goto(L + (d === 'jadran' ? '' : 'rsh/')); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 5, null, { timeout: 45000 }).catch(e => err.push(e.message)); const ms = Date.now() - t; await g.waitForTimeout(4000);
    console.log(d, ms, 'ms', JSON.stringify(await g.evaluate(() => ({ title: document.title, m: ctw.state.set && ctw.state.set.models, obs: ctw.state.obs && ctw.state.obs.places.length, start: [...document.querySelectorAll('#intro button, .intro button')].map(e => e.textContent.trim()).slice(0, 4), flota: ctw.race && ctw.race.R.cloud && Object.entries(ctw.race.R.cloud.models).map(([k, m]) => k.slice(4) + ' ' + Object.keys(m.boats).length) }))));
    await g.screenshot({ path: `shots/ziva-${d}.png` });
    if (d !== 'jadran') { await g.evaluate(() => { document.querySelectorAll('#intro, .intro').forEach(e => e.remove()); document.querySelector('#fabRace').click(); }); await g.waitForTimeout(500); await g.evaluate(() => { const s = document.querySelector('[data-race]'); s.value = '185'; s.onchange({ target: s }); }); await g.waitForTimeout(6000); console.log(d, 'tracker 2025', await g.evaluate(() => [...ctw.race.R.snap.boats.values()].filter(b => b.lat != null).length), 'brodova'); await g.screenshot({ path: `shots/ziva-${d}-2.png` }); }
    console.log(d, 'GREŠKE', JSON.stringify(err)); await b.close();
  })); process.exit(0);
})().catch(e => { console.log('PAD', e.stack); process.exit(1); });
