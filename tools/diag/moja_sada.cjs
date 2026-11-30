// Diagnostic: forecast mode, "+ Sada" pressed by the user – does MOJA appear on the model bar? (fresh settings and with mojaOff)
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
async function run(label, settings) {
  const b = await pw.webkit.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
  p.on('pageerror', e => console.log(label, 'PAGE ERROR', e.message));
  p.on('console', m => { if (/MOJA|error/i.test(m.text())) console.log(label, 'console:', m.text().slice(0, 300)); });
  await p.addInitScript(s => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify(s)); }, settings);
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await p.waitForTimeout(2500);
  const before = await p.evaluate(() => window.ctw.state.set.models.join(','));
  await p.click('#ovObs');
  await p.waitForFunction(() => window.ctw.state.obs, null, { timeout: 60000 }).catch(() => console.log(label, 'obs nije učitan'));
  await p.waitForTimeout(4000);
  const out = await p.evaluate(() => {
    const c = window.ctw, st = c.state, o = st.obs, now = Date.now() / 1000;
    const fresh = o ? o.places.filter(p => !p.stale && p.wspd != null && now - p.t < 3 * 3600).length : null;
    const chips = [...document.querySelectorAll('.chip[data-model]')].map(x => x.dataset.model).join(',');
    const err = null;
    return { ovObs: st.ovObs, obsCreated: o && new Date(o.created * 1000).toISOString(), fresh, models: st.set.models.join(','), chips, mojaOff: JSON.parse(localStorage.getItem('ctw.settings') || '{}').mojaOff, err };
  });
  // the user hides MOJA with ✕, then switches '+ Sada' off and on again – MOJA must come back
  const x = await p.$('.chip[data-model="moja"] .chipx');
  if (x) { await x.click(); await p.waitForTimeout(500); out.afterX = await p.evaluate(() => [...document.querySelectorAll('.chip[data-model]')].map(x => x.dataset.model).includes('moja'));
    await p.click('#ovObs'); await p.waitForTimeout(800); await p.click('#ovObs'); await p.waitForTimeout(5000);
    out.afterSadaAgain = await p.evaluate(() => [...document.querySelectorAll('.chip[data-model]')].map(x => x.dataset.model).includes('moja')); }
  out.stored = await p.evaluate(() => JSON.parse(localStorage.getItem('ctw.settings') || '{}').mojaOff);
  console.log(label, 'prije:', before); console.log(label, JSON.stringify(out, null, 1));
  await p.screenshot({ path: `shots/moja_sada_${label}.png` });
  await b.close();
}
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  await run('svjeze', { mode: 'forecast', source: 'cloud' });
  await run('mojaOff', { mode: 'forecast', source: 'cloud', mojaOff: true });
})();
