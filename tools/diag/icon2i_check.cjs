// ICON-2I in full resolution (2.2 km, MeteoHub) with all the other models on an iPhone – loads, draws, routes, no crash
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPhone 13'] });
  const p = await ctx.newPage();
  let crashed = false; p.on('crash', () => { crashed = true; console.log('PAGE CRASH'); });
  p.on('pageerror', e => { if (/Returned response is null|amazonaws/.test(e.message)) return; console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'leeloo-dh', cloudUrl: location.origin + '/data/latest.ctw' })); });
  const T0 = Date.now();
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 240000 });
  console.log('učitano za', ((Date.now() - T0) / 1000).toFixed(1), 's');
  await p.waitForTimeout(2500);
  const st = await p.evaluate(async () => {
    const { sample } = await import('./js/field.js'); const s = window.ctw.state.set, out = {}; let mem = 0;
    for (const id of s.models) { const f = s.fields[id]; let n = 0; for (const k in f.vars) n += f.vars[k].length * 4; mem += n;
      const q = sample(f, ['u', 'v', 'gust'], 43.45, 16.30, window.ctw.state.time, []);
      out[id] = { grid: `${f.nx}×${f.ny}`, step: `${(f.dlat * 111).toFixed(2)}×${(f.dlon * 111 * Math.cos(44 * Math.PI / 180)).toFixed(2)} km`, MB: +(n / 1048576).toFixed(0), split: q.map(x => x === x ? +x.toFixed(1) : null) }; }
    return { out, memMB: Math.round(mem / 1048576) };
  });
  console.log(JSON.stringify(st, null, 1));
  const ID = 'italia_meteo_arpae_icon_2i', c = st.out[ID];
  ok(c && c.step.split('×').every(x => parseFloat(x) < 2.6), `ICON-2I puna mreža ~2,2 km (${c && c.step}, ${c && c.grid})`);
  ok(c && c.split.every(x => x !== null), 'ICON-2I: vjetar i udari kod Splita');
  await p.evaluate(id => window.ctw.fn.selectModel(id), ID); await p.waitForTimeout(1500);
  await p.evaluate(() => window.ctw.map.setView([43.0, 16.6], 9)); await p.waitForTimeout(2500);
  await p.screenshot({ path: 'shots/icon2i.png' });
  for (const l of ['gust', 'rain', 'storm']) { await p.evaluate(l => document.querySelector(`#layerbar [data-layer=${l}]`).click(), l); await p.waitForTimeout(1500); await p.screenshot({ path: `shots/icon2i_${l}.png` }); }
  const wx = await p.evaluate(id => { const v = window.ctw.state.set.fields[id].vars; return ['precip', 'cape', 'lpi'].map(k => v[k] ? k + ' ' + (v[k].some(x => x === x) ? 'ima' : 'prazno') : k + ' nema'); }, ID);
  console.log('vrijeme uz vjetar:', wx.join(', '));
  await p.evaluate(() => document.querySelector('#layerbar [data-layer=wind]').click());
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800);
  const R0 = Date.now();
  await p.evaluate(id => window.ctw.fn.runRouting([id]), ID);
  await p.waitForFunction(id => { const r = window.ctw.state.routes[id]; return r && (r.ok || r.error); }, ID, { timeout: 300000 }).catch(() => {});
  const rr = await p.evaluate(id => { const r = window.ctw.state.routes[id] || { error: 'nema rute' }; return { ok: !!r.ok, err: r.error, h: r.ok ? +r.stats.hours.toFixed(2) : null }; }, ID);
  console.log('ruta:', JSON.stringify(rr), 'za', ((Date.now() - R0) / 1000).toFixed(0), 's');
  ok(rr.ok, 'routing Jabuka po ICON-2I'); await p.screenshot({ path: 'shots/icon2i_ruta.png' });
  await p.reload(); await p.waitForFunction(id => window.ctw && window.ctw.state.set && window.ctw.state.set.fields[id], ID, { timeout: 240000 }).catch(() => {});
  ok(await p.evaluate(id => !!(window.ctw.state.set && window.ctw.state.set.fields[id] && window.ctw.state.set.fields[id].nx > 250), ID), 'nakon ponovnog otvaranja: puna mreža spremljena i učitana');
  ok(!crashed, 'bez rušenja stranice');
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
