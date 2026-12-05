// Diagnostic: where ICON-D2 in the cloud package has no wind (NaN) around central Dalmatia, now
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
(async () => {
  const b = await pw.webkit.launch(); const p = await b.newPage();
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'forecast', source: 'cloud' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  const out = await p.evaluate(async () => {
    const { sample } = await import('./js/field.js');
    const res = {};
    for (const id of ['dir_icon_d2', 'dir_icon_eu', 'dir_aladin']) {
      const f = window.ctw.state.set.fields[id]; if (!f) { res[id] = 'nema'; continue; }
      const t = Date.now(), rows = [];
      for (let la = 44.0; la >= 43.0; la -= 0.1) { let r = la.toFixed(1) + ' '; for (let lo = 15.4; lo <= 17.0; lo += 0.1) { const v = sample(f, ['u', 'v'], la, lo, t); r += v[0] === v[0] ? '#' : '.'; } rows.push(r); }
      const g = sample(f, ['u', 'v'], 43.452, 16.395, t);
      res[id] = { keys: Object.keys(f).filter(k => typeof f[k] !== 'object').map(k => k + '=' + f[k]).join(' '), vars: Object.keys(f.data || f.vars || {}), at: g, times: f.times.slice(0, 3).map(x => new Date(x).toISOString()), map: rows };
    }
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
