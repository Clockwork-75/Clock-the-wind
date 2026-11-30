// Diagnostic: the app with the boat Newera (Reacher 780, ORC DH 2026) chosen – polar, draft, a routing Jabuka with ALADIN
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
(async () => {
  const b = await pw.webkit.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
  p.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'newera' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud' && window.ctw.state.boat, null, { timeout: 180000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.ctw.fn.openSheet('course'));
  await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(500);
  const out = await p.evaluate(async () => {
    const c = window.ctw, st = c.state, f = d => new Date(d + 3600000).toISOString().slice(5, 16).replace('T', ' ');
    const info = { boat: st.boat.id + ' | ' + st.boat.name, draft: c.settings.draft, v12_90: st.polar.speed(90, 12).toFixed(2), v8_beat: st.polar.speed(40, 8).toFixed(2), version: document.body.innerHTML.match(/Verzija [0-9.]+/) && document.body.innerHTML.match(/Verzija [0-9.]+/)[0] };
    c.fn.openSheet('routing');
    info.boatOptions = [...document.querySelectorAll('#sheet select option')].map(o => o.textContent).filter(t => /Newera|Grampi/.test(t));
    const want = ['dir_aladin', 'dir_icon_eu'].filter(id => st.set.fields[id]);
    await c.fn.runRouting(want);
    info.results = want.map(id => { const r = st.routes[id]; return `${id}: ${r ? (r.ok ? 'OK cilj ' + f(r.eta) : 'GREŠKA ' + r.error) : 'nije računato'}`; });
    return info;
  });
  console.log(JSON.stringify(out, null, 1));
  require('fs').mkdirSync('shots', { recursive: true });
  await p.screenshot({ path: 'shots/newera.png' });
  // ruler: real taps on the map (Split → Vis area), then drag B
  const q = await b.newPage({ viewport: { width: 1180, height: 820 } });
  q.on('pageerror', e => console.log('PAGE ERROR (ravnalo)', e.message));
  await q.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'forecast', source: 'cloud' })); });
  await q.goto(base + 'index.html');
  await q.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await q.waitForTimeout(1500);
  await q.evaluate(() => window.ctw.map.setView([43.3, 16.3], 9, { animate: false }));
  await q.waitForTimeout(800);
  await q.click('#tglRuler');
  const px = ll => q.evaluate(ll => { const m = window.ctw.map, pt = m.latLngToContainerPoint(ll), r = m.getContainer().getBoundingClientRect(); return { x: r.left + pt.x, y: r.top + pt.y }; }, ll);
  const A = await px([43.5, 16.4]), B = await px([43.0, 16.4]);
  await q.mouse.click(A.x, A.y); await q.waitForTimeout(300);
  await q.mouse.move(B.x - 40, B.y - 40, { steps: 3 }); await q.waitForTimeout(200);
  const preview = await q.evaluate(() => (document.querySelector('.rulertip') || {}).textContent || 'NEMA');
  await q.mouse.click(B.x, B.y); await q.waitForTimeout(400);
  const r1 = await q.evaluate(() => ({ tip: (document.querySelector('.rulertip') || {}).textContent, pts: document.querySelectorAll('.rulerpt').length, popup: !!document.querySelector('.leaflet-popup') }));
  await q.screenshot({ path: 'shots/ravnalo.png' });
  // drag B east
  const C = await px([43.0, 16.9]);
  await q.mouse.move(B.x, B.y); await q.mouse.down(); await q.mouse.move(C.x, C.y, { steps: 8 }); await q.mouse.up(); await q.waitForTimeout(400);
  const r2 = await q.evaluate(() => (document.querySelector('.rulertip') || {}).textContent);
  const calc = await q.evaluate(() => { const f = window.ctw.rulerFn.rhumb; return [f({ lat: 43.5, lng: 16.4 }, { lat: 43.0, lng: 16.4 }), f({ lat: 43, lng: 16 }, { lat: 43, lng: 17 })]; });
  await q.click('#tglRuler'); await q.waitForTimeout(300);
  const off = await q.evaluate(() => document.querySelectorAll('.rulerpt,.rulertip').length);
  console.log(JSON.stringify({ preview, r1, r2, calc, offLeft: off }, null, 1));
  await b.close();
})();
