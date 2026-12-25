// the published app from outside, as on a phone (WebKit) and a computer: version, relief, names, land choice, analysis tab
const pw = require('playwright'), L = 'https://clockwork-75.github.io/Clock-the-wind/';
setTimeout(() => { console.log('VRIJEME ISTEKLO'); process.exit(1); }, 100000);
(async () => {
  for (const u of ['', 'rsh/', 'data/names.json', 'data/relief/index.json', 'js/debrieftab.js']) { const r = await fetch(L + u); console.log(r.status, u || 'Jadran'); }
  for (const u of ['sw.js', 'rsh/sw.js']) console.log(u, ((await (await fetch(L + u, { cache: 'no-store' })).text()).match(/(ctw|rsh)-shell-v\d+/) || [])[0]);
  await Promise.all([['iphone', '', 1], ['mac', '', 0], ['rsh', 'rsh/', 0]].map(async ([d, p, ph]) => {
    let b; try { b = ph ? await pw.webkit.launch() : await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); } catch (e) { console.log(d, 'preglednik nije dostupan', e.message.slice(0, 400).replace(/\n/g, ' ')); return; }
    const c = await b.newContext(ph ? { viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Europe/Zagreb' } : { viewport: { width: 1440, height: 860 }, timezoneId: 'Europe/Zagreb' }), g = await c.newPage(), err = [];
    g.on('pageerror', e => err.push(e.message)); g.on('response', r => { if (r.status() >= 400) err.push(r.status() + ' ' + r.url().slice(0, 100)); });
    await g.goto(L + p); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 5, null, { timeout: 45000 }).catch(e => err.push(e.message)); await g.waitForTimeout(5000);
    console.log(d, JSON.stringify(await g.evaluate(async () => ({ v: ((await (await fetch('js/app.js')).text()).match(/Verzija 7[\w.]*/) || [])[0], m: ctw.state.set && ctw.state.set.models, obs: ctw.state.obs && ctw.state.obs.places.length, reljef: !!ctw.state.relief, kopno: !!document.querySelector('#landStyle'), poslije: !!document.querySelector('[data-tab=debrief],#tab-debrief') }))), 'GREŠKE', JSON.stringify(err)); await b.close();
  })); process.exit(0);
})();
// 2
