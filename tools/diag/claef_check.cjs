// 7.4: C-LAEF 1 km in the app – model bar order, coverage (north of 43° N only), routing on the Jabuka course
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPad Pro 11'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (/Returned response is null|amazonaws/.test(e.message)) return; console.log('PAGE ERROR', e.message); bad++; });
  p.on('requestfailed', r => { if (/localhost/.test(r.url())) console.log('REQ FAIL', r.url(), r.failure() && r.failure().errorText); });
  p.on('response', r => { if (/\/data\//.test(r.url())) console.log('RESP', r.status(), r.url().slice(0, 120)); });
  // an old user who once picked the cloud models by hand (no C-LAEF in the list): 7.4 must add it
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'leeloo-dh', cloudUrl: location.origin + '/data/latest.ctw', cloudModels: ['dir_aladin', 'dir_ecmwf', 'italia_meteo_arpae_icon_2i', 'dir_icon_d2', 'dir_icon_eu', 'dir_arpege', 'dir_gfs'] })); });
  await p.goto(base + 'index.html');
  const loaded = await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 }).then(() => true, () => false);
  if (!loaded) { console.log('NIJE UČITANO', JSON.stringify(await p.evaluate(() => ({ err: window.ctw && window.ctw.state.cloudError, dbg: window.ctw && window.ctw.fn.dbg(), src: window.ctw && window.ctw.settings.source, url: window.ctw && window.ctw.settings.cloudUrl })))); }
  await p.waitForTimeout(2500);
  const st = await p.evaluate(async () => {
    const { sample } = await import('./js/field.js'); const s = window.ctw.state.set, f = s.fields.dir_claef, q = [], t = Date.now() + 3 * 3600000;
    const at = (la, lo) => { if (!f) return null; sample(f, ['u', 'v', 'gust'], la, lo, t, q); return q[0] === q[0] ? +Math.hypot(q[0], q[1]).toFixed(1) + '/' + (q[2] === q[2] ? q[2].toFixed(1) : '–') : null; };
    const tabs = [...document.querySelectorAll('#modelTabs [data-id], .mtabs [data-id], [data-model]')].map(x => x.dataset.id || x.dataset.model);
    return { models: s.models, tabs, has: !!f, settingsHas: (window.ctw.settings.cloudModels || ['all']).join(','), meta: f && f.meta, until: f && new Date(f.validUntil || f.times[f.times.length - 1]).toISOString(),
      run: f && f.run && new Date(f.run.runInit).toISOString(), grid: f && `${f.nx}×${f.ny} ${f.dlat.toFixed(3)}°×${f.dlon.toFixed(3)}°`,
      jabuka: at(43.10, 15.46), kvarner: at(44.70, 14.60), split: at(43.45, 16.40), lastovo: at(42.77, 16.90), dubrovnik: at(42.64, 18.05) };
  });
  console.log(JSON.stringify(st, null, 1));
  ok(st.has, 'C-LAEF je u preuzetom setu');
  ok(/dir_claef/.test(st.settingsHas), 'stari ručni izbor modela dobio je C-LAEF (' + st.settingsHas + ')');
  ok(st.models[0] === 'dir_aladin' && st.models[1] === 'dir_claef', 'redoslijed: ALADIN-HR prvi, C-LAEF drugi (' + st.models.join(',') + ')');
  ok(st.jabuka && st.kvarner && st.split, 'vjetar na moru sjeverno od 43° N (Jabuka, Kvarner, Split)');
  ok(!st.lastovo && !st.dubrovnik, 'južno od 43° N nema C-LAEF podataka (Lastovo, Dubrovnik)');
  ok(st.meta && /GeoSphere/.test(st.meta.note) && /CC BY 4\.0/.test(st.meta.note), 'navod izvora i licence u opisu modela');
  // the model bar: C-LAEF second, MOJA (if any) last
  const bar = await p.evaluate(() => [...document.querySelectorAll('#modelChips .chip')].map(x => x.dataset.model));
  console.log('traka modela:', JSON.stringify(bar));
  ok(bar.length && bar[0] === 'dir_aladin' && bar[1] === 'dir_claef', 'traka modela: ALADIN-HR pa C-LAEF');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#modelChips .chip[data-model=dir_claef]')).getPropertyValue('--mc').trim().toLowerCase() === '#c6ff00'), 'C-LAEF ima svoju boju (limun-zelena)');
  await p.evaluate(() => window.ctw.fn.selectModel('dir_claef')); await p.waitForTimeout(1500);
  await p.screenshot({ path: 'shots/claef_map.png' });
  // routing the Jabuka course with C-LAEF only
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800);
  await p.evaluate(() => window.ctw.fn.runRouting(['dir_claef', 'dir_aladin']));
  await p.waitForFunction(() => ['dir_claef', 'dir_aladin'].every(id => { const r = window.ctw.state.routes[id]; return r && (r.ok || r.error); }), null, { timeout: 400000 }).catch(() => {});
  const rr = await p.evaluate(() => ['dir_claef', 'dir_aladin'].map(id => { const r = window.ctw.state.routes[id] || { error: 'nema rute' }; return { id, ok: r.ok, err: r.error, h: r.ok ? +r.stats.hours.toFixed(2) : null, nm: r.ok ? +r.stats.dist.toFixed(1) : null }; }));
  console.log('rute:', JSON.stringify(rr));
  const c = rr.find(x => x.id === 'dir_claef');
  ok(c.ok || /pokriva|43/.test(c.err || ''), `ruta C-LAEF: ${c.ok ? c.h + ' h, ' + c.nm + ' nm' : c.err}`);
  await p.evaluate(() => window.ctw.fn.openSheet('compare')); await p.waitForTimeout(600);
  await p.screenshot({ path: 'shots/claef_compare.png' });
  await p.evaluate(() => window.ctw.fn.openSheet('data')); await p.waitForTimeout(800);
  ok(await p.evaluate(() => /C-LAEF/.test(document.querySelector('#tab-data').textContent)), 'kartica Prognoza navodi C-LAEF');
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
