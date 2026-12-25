// the published app from outside: version, topographic land from every distance, the tab "Odluka", RSH untouched, opening without an answer
const pw = require('playwright'), L = 'https://clockwork-75.github.io/Clock-the-wind/';
setTimeout(() => { console.log('VRIJEME ISTEKLO'); process.exit(1); }, 170000);
(async () => {
  for (const u of ['', 'rsh/', 'data/relief/topo/ad.webp', 'data/relief/paket.json', 'data/relief/paket0.bin', 'js/decisiontab.js']) { const r = await fetch(L + u); console.log('ODG', r.status, u || 'Jadran', (await r.arrayBuffer()).byteLength); }
  for (const u of ['sw.js', 'rsh/sw.js']) console.log('ODG', u, ((await (await fetch(L + u, { cache: 'no-store' })).text()).match(/(ctw|rsh)-shell-v\d+/) || [])[0]);
  await Promise.all([['iphone', '', 'webkit'], ['mac', '', 'chromium'], ['rsh', 'rsh/', 'webkit']].map(async ([d, p, e]) => { const err = [];
    try { const b = await pw[e].launch(), c = await b.newContext(d === 'iphone' ? { viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Europe/Zagreb' } : { viewport: { width: 1180, height: 800 }, timezoneId: 'Europe/Zagreb' }), g = await c.newPage(), seen = new Set();
      g.on('pageerror', x => err.push(x.message)); g.on('response', r => { if (r.status() >= 400) err.push(r.status() + ' ' + r.url().slice(0, 90)); const m = /relief\/(.*)\.webp/.exec(r.url()); if (m) seen.add(m[1].replace(/\d+_\d+_\d+/, '')); });
      await g.goto(L + p); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 5, null, { timeout: 60000 }); await g.waitForTimeout(3000);
      await g.evaluate(() => document.querySelectorAll('#intro,.intro').forEach(x => x.remove()));
      if (!p) { await g.evaluate(() => { ctw.map.setView([43.7, 15.9], 7, { animate: false }); }); await g.waitForTimeout(3500); console.log(`SLIKA ${d}-7 ${(await g.screenshot({ type: 'jpeg', quality: 70, scale: 'css' })).toString('base64')}`);
        await g.evaluate(() => { ctw.settings.mode = 'race'; ctw.course.marks.splice(0, 99, { lat: 43.49, lon: 16.4, name: 'Split' }, { lat: 43.08, lon: 16.2, name: 'Vis' }); ctw.course.start = Date.now() + 2 * 3600000; ctw.fn.openSheet('decision'); }); await g.waitForFunction(() => window.dcRun, null, { timeout: 15000 }); await g.evaluate(() => dcRun.click());
        await g.waitForFunction(() => ctw.decision && ctw.decision.d.res && !ctw.decision.d.busy, null, { timeout: 70000 }); console.log('STR', d, (await g.evaluate(() => document.querySelector('#tab-decision').innerText)).replace(/\n+/g, ' / ').slice(0, 420)); }
      console.log('STR', d, JSON.stringify(await g.evaluate(async () => ({ v: ((await (await fetch('js/app.js')).text()).match(/Verzija 7[\w.]*/) || [])[0], modela: ctw.state.set.models.length, kopno: ctw.settings.landStyle, odluka: !!document.querySelector('[data-tab=decision]'), flota: !!document.querySelector('#ovFleet') }))), 'reljef', [...seen].join(' '), 'GREŠKE', JSON.stringify(err)); await b.close();
    } catch (x) { console.log('STR', d, 'PAD', x.message.slice(0, 200), JSON.stringify(err)); } })); process.exit(0);
})();
