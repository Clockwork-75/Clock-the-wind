// Clock the RSH on WebKit (iPhone / iPad) and Chromium (Mac): real package, real measurements, real tracker.  node rsh_check.cjs <base> <iphone|ipad|mac>
const pw = require('playwright'), fs = require('fs'); const base = process.argv[2], D = process.argv[3]; fs.mkdirSync('shots', { recursive: true });
const DEV = { iphone: { viewport: { width: 393, height: 760 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, ipad: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true }, mac: { viewport: { width: 1440, height: 860 } } }[D];
(async () => {
  const b = D === 'mac' ? await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) : await pw.webkit.launch();
  const c = await b.newContext({ ...DEV, serviceWorkers: 'block', timezoneId: 'Europe/Zagreb', locale: 'hr-HR' }), g = await c.newPage(), err = []; const L = (...a) => console.log(D, ...a);
  g.on('pageerror', e => err.push('PE ' + e.message)); g.on('console', m => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) err.push('CE ' + m.text().slice(0, 200)); });
  g.on('requestfailed', r => { if (!/tile|arcgis|openstreet|openseamap/.test(r.url())) err.push('RF ' + r.url().slice(0, 120)); });
  await g.addInitScript(o => { if (!localStorage.getItem('rsh.settings')) { localStorage.setItem('rsh.intro', 'off'); localStorage.setItem('rsh.settings', JSON.stringify({ cloudUrl: o + 'rsh/data/latest.ctw' })); } }, base);
  let t = Date.now(); await g.goto(base + 'rsh/'); await g.waitForFunction(() => window.ctw && ctw.race && ctw.state.set && ctw.state.set.models.length >= 3, null, { timeout: 60000 }).catch(e => err.push('WAIT ' + e.message));
  L('start', Date.now() - t, 'ms', JSON.stringify(await g.evaluate(() => ({ title: document.title, m: ctw.state.set.models, boat: ctw.state.boat.name, z: ctw.map.getZoom(), obs: ctw.state.obs && ctw.state.obs.places.length, now: ctw.state.modelId }))));
  await g.waitForTimeout(2500); await g.screenshot({ path: `shots/${D}-1.png` });
  // the race of 2025, live from the tracker
  await g.click('#fabRace'); await g.waitForTimeout(600); await g.screenshot({ path: `shots/${D}-2.png` });
  await g.selectOption('[data-race]', '185'); await g.waitForTimeout(3500); await g.evaluate(() => ctw.race.seek(Date.UTC(2025, 11, 27, 8))); await g.waitForTimeout(2500);
  L((await g.evaluate(() => document.querySelector('#tab-race').innerText)).split('Ø 6 h')[1].slice(0, 420).replace(/\n/g, ' | ')); await g.screenshot({ path: `shots/${D}-3.png` });
  await g.click('[data-only="1"]'); await g.waitForTimeout(500); L('na karti samo odabrani', await g.evaluate(() => document.querySelectorAll('.rshboat').length)); await g.click('[data-only="0"]'); await g.waitForTimeout(500); L('svi', await g.evaluate(() => document.querySelectorAll('.rshboat').length)); await g.click('[data-v=cmp]'); await g.waitForTimeout(2500); await g.screenshot({ path: `shots/${D}-4.png` });
  L('kraj', (await g.evaluate(async () => { await ctw.race.seek(null); return [...ctw.race.R.snap.boats.values()].filter(b => b.fin).length; })), 'brodova u cilju');
  // the whole fleet, forecast
  await g.selectOption('[data-race]', '199'); await g.waitForTimeout(800); await g.click('[data-v=sim]'); t = Date.now(); await g.waitForTimeout(1500); L('oblak', JSON.stringify(await g.evaluate(() => ctw.race.R.cloud && Object.entries(ctw.race.R.cloud.models).map(([k, m]) => k + ' ' + Object.keys(m.boats).length)))); await g.screenshot({ path: `shots/${D}-5.png` }); await g.evaluate(() => document.querySelectorAll('#tab-race details').forEach(d => d.open = true)); await g.click('[data-sim=sel]');
  await g.waitForFunction(() => ctw.race.R.simRun == null && ctw.race.R.sims, null, { timeout: 150000 }).catch(e => err.push('SIM ' + e.message));
  L('flota', Date.now() - t, 'ms', (await g.evaluate(() => document.querySelector('#tab-race').innerText.slice(150, 900))).replace(/\n/g, ' | '));
  // our own route by all models
  t = Date.now(); await g.evaluate(() => ctw.fn.runRouting(ctw.state.set.models.filter(id => !id.startsWith('clockw')))); L('routing', Date.now() - t, 'ms', JSON.stringify(await g.evaluate(() => Object.entries(ctw.state.routes || {}).map(([k, r]) => [k, r && r.eta ? new Date(r.eta).toISOString().slice(5, 16) : r && (r.error || Object.keys(r).slice(0, 6))]))));
  await g.waitForTimeout(800); await g.screenshot({ path: `shots/${D}-6.png` });
  t = Date.now(); await g.reload(); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 3, null, { timeout: 60000 }).catch(e => err.push('RELOAD ' + e.message)); L('ponovno', Date.now() - t, 'ms');
  L('GREŠKE', JSON.stringify(err)); await b.close();
})().catch(e => { console.log(D, 'PAD', e.message); process.exit(1); });
