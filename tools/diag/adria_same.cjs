// the Adriatic app of this branch against the released one (main): same package → same models, same routes, same screen.  node adria_same.cjs <new> <old>
const pw = require('playwright'), fs = require('fs'); fs.mkdirSync('shots', { recursive: true });
async function run(b, base, tag) {
  const c = await b.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block', timezoneId: 'Europe/Zagreb' }), g = await c.newPage(), err = [], rsh = [];
  g.on('pageerror', e => err.push(e.message)); g.on('request', r => { if (/rsh\/|cycaracing|obs-rsh/.test(r.url())) rsh.push(r.url()); });
  await g.addInitScript(o => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', cloudUrl: o + 'data/latest.ctw' })); }, base);
  await g.goto(base); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 3 && ctw.state.mask, null, { timeout: 90000 });
  const o = { title: await g.title(), models: await g.evaluate(() => ctw.state.set.models), chips: (await g.evaluate(() => [...document.querySelectorAll('.chip,.mchip,#models button')].map(e => e.textContent.trim()))).join('|'), fabs: await g.evaluate(() => [...document.querySelectorAll('#fabs button, #fabs .fab')].filter(e => e.offsetParent).map(e => e.textContent.trim())), tabs: await g.evaluate(() => [...document.querySelectorAll('#sheet [data-tab]')].map(e => e.textContent.trim())), settings: await g.evaluate(() => Object.keys(ctw.settings).sort().join()) };
  o.regattas = await g.evaluate(async () => (await import(location.origin + '/js/courses.js')).REGATTAS.map(r => r.id + ':' + r.name).join('|'));
  o.boats = await g.evaluate(() => { ctw.fn.openSheet('course'); return document.querySelector('#sheet').innerText.length; });
  const start = Math.ceil(Date.now() / 3.6e6) * 3.6e6 + 3.6e6; o.routes = {};
  for (const rg of ['jabuka', 'viska']) {
    await g.evaluate(() => { document.querySelector('#sheet').classList.remove('hidden'); ctw.fn.openSheet('course'); }); await g.waitForTimeout(400); await g.selectOption('#regSel', rg); await g.waitForTimeout(400);
    o.routes[rg] = await g.evaluate(async t => { ctw.course.start = t; await ctw.fn.runRouting(ctw.state.set.models.filter(id => !id.startsWith('clockw'))); const r = ctw.state.routes; return Object.fromEntries([...(r instanceof Map ? r.entries() : Object.entries(r || {}))].map(([k, v]) => [k, JSON.stringify(v, (kk, x) => typeof x === 'number' ? +x.toFixed(5) : /ms$|calc|took|elapsedMs/i.test(kk) ? undefined : x).length + ':' + (v.eta || v.arrive || (v.path && v.path.length && v.path[v.path.length - 1].t) || '?')])); }, start);
  }
  await g.waitForTimeout(500); await g.screenshot({ path: `shots/jadran-${tag}.png` }); o.err = err; o.rsh = rsh.filter(u => !/js\/rsh\.js/.test(u)); await c.close(); return o;
}
(async () => { const b = await pw.webkit.launch(); const [n, s] = await Promise.all([run(b, process.argv[2], 'novo'), run(b, process.argv[3], 'staro')]); let bad = 0;
  for (const k of Object.keys(n)) { const A = JSON.stringify(n[k]), B = JSON.stringify(s[k]); const same = A === B; if (!same) bad++; console.log(same ? 'ISTO ' : 'RAZLIKA', k, A.slice(0, 700), same ? '' : '\n   staro: ' + B.slice(0, 700)); }
  console.log(bad ? `JADRAN: ${bad} razlika` : 'JADRAN: sve isto'); await b.close(); })().catch(e => { console.log('PAD', e.stack); process.exit(1); });
