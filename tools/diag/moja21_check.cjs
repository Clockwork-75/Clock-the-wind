// 7.4.3: MOJA 2.1 in the app – uses the server's per-zone corrections (obs.json → moja2), falls back to MOJA 1 without them
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const fs = require('fs');
const base = process.argv[2] || 'http://localhost:8080/', OBS = process.argv[3] || '/tmp/o2/obs.json';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
const obs = JSON.parse(fs.readFileSync(OBS, 'utf8'));
async function run(label, o) {
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPad Pro 11'], serviceWorkers: 'block' });
  await ctx.route(/raw\.githubusercontent\.com\/Clockwork-75\/Clock-the-wind\/obs\/obs\.json/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) }));
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (/Returned response is null|amazonaws/.test(e.message)) return; console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'leeloo-dh', cloudUrl: location.origin + '/data/latest.ctw' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.ctw.fn.openSheet('analysis')); await p.waitForTimeout(2500);
  const bm = await p.$('#btnMoja'); if (bm) await bm.click();
  await p.waitForFunction(() => window.ctw.state.set.fields.moja, null, { timeout: 120000 }).catch(() => {});
  const t0 = Date.now(); await p.evaluate(() => window.ctw.fn.dbg && 0); console.log(label, 'MOJA za', ((Date.now() - t0) / 1000).toFixed(1), 's');
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const { sample } = await import('./js/field.js'); const s = window.ctw.state.set, f = s.fields.moja, o = window.ctw.state.obs;
    if (!f) return { none: true, toast: (document.querySelector('#toast') || {}).textContent, obs: !!o };
    const t = o.created * 1000 + 3 * 3600000, q = [], byZ = {};
    for (const p of o.places.filter(p => !p.stale && p.wspd != null && p.zone && p.zone !== 'planina')) {
      sample(f, ['u', 'v'], p.lat, p.lon, t, q); if (q[0] !== q[0]) continue;
      (byZ[p.zone] = byZ[p.zone] || []).push(Math.hypot(q[0], q[1]));
    }
    const mean = a => a && a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null;
    return { d2: s.models.includes('dir_icon_d2'), chipsD2: !!document.querySelector('#modelChips .chip[data-model=dir_icon_d2]'), hasM2: !!o.moja2, zones: o.places.filter(p => p.zone).length, recipe: f.recipe, last: s.models[s.models.length - 1], kn: Object.fromEntries(Object.entries(byZ).map(([z, a]) => [z, mean(a)])), n: Object.fromEntries(Object.entries(byZ).map(([z, a]) => [z, a.length])) };
  });
  console.log(label, JSON.stringify(r));
  await b.close();
  return r;
}
(async () => {
  const m2 = obs.moja2 || {};
  console.log('server moja2:', JSON.stringify({ days: m2.days, zones: Object.keys(m2.fit || {}), star: m2.fit && m2.fit['*'] }));
  ok(obs.places.every(p => p.zone), 'svako mjesto ima zonu (' + [...new Set(obs.places.map(p => p.zone))].join(', ') + ')');
  ok(m2.fit && m2.fit['*'] && Object.keys(m2.fit['*']).length >= 3, 'server je naučio ispravke (' + Object.keys((m2.fit || {})['*'] || {}).length + ' modela)');
  const a = await run('MOJA 2.1', obs);
  ok(a.recipe === '2.1', 'aplikacija koristi recept 2.1');
  ok(!a.d2 && !a.chipsD2, 'ICON-D2 nije u prognozi ni u traci modela');
  ok(!Object.values(obs.skill || {}).some(l => l.some(r => r.id === 'dir_icon_d2')), 'ICON-D2 nije u statistici točnosti');
  ok(!Object.values((obs.moja2 || {}).fit || {}).some(z => z.dir_icon_d2), 'ICON-D2 nije u ispravcima MOJA 2.1');
  ok(a.last === 'moja', 'MOJA zadnja u traci');
  ok(a.kn && a.kn.more != null && a.kn.otoci != null && a.kn.obala != null, 'MOJA ima vjetar u sve tri zone');
  const o1 = JSON.parse(JSON.stringify(obs)); delete o1.moja2;
  const b1 = await run('bez moja2', o1);
  ok(b1.recipe === '1', 'bez serverskih ispravaka: stara MOJA (recept 1)');
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
