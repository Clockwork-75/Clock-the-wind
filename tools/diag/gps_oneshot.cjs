// Diagnostic v6.2: GPS only on iPhone/iPad, "Ruta odavde, sada" (route from the GPS position, now) and the one-shot GPS
//   node tools/diag/gps_oneshot.cjs http://localhost:8080/
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
const POS = { latitude: 43.452, longitude: 16.395, accuracy: 6 };   // at sea between Split and Mrduja
let bad = 0; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) bad++; };
const ready = p => p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud' && window.ctw.state.boat, null, { timeout: 180000 });
(async () => {
  const b = await pw.webkit.launch();
  require('fs').mkdirSync('shots', { recursive: true });

  // ---- iPhone: GPS is there, off; "Odavde, sada" switches it on only for the fix and off again
  const ctx = await b.newContext({ ...pw.devices['iPhone 13'], geolocation: POS, permissions: ['geolocation'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', gps: false })); });
  await p.goto(base + 'index.html');
  await ready(p); await p.waitForTimeout(1500);
  await p.evaluate(() => window.ctw.fn.openSheet('course'));
  await p.selectOption('#regSel', 'mrdujska'); await p.waitForTimeout(500);
  ok(await p.isVisible('#fabGps'), 'iPhone: GPS gumb vidljiv');
  ok(await p.evaluate(() => !document.body.classList.contains('nogps')), 'iPhone: nema klase nogps');
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(400);
  ok(await p.isVisible('#btnRunTop') && await p.isVisible('#btnGps'), 'Routing: na vrhu „Od starta“ i „Odavde, sada“');
  const t0 = Date.now();
  // GPS on/off history while the route runs
  await p.evaluate(() => { const c = window.ctw; c._gpsLog = []; const iv = setInterval(() => c._gpsLog.push(c.gps ? c.gps.on : null), 100); c._gpsIv = iv; });
  // out-and-back course, no route yet: 'automatski' cannot tell the leg → asks for the next mark (GPS goes off again)
  await p.click('#btnGps');
  await p.waitForFunction(() => document.querySelector('#nextMark.ask'), null, { timeout: 60000 }).catch(() => {});
  ok(await p.evaluate(() => !!document.querySelector('#nextMark.ask') && !window.ctw.gps.on), 'automatski na stazi tamo-natrag: traži oznaku, GPS opet ugašen');
  await p.selectOption('#nextMark', '1');
  await p.click('#btnGps');
  await p.waitForFunction(() => Object.values(window.ctw.state.routes).some(r => r && r.live), null, { timeout: 240000 });
  await p.waitForTimeout(1500);
  const r1 = await p.evaluate(() => { const c = window.ctw, st = c.state; clearInterval(c._gpsIv);
    const rs = Object.values(st.routes).filter(r => r && r.live);
    const r = rs.find(x => x.ok) || rs[0];
    return { n: rs.length, ok: rs.filter(x => x.ok).length, err: rs.filter(x => !x.ok).map(x => x.model + ': ' + x.error), start: r && r.track && r.track[0], t: r && (r.startTime || (r.track && r.track[0] && r.track[0].t)),
      liveFrom: r && r.liveFrom, gpsOn: c.gps ? c.gps.on : 'n/a', setGps: c.settings.gps, wasOn: c._gpsLog.includes(true), toast: (document.querySelector('#toast') || {}).textContent }; });
  console.log(JSON.stringify(r1));
  console.log('D2:', JSON.stringify(await p.evaluate(() => { const f = window.ctw.state.set.fields.dir_icon_d2; if (!f) return null; const e = { s: f.lat0, n: f.lat0 + f.dlat * (f.ny - 1), w: f.lon0, e: f.lon0 + f.dlon * (f.nx - 1) }; return { e, t0: new Date(f.times[0]).toISOString(), until: new Date(f.validUntil).toISOString(), nt: f.times.length }; })));
  ok(r1.ok > 0, `ruta odavde izračunata (${r1.ok}/${r1.n} modela)`);
  ok(r1.start && Math.abs(r1.start.lat - POS.latitude) < 0.02 && Math.abs(r1.start.lon - POS.longitude) < 0.02, 'ruta kreće s GPS pozicije');
  ok(r1.t && Math.abs(r1.t - t0) < 5 * 60000, 'ruta kreće sada');
  ok(r1.wasOn, 'GPS se upalio za poziciju');
  ok(r1.gpsOn === false && !r1.setGps, 'GPS se nakon toga sam ugasio (jednokratno)');
  await p.screenshot({ path: 'shots/gps_oneshot_route.png' });

  // GPS on with ⌖ → the card, minimized, still has "Ruta odavde, sada"; after the route GPS stays on
  await p.evaluate(() => window.ctw.fn.closeSheet && window.ctw.fn.closeSheet());
  await p.click('#fabGps');
  await p.waitForFunction(() => window.ctw.gps && window.ctw.gps.routable(), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  if (!(await p.evaluate(() => window.ctw.settings.gpsMin))) await p.click('#gpsMinB');
  await p.waitForTimeout(500);
  ok(await p.isVisible('#gpsCard #gpsRoute'), 'sažeta GPS kartica: „Ruta odavde, sada“ vidljiva');
  await p.screenshot({ path: 'shots/gps_card_min.png' });
  await p.evaluate(() => Object.values(window.ctw.state.routes).forEach(r => r && (r._old = 1)));
  await p.click('#gpsCard #gpsRoute');
  await p.waitForFunction(() => Object.values(window.ctw.state.routes).some(r => r && r.live && !r._old), null, { timeout: 240000 });
  await p.waitForTimeout(1000);
  ok(await p.evaluate(() => window.ctw.gps.on && window.ctw.settings.gps), 'GPS uključen ⌖ ostaje uključen nakon rute');
  await ctx.close();

  // ---- computer: no GPS anywhere
  const d = await b.newPage({ viewport: { width: 1280, height: 820 } });
  d.on('pageerror', e => { console.log('PAGE ERROR (desktop)', e.message); bad++; });
  await d.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', gps: true })); });
  await d.goto(base + 'index.html');
  await ready(d); await d.waitForTimeout(1500);
  ok(!(await d.isVisible('#fabGps')), 'računalo: GPS gumb skriven');
  ok(!(await d.isVisible('#gpsCard')), 'računalo: GPS kartica skrivena');
  ok(await d.evaluate(() => !window.ctw.gps || !window.ctw.gps.on), 'računalo: GPS se ne pali ni kad je u postavkama ostao uključen');
  await d.evaluate(() => window.ctw.fn.openSheet('settings')); await d.waitForTimeout(300);
  ok(!(await d.evaluate(() => /GPS – pozicija broda/.test(document.querySelector('#sheet').textContent))), 'računalo: nema GPS postavki');
  await d.evaluate(() => window.ctw.fn.openSheet('routing')); await d.waitForTimeout(300);
  ok(!(await d.$('#btnGps')) && await d.isVisible('#btnRun'), 'računalo: Routing bez „Odavde“, s „Izračunaj od starta“');
  await d.screenshot({ path: 'shots/gps_desktop.png' });
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
