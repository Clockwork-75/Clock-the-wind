// Diagnostic v7.0: LeeLoo ORC DH 2026, Fugu ORC/IMS 2026, Farabut ORC DH 2026 – polar values, picker, a Jabuka routing each
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
const CASES = [
  { id: 'leeloo-dh', v90_12: 8.68, v135_20: 12.75, label: 'ORC Double Handed 2026', group: 'LeeLoo' },
  { id: 'fugu-orc26', v90_12: 7.49, v135_20: 9.89, label: 'ORC/IMS 2026', group: 'Fugu' },
  { id: 'farabut', v90_12: 8.48, v135_20: 12.81, label: null, group: 'Farabut' },
];
(async () => {
  const b = await pw.webkit.launch();
  require('fs').mkdirSync('shots', { recursive: true });
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    p.on('pageerror', e => { console.log('PAGE ERROR', c.id, e.message); bad++; });
    await p.addInitScript(id => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: id })); }, c.id);
    await p.goto(base + 'index.html');
    await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud' && window.ctw.state.boat, null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => window.ctw.fn.openSheet('course'));
    await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const w = window.ctw, st = w.state, f = d => new Date(d + 3600000).toISOString().slice(5, 16).replace('T', ' ');
      const o = { boat: st.boat.id, name: st.boat.name, draft: w.settings.draft, v90_12: st.polar.speed(90, 12), v135_20: st.polar.speed(135, 20), v40_10: st.polar.speed(40, 10), v170_16: st.polar.speed(170, 16) };
      w.fn.openSheet('routing');
      o.groups = [...document.querySelectorAll('#sheet [data-bgroup]')].map(x => x.textContent.trim());
      o.variants = [...document.querySelectorAll('#sheet .seg.small [data-boat]')].map(x => x.textContent.trim() + (x.classList.contains('on') ? ' *' : ''));
      const want = ['dir_aladin', 'dir_icon_eu'].filter(id => st.set.fields[id]);
      await w.fn.runRouting(want);
      o.results = want.map(id => { const q = st.routes[id]; return `${id}: ${q ? (q.ok ? 'OK cilj ' + f(q.eta) + ' · ' + ((q.eta - q.startTime) / 3600000).toFixed(1) + ' h' : 'GREŠKA ' + q.error) : 'nije računato'}`; });
      o.allOk = want.length > 0 && want.every(id => st.routes[id] && st.routes[id].ok);
      return o;
    });
    console.log(JSON.stringify(r));
    ok(r.boat === c.id, `${c.id}: odabran`);
    ok(Math.abs(r.v90_12 - c.v90_12) < 0.02 && Math.abs(r.v135_20 - c.v135_20) < 0.02, `${c.id}: 90°/12 kn ${r.v90_12.toFixed(2)} (cert ${c.v90_12}), 135°/20 kn ${r.v135_20.toFixed(2)} (cert ${c.v135_20})`);
    ok(r.groups.some(g => g.includes(c.group)), `${c.id}: brod ${c.group} u izboru`);
    if (c.label) ok(r.variants.some(v => v.includes(c.label) && v.endsWith('*')), `${c.id}: varijanta „${c.label}“ označena`);
    ok(r.allOk, `${c.id}: routing Jabuka – ${r.results.join(' | ')}`);
    await p.screenshot({ path: `shots/boat_${c.id}.png` });
    await p.close();
  }
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
