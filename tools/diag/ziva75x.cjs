// after the Sydney Hobart app was taken down: the Adriatic app opens with all models, /rsh/ is gone
const pw = require('playwright'); setTimeout(() => { console.log('STR VRIJEME ISTEKLO'); process.exit(1); }, 110000);
(async () => { const U = 'https://clockwork-75.github.io/Clock-the-wind/'; for (const p of ['', 'data/latest.json', 'rsh/', 'rsh/sw.js', 'rsh/index.html', 'rsh/data/fleet.json']) { const r = await fetch(U + p + '?t=' + Date.now()); console.log('STR', p || '(jadranska)', r.status); await r.arrayBuffer(); }
  for (const [br, w, h] of [['webkit', 1180, 820], ['chromium', 390, 844]]) { const b = await pw[br].launch(), g = await (await b.newContext({ viewport: { width: w, height: h }, timezoneId: 'Europe/Zagreb' })).newPage(), e = []; g.on('pageerror', x => e.push(x.message.slice(0, 200)));
    await g.goto(U, { waitUntil: 'commit' }); for (let i = 0; i < 80 && !await g.evaluate(() => !!(window.ctw && ctw.state.set)).catch(() => false); i++) await g.waitForTimeout(500);
    console.log('STR', br, await g.evaluate(() => { const s = ctw.state.set, f = s.fields.dir_claef; return JSON.stringify({ paket: new Date(s.created).toISOString().slice(5, 16), modeli: s.models, claef: f && new Date(f.run.runInit).toISOString().slice(5, 13) }); }), 'greške', JSON.stringify(e)); await b.close(); }
  process.exit(0); })();
