// the published Adriatic app: is C-LAEF among the forecasts, and is there its wind at Vis
const pw = require('playwright'); setTimeout(() => { console.log('STR VRIJEME ISTEKLO'); process.exit(1); }, 110000);
(async () => { for (const [br, w, h] of [['webkit', 1180, 820], ['chromium', 390, 844]]) { const b = await pw[br].launch(), g = await (await b.newContext({ viewport: { width: w, height: h }, timezoneId: 'Europe/Zagreb' })).newPage(), e = []; g.on('pageerror', x => e.push(x.message.slice(0, 200)));
  await g.goto('https://clockwork-75.github.io/Clock-the-wind/', { waitUntil: 'commit' }); for (let i = 0; i < 80 && !await g.evaluate(() => !!(window.ctw && ctw.state.set && ctw.state.set.fields.dir_claef)).catch(() => false); i++) await g.waitForTimeout(500);
  console.log('STR', br, await g.evaluate(() => { const s = ctw.state.set, f = s.fields.dir_claef; return JSON.stringify({ paket: new Date(s.created).toISOString().slice(5, 16), modeli: s.models, claef: f && [new Date(f.run.runInit).toISOString().slice(5, 13), f.times.length, f.nx + '×' + f.ny], traka: [...document.querySelectorAll('#modelBar button, .modelbar button, .mchip')].map(x => x.innerText.replace(/\s+/g, ' ')).slice(0, 9) }); }), 'greške', JSON.stringify(e)); await b.close(); }
  await new Promise(r => setTimeout(r, 1000)); process.exit(0); })();
// proba rezerve za C-LAEF
