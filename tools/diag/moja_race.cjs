// Diagnostic: race mode (Jabuka) – MOJA made via "+ Sada" and via Analiza → does it show on the bar and can it be routed?
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
const info = p => p.evaluate(() => {
  const c = window.ctw, st = c.state, s = st.set, o = st.obs, now = Date.now() / 1000, m = s.fields.moja;
  const box = [...document.querySelectorAll('#tab-routing .check input')].map(i => i.value + (i.disabled ? ' (disabled)' : '') + (i.checked ? ' ✓' : ''));
  return { models: s.models.join(','), chips: [...document.querySelectorAll('.chip[data-model]')].map(x => x.dataset.model).join(','), mojaOff: st.mojaOff, ovObs: st.ovObs,
    obs: o ? { created: new Date(o.created * 1000).toISOString(), places: o.places.length, fresh: o.places.filter(p => !p.stale && p.wspd != null && now - p.t < 3 * 3600).length } : null,
    moja: m ? { t0: new Date(m.times[0]).toISOString(), until: new Date(m.validUntil).toISOString(), n: m.times.length } : null,
    start: c.course && c.course.start, routingBoxes: box, toast: (document.querySelector('#toast') || {}).textContent || '' };
});
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  for (const [label, settings] of [['race', { mode: 'race', source: 'cloud', ovObs: true }], ['race-noobs', { mode: 'race', source: 'cloud' }], ['forecast', { mode: 'forecast', source: 'cloud' }]]) {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    p.on('pageerror', e => console.log(label, 'PAGE ERROR', e.message));
    p.on('console', m => { if (/MOJA|rror/i.test(m.text())) console.log(label, 'console:', m.text().slice(0, 300)); });
    await p.addInitScript(s => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify(s)); }, settings);
    await p.goto(base + 'index.html');
    await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
    await p.waitForTimeout(3000);
    if (settings.mode === 'race') { await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800); }
    console.log(label, '1 nakon učitavanja', JSON.stringify(await info(p)));
    // "+ Sada"
    const vis = await p.isVisible('#ovObs'); console.log(label, '#ovObs vidljiv:', vis);
    if (vis) { await p.click('#ovObs'); await p.waitForTimeout(6000); console.log(label, '2 nakon + Sada', JSON.stringify(await info(p))); }
    // Analiza → Izračunaj MOJA
    await p.evaluate(() => window.ctw.fn.openSheet('analysis')).catch(e => console.log('openSheet analysis', e.message));
    await p.waitForTimeout(1500);
    const bm = await p.$('#btnMoja'); console.log(label, '#btnMoja postoji:', !!bm, bm ? await bm.textContent() : '');
    if (bm) { await bm.click(); await p.waitForTimeout(6000); }
    console.log(label, '3 nakon Analiza/MOJA', JSON.stringify(await info(p)));
    await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(800);
    const r4 = await info(p); console.log(label, '4 routing', JSON.stringify(r4));
    console.log(label, r4.chips.includes('moja') ? 'OK   MOJA u traci' : 'FAIL MOJA nije u traci');
    console.log(label, r4.routingBoxes.some(x => x.startsWith('moja') && !x.includes('disabled')) ? 'OK   MOJA u routingu: ' + r4.routingBoxes.find(x => x.startsWith('moja')) : 'FAIL MOJA nije u routingu');
    if (settings.mode === 'race' && r4.routingBoxes.some(x => x.startsWith('moja') && x.includes('✓'))) {
      const rr = await p.evaluate(async () => { const st = window.ctw.state; await window.ctw.fn.runRouting(['moja', 'dir_aladin']); return ['moja', 'dir_aladin'].map(id => id + ': ' + (st.routes[id] ? (st.routes[id].ok ? 'OK ' + ((st.routes[id].eta - st.routes[id].startTime) / 3600000).toFixed(1) + ' h' : 'GREŠKA ' + st.routes[id].error) : '–')).join(' | '); });
      console.log(label, (rr.includes('moja: OK') ? 'OK   ' : 'FAIL ') + 'routing s MOJOM: ' + rr);
    }
    await p.screenshot({ path: `shots/moja_race_${label}.png` });
    await p.close();
  }
  await b.close();
})().catch(e => { console.log('FAIL', e); process.exit(1); });
