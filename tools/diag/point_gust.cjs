// why the point card shows "–" for gusts of ALADIN-HR / C-LAEF: dump the card and the fields' gust data
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
(async () => {
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPad Pro 11'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (!/Returned response is null|amazonaws/.test(e.message)) console.log('PAGE ERROR', e.message); });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'forecast', source: 'cloud' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const { sample } = await import('./js/field.js'); const s = window.ctw.state.set, out = {};
    for (const id of s.models) {
      const f = s.fields[id], g = f.vars && f.vars.gust; let n = 0, ok = 0;
      if (g) for (let i = 0; i < g.length; i += 97) { n++; if (g[i] === g[i]) ok++; }
      const q = sample(f, ['u', 'v', 'gust'], 43.45, 16.30, window.ctw.state.time, []);
      out[id] = { vars: Object.keys(f.vars || {}).join(','), gustShare: n ? +(ok / n).toFixed(2) : null, t0: new Date(f.times[0]).toISOString().slice(5, 16), at: q.map(x => x === x ? +x.toFixed(1) : null), ext: !!f.ext, extVars: f.ext ? Object.keys(f.ext.vars).join(',') : '' };
    }
    return { time: new Date(window.ctw.state.time).toISOString(), out };
  });
  console.log(JSON.stringify(r, null, 1));
  // tap the sea near Split
  await p.evaluate(() => { const m = window.ctw.map; m.setView([43.45, 16.30], 10); });
  await p.waitForTimeout(800);
  const xy = await p.evaluate(() => { const m = window.ctw.map, pt = m.latLngToContainerPoint([43.45, 16.30]), r = m.getContainer().getBoundingClientRect(); return { x: r.left + pt.x, y: r.top + pt.y }; });
  await p.mouse.click(xy.x, xy.y); await p.waitForTimeout(1200);
  console.log('KARTICA:', await p.evaluate(() => [...document.querySelectorAll('#pointCard table tr')].map(tr => tr.innerText.replace(/\s+/g, ' ')).join(' | ')));
  const SWEEP = async label => console.log(label, JSON.stringify(await p.evaluate(async () => {
    const { sample } = await import('./js/field.js'); const s = window.ctw.state.set, res = {};
    const pts = []; for (let la = 42.5; la <= 45.5; la += 0.25) for (let lo = 13.5; lo <= 18; lo += 0.25) pts.push([la, lo]);
    const t0 = s.times[0], t1 = s.times[s.times.length - 1];
    for (const id of ['dir_aladin', 'dir_claef', 'italia_meteo_arpae_icon_2i', 'dir_arpege']) {
      const f = s.fields[id]; if (!f) { res[id] = 'nema'; continue; }
      let bad = 0, ok = 0, ex = null;
      for (let t = t0; t <= Math.min(t1, t0 + 100 * 3600000); t += 3600000) for (const [la, lo] of pts) {
        const q = sample(f, ['u', 'v', 'gust'], la, lo, t, []);
        if (q[0] === q[0]) { if (q[2] === q[2]) ok++; else { bad++; if (!ex) ex = [la, lo, new Date(t).toISOString().slice(5, 13)]; } }
      }
      res[id] = { ok, bad, ex, vars: Object.keys(f.vars).join(','), fb: (f.fallback || []).length };
    }
    return res;
  })));
  await SWEEP('SWEEP-1');
  await p.reload(); await p.waitForFunction(() => window.ctw && window.ctw.state.set, null, { timeout: 180000 }); await p.waitForTimeout(3000);
  console.log('nakon reload, izvor:', await p.evaluate(() => window.ctw.state.set.source + ' ' + window.ctw.state.set.id));
  await SWEEP('SWEEP-2');
  await b.close();
})().catch(e => { console.log('FAIL', e); process.exit(1); });
