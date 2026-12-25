// "Odluka" with the real forecast from the cloud and the real measurements: does it find splits, are the numbers sensible, how long it takes
const { chromium } = require('playwright'), H = 3600000;
setTimeout(() => { console.log('VRIJEME ISTEKLO'); process.exit(1); }, 330000);
const C = { palagruza: [1, [43.49, 16.4, 'Split'], [42.39, 16.26, 'Palagruža'], [43.49, 16.4, 'Split']], vis: [2, [43.49, 16.4, 'Split'], [43.08, 16.2, 'Vis']], jabuka: [4, [43.62, 15.55, 'Murter'], [43.09, 15.46, 'Jabuka'], [43.05, 16.0, 'Komiža']], kvarner: [1, [45.05, 13.6, 'Rovinj'], [44.5, 14.2, 'Susak'], [44.1, 14.85, 'Zadar']] };
(async () => { const b = await chromium.launch();
  for (const pair of [['palagruza'], ['jabuka', 'vis'], ['kvarner']]) await Promise.all(pair.map(async (n, ix) => { const ph = !ix;
    const g = await b.newPage({ viewport: ph ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: ph ? 2 : 1, timezoneId: 'Europe/Zagreb' }), err = []; g.on('pageerror', e => err.push(e.message)); await g.addInitScript(() => localStorage.setItem('ctw.intro', 'off'));
    try {
      await g.goto('http://localhost:8097/'); await g.waitForFunction(() => window.ctw && ctw.state.set && ctw.state.set.models.length >= 5, null, { timeout: 60000 }); await g.waitForTimeout(4000);
      await g.evaluate(([[h, ...m], H]) => { document.querySelectorAll('#intro,.intro').forEach(e => e.remove()); ctw.state.particles = false; ctw.settings.mode = 'race'; ctw.course.marks.splice(0, 99, ...m.map(x => ({ lat: x[0], lon: x[1], name: x[2] }))); ctw.course.start = Date.now() + h * H; ctw.fn.openSheet('decision'); }, [C[n], H]);
      await g.waitForTimeout(700); const w0 = Date.now(); await g.evaluate(() => dcRun.click()); await g.waitForFunction(() => ctw.decision.d.res && !ctw.decision.d.busy, null, { timeout: 100000 }).catch(e => err.push(e.message.slice(0, 80)));
      const shot = async k => { const j = await g.screenshot({ type: 'jpeg', quality: 70 }); console.log(`SLIKA ${n}-${k} ${j.toString('base64')}`); };
      console.log('REZ', n, 's', (Date.now() - w0) / 1000, await g.evaluate(() => { const r = ctw.decision.d.res; return r ? JSON.stringify({ modeli: r.models, safe: r.safe, splits: r.splits.map(s => ({ leg: s.leg, gap: +s.gap.toFixed(1), lead: +(s.lead || 0).toFixed(1), D: [s.D.lat.toFixed(2), s.D.lon.toFixed(2)], opt: s.options.map(o => o.side + ':' + o.models.map(m => m.replace(/.*_/, '')).join('+')), loss: s.loss.map(x => x.map(v => v == null ? null : +v.toFixed(1))), f: s.now && s.now.f, share: s.sum && s.sum.share.map(v => +v.toFixed(2)), exp: s.sum && s.sum.exp.map(v => +v.toFixed(1)), prije: s.past.length })) }) : 'nema'; }));
      console.log('TXT', n, (await g.evaluate(() => document.querySelector('#tab-decision').innerText)).replace(/\n+/g, ' / ')); await shot(1);
      await g.evaluate(() => { const e = document.querySelector('.dcm'); if (e) e.scrollIntoView(); }); await g.waitForTimeout(300); await shot(2);
      if (await g.evaluate(() => { const e = document.querySelector('[data-show]'); if (e) e.click(); return !!e; })) { await g.waitForTimeout(3000); await shot(3); }
    } catch (e) { err.push('PAD ' + e.message.slice(0, 200)); }
    console.log('ERR', n, JSON.stringify(err)); await g.close(); }));
  await b.close(); process.exit(0); })();
