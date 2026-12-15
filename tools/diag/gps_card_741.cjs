// 7.4.1: the GPS card (position + "Odavde, sada") only with an active regatta that has a course; the boat stays on the map
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPhone 13'], geolocation: { latitude: 43.50, longitude: 16.43, accuracy: 6 }, permissions: ['geolocation'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (/Returned response is null|amazonaws/.test(e.message)) return; console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'forecast', source: 'cloud', boatId: 'leeloo-dh', gps: true })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set, null, { timeout: 180000 });
  await p.waitForTimeout(3000);
  ok(!(await p.evaluate(() => window.ctw.gps.on)) && !(await p.evaluate(() => window.ctw.settings.gps)), 'GPS NIJE uključen sam pri pokretanju (iako je zadnji put bio uključen)');
  await p.click('#fabGps');
  await p.waitForFunction(() => window.ctw.gps.on && window.ctw.gps.fix, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const vis = () => p.evaluate(() => { const c = document.querySelector('#gpsCard'); return !!c && !c.classList.contains('hidden') && getComputedStyle(c).display !== 'none'; });
  const boat = () => p.evaluate(() => !!document.querySelector('.gpsmk'));
  ok(await p.evaluate(() => window.ctw.gps.on), 'GPS uključen tek pritiskom na gumb');
  ok(!(await vis()), 'bez regate: GPS kartica skrivena');
  ok(await boat(), 'bez regate: pozicija broda ostaje na karti');
  await p.screenshot({ path: 'shots/gps741_forecast.png' });
  // race with a course → card back, with "Odavde, sada"
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800);
  await p.evaluate(() => window.ctw.fn.closeSheet()); await p.waitForTimeout(1500);
  ok(await vis(), 'regata Jabuka: GPS kartica vidljiva');
  ok(await p.evaluate(() => !!document.querySelector('#gpsCard #gpsRoute')), 'regata Jabuka: gumb „Odavde, sada” postoji');
  await p.screenshot({ path: 'shots/gps741_race.png' });
  // own regatta, no marks yet → hidden
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', ''); await p.waitForTimeout(800);
  ok(!(await vis()), 'vlastita regata bez staze: kartica skrivena');
  await p.evaluate(() => { const s = document.querySelector('#editDone'); if (s) s.click(); });
  // back to Jabuka, then "Bez regate" (mode pill) → hidden immediately
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800);
  await p.evaluate(() => window.ctw.fn.closeSheet()); await p.waitForTimeout(800);
  ok(await vis(), 'opet regata: kartica vidljiva');
  await p.click('#modePill'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => window.ctw.settings.mode === 'forecast') && !(await vis()), '„Bez regate” (gumb gore): kartica odmah skrivena');
  ok(await boat(), 'pozicija broda i dalje na karti');
  // a GPS fix update must not bring the card back
  await ctx.setGeolocation({ latitude: 43.49, longitude: 16.42, accuracy: 5 }); await p.waitForTimeout(3000);
  ok(!(await vis()), 'nova GPS pozicija bez regate ne vraća karticu');
  // a new start of the app: GPS off again
  await p.reload(); await p.waitForFunction(() => window.ctw && window.ctw.state.set, null, { timeout: 180000 }); await p.waitForTimeout(3000);
  ok(!(await p.evaluate(() => window.ctw.gps.on)), 'ponovno pokretanje aplikacije: GPS isključen');
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
