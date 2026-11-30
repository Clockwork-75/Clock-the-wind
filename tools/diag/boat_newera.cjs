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
  await b.close();
})();
