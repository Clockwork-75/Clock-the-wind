// Diagnostic v7.2: reality checks – wind typed with "Odavde, sada", the model ranking (◉) next to the fastest (★)
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
const POS = { latitude: 43.42, longitude: 15.61, accuracy: 6 };   // Jabuka course, open sea between Vodice and Jabuka
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPad Pro 11'], geolocation: POS, permissions: ['geolocation'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'leeloo-dh' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(600);
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(500);
  ok(await p.isVisible('#rwDir') && await p.isVisible('#rwSpd') && await p.isVisible('#btnLogWind'), 'Routing: polja za vjetar i „Zapiši samo vjetar“');
  // the "truth" = ALADIN (+ a little noise): the ranking must find it
  const truth = await p.evaluate(async P => {
    const { sample } = await import('./js/field.js'); const f = window.ctw.state.set.fields.dir_aladin, q = sample(f, ['u', 'v'], P.latitude, P.longitude, Date.now(), []);
    return { ws: Math.hypot(q[0], q[1]), wd: (Math.atan2(-q[0], -q[1]) * 180 / Math.PI + 360) % 360 };
  }, POS);
  console.log('ALADIN sada:', JSON.stringify(truth));
  await p.fill('#rwDir', String(Math.round(truth.wd + 4))); await p.fill('#rwSpd', (truth.ws * 1.05).toFixed(1));
  await p.selectOption('#nextMark', '1');
  await p.click('#btnGps');
  await p.waitForFunction(() => window.ctw.gpsFn.busy(), null, { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => !window.ctw.gpsFn.busy() && Object.values(window.ctw.state.routes).some(r => r && r.live && r.ok), null, { timeout: 300000 });
  await p.waitForTimeout(1500);
  const c1 = await p.evaluate(() => window.ctw.realFn.realityChecks());
  ok(c1.length === 1 && c1[0].ws > 0 && c1[0].idx === 1, `provjera zapisana s vjetrom: ${JSON.stringify(c1[0])}`);
  ok(await p.evaluate(() => document.querySelector('#rwDir') && document.querySelector('#rwDir').value === ''), 'polja vjetra očišćena nakon zapisa');
  // two earlier checks (1 h and 2 h ago, closer to Vodice) with ALADIN's wind there + noise
  const r = await p.evaluate(async P => {
    const { sample } = await import('./js/field.js'); const c = window.ctw, f = c.state.set.fields.dir_aladin, now = Date.now();
    // times chosen so ALADIN's polar speed fits the path exactly (the "boat" sails like ALADIN says)
    const C = { lat: P.latitude, lon: P.longitude }, B = { lat: 43.51, lon: 15.66 }, A = { lat: 43.60, lon: 15.70 };
    let tB = now - 3600000; for (let i = 0; i < 4; i++) tB = now - c.realFn.modelPathHours(f, [B, C], tB, now) * 3600000;
    let tA = tB - 3600000; for (let i = 0; i < 4; i++) tA = tB - c.realFn.modelPathHours(f, [A, B], tA, tB) * 3600000;
    for (const [t, pt, k] of [[tA, A, 0.95], [tB, B, 1.08]]) {
      const q = sample(f, ['u', 'v'], pt.lat, pt.lon, t, []);
      await c.realFn.addRealityCheck({ t, lat: pt.lat, lon: pt.lon, idx: 1, ws: Math.hypot(q[0], q[1]) * k, wd: ((Math.atan2(-q[0], -q[1]) * 180 / Math.PI + 360 - 6 * k) % 360) });
    }
    c.fn.drawRoutes();
    const sc = c.realFn.realityScores();
    return { hAB: ((tB - tA) / 3600000).toFixed(2), hBC: ((now - tB) / 3600000).toFixed(2), n: c.realFn.realityChecks().length, realId: c.realFn.realId(), ideal: Object.values(c.state.routes).filter(r => r && r.ok).sort((a, b) => a.eta - b.eta).map(r => r.model)[0],
      scores: sc.map(x => `${x.id}: ${x.score.toFixed(2)} (${x.wind ? '±' + x.wind.vec.toFixed(1) + 'kn' : '-'} ${x.speed ? '±' + x.speed.pct.toFixed(0) + '%' : '-'} t${x.trend})`) };
  }, POS);
  console.log(JSON.stringify(r, null, 1));
  ok(r.n === 3, 'tri provjere');
  ok(r.realId === 'dir_aladin', `◉ najbliža stvarnosti = ALADIN (${r.realId})`);
  ok(r.scores.some(x => /%/.test(x) && !/- *t/.test(x.split('(')[1] || '')), 'provjera brzine između provjera izračunata');
  // compare tab: ◉ banner and column; map: green glow
  await p.evaluate(() => window.ctw.fn.openSheet('compare')); await p.waitForTimeout(600);
  const cmp = await p.evaluate(() => ({ banner: !!document.querySelector('#tab-compare .ideal.real'), col: [...document.querySelectorAll('#tab-compare table.cmp th')].map(x => x.textContent).includes('Stvarnost'), txt: (document.querySelector('#tab-compare .ideal.real') || {}).textContent || '' }));
  console.log('ROUTES', JSON.stringify(await p.evaluate(() => Object.entries(window.ctw.state.routes).map(([k, r]) => [k, r && r.model, r && r.ok, r && r.live, r && r.error]))), 'routeView', await p.evaluate(() => window.ctw.settings.routeView + ' sel=' + window.ctw.state.selected));
  console.log('CMP', await p.evaluate(() => document.querySelector('#tab-compare').innerHTML.slice(0, 900)));
  ok(cmp.banner && cmp.col, `Usporedba: ◉ i stupac Stvarnost – ${cmp.txt.trim().slice(0, 120)}`);
  const glow = await p.evaluate(() => { let n = 0; window.ctw.fn.routeLayer().eachLayer(l => { if (l.options && l.options.color === '#00e676') n++; }); return n; });
  ok(glow === 1, `karta: zeleni sjaj na ruti najbližoj stvarnosti (${glow})`);
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(500);
  ok(await p.evaluate(() => /Najbliže stvarnosti/.test(document.querySelector('#tab-routing').textContent) && !!document.querySelector('#tab-routing table.reality tr.real')), 'Routing: tablica ◉ s označenim modelom');
  await p.screenshot({ path: 'shots/reality_routing.png' });
  await p.evaluate(() => window.ctw.fn.openSheet('compare')); await p.waitForTimeout(400); await p.screenshot({ path: 'shots/reality_compare.png' });
  // "Zapiši samo vjetar" adds a check without a route
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(400);
  await p.fill('#rwDir', '200'); await p.fill('#rwSpd', '11'); await p.click('#btnLogWind');
  await p.waitForFunction(() => window.ctw.realFn.realityChecks().length === 4, null, { timeout: 40000 }).catch(() => {});
  console.log('LOGWIND', JSON.stringify(await p.evaluate(() => ({ n: window.ctw.realFn.realityChecks().length, gps: window.ctw.gps.on, toast: (document.querySelector('#toast') || {}).textContent, dir: (document.querySelector('#rwDir') || {}).value }))));
  ok(await p.evaluate(() => window.ctw.realFn.realityChecks().length === 4 && !window.ctw.gps.on), '„Zapiši samo vjetar“: provjera dodana, GPS opet ugašen');
  // stored: after a reload the checks are still there
  await p.reload(); await p.waitForFunction(() => window.ctw && window.ctw.state.set, null, { timeout: 180000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(800);
  console.log('RELOAD', JSON.stringify(await p.evaluate(() => ({ n: window.ctw.realFn.realityChecks().length, key: window.ctw.state.reality.key, course: window.ctw.course.marks.length }))));
  ok(await p.evaluate(() => window.ctw.realFn.realityChecks().length === 4), 'provjere ostaju nakon ponovnog otvaranja');
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
