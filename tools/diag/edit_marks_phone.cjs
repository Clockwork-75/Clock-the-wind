// 7.2: adding marks on a phone – the panel goes down, a bar stays until "Gotovo", taps on station badges / route lines add marks
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const base = process.argv[2] || 'http://localhost:8080/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  require('fs').mkdirSync('shots', { recursive: true });
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ ...pw.devices['iPhone 13'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); bad++; });
  await p.addInitScript(() => { localStorage.setItem('ctw.intro', 'off'); localStorage.setItem('ctw.settings', JSON.stringify({ mode: 'race', source: 'cloud', boatId: 'leeloo-dh' })); });
  await p.goto(base + 'index.html');
  await p.waitForFunction(() => window.ctw && window.ctw.state.set && window.ctw.state.set.source === 'cloud', null, { timeout: 180000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', 'jabuka'); await p.waitForTimeout(800);
  // one route (ALADIN) so there are route lines on the map
  await p.evaluate(() => { window.ctw.fn.closeSheet(); return window.ctw.fn.runRouting(['dir_aladin']); });
  await p.waitForFunction(() => { const r = window.ctw.state.routes.dir_aladin; return r && (r.ok || r.error); }, null, { timeout: 300000 });
  await p.waitForTimeout(1000);
  const scr = ll => p.evaluate(([la, lo]) => { const m = window.ctw.map, pt = m.latLngToContainerPoint([la, lo]), r = m.getContainer().getBoundingClientRect(); return { x: r.left + pt.x, y: r.top + pt.y }; }, ll);
  const tap = async xy => { await p.touchscreen.tap(xy.x, xy.y); await p.waitForTimeout(700); };
  const nMarks = () => p.evaluate(() => window.ctw.course.marks.length);
  const dlg = () => p.evaluate(() => { const d = document.querySelector('#markDlg'); return !!d && !d.classList.contains('hidden'); });
  // start adding
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.waitForTimeout(500);
  await p.click('#btnEdit'); await p.waitForTimeout(600);
  ok(await p.evaluate(() => document.querySelector('#sheet').classList.contains('hidden')), 'mobitel: panel se spustio, karta slobodna');
  ok(await p.isVisible('#editBar'), 'traka „Dodavanje oznaka … Gotovo“ vidljiva');
  await p.screenshot({ path: 'shots/edit_bar.png' });
  // tap on the route line (middle of the ALADIN track)
  const tr = await p.evaluate(() => { const r = window.ctw.state.routes.dir_aladin; if (!r || !r.ok) return null; const q = r.track[Math.floor(r.track.length / 3)]; return [q.lat, q.lon]; });
  const n0 = await nMarks();
  if (tr) {
    const xy = await scr(tr); console.log('tap na rutu', JSON.stringify(xy));
    await tap(xy);
    ok(await dlg(), 'dodir na liniju rute → otvara se „Nova oznaka“');
    if (await dlg()) { await p.click('#mdOk'); await p.waitForTimeout(500); }
    ok(await nMarks() === n0 + 1, `oznaka dodana (${n0} → ${await nMarks()})`);
  } else ok(false, 'ALADIN ruta nije izračunata');
  // a station badge (like the real ones: marker in the routes pane, a tap opens its bubble) – placed on the map centre-left
  await p.evaluate(() => { const m = window.ctw.map, c = m.getCenter(), L = window.L;
    L.marker([c.lat + 0.02, c.lng - 0.03], { pane: 'routes', icon: L.divIcon({ className: 'obsicon', html: '<div class="obsm buoy"><i class="calm"></i><b>12</b></div>', iconSize: [0, 0] }) })
      .on('click', () => L.popup({ className: 'obspopup' }).setLatLng(m.getCenter()).setContent('postaja').openOn(m)).addTo(m); });
  await p.waitForTimeout(300);
  // tap on an observation-station badge, if any is on screen
  const ob = await p.evaluate(() => { const vw = innerWidth, vh = innerHeight; for (const e of document.querySelectorAll('.leaflet-routes-pane .obsicon, .leaflet-live-pane .bolticon')) { const r = e.getBoundingClientRect(), c = e.firstElementChild ? e.firstElementChild.getBoundingClientRect() : r; const x = c.left + c.width / 2, y = c.top + c.height / 2; if (x > 30 && x < vw - 30 && y > 140 && y < vh - 160) return { x, y, n: document.querySelectorAll('.obsicon').length }; } return { n: document.querySelectorAll('.obsicon').length }; });
  console.log('postaja', JSON.stringify(ob));
  if (ob.x) {
    const n1 = await nMarks(); await tap(ob);
    ok(await dlg() && !(await p.evaluate(() => !!document.querySelector('.obspopup'))), 'dodir na postaju → „Nova oznaka“, ne oblačić postaje');
    if (await dlg()) await p.click('#mdCancel');
    ok(await nMarks() === n1, 'Odustani ne dodaje oznaku');
  } else console.log('(nema postaje na ekranu – preskačem)');
  // still editing after the dialog; closing the panel does not end it
  await p.evaluate(() => { window.ctw.fn.openSheet('course'); window.ctw.fn.closeSheet(); }); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.ctw.state.editing) && await p.isVisible('#editBar'), 'zatvaranje panela NE gasi dodavanje');
  const c = await p.evaluate(() => { const m = window.ctw.map.getCenter(); return [m.lat, m.lng]; });
  await tap(await scr(c)); ok(await dlg(), 'drugi dodir na kartu opet otvara „Nova oznaka“'); if (await dlg()) { await p.click('#mdOk'); await p.waitForTimeout(400); }
  await p.screenshot({ path: 'shots/edit_after.png' });
  // Gotovo
  await p.click('#editDone'); await p.waitForTimeout(600);
  ok(!(await p.evaluate(() => window.ctw.state.editing)) && !(await p.isVisible('#editBar')) && await p.evaluate(() => !document.querySelector('#sheet').classList.contains('hidden') && document.querySelector('#tab-course').classList.contains('on')), '„Gotovo“: dodavanje ugašeno, otvorena Staza s popisom');
  await p.evaluate(() => window.ctw.fn.closeSheet()); await p.waitForTimeout(300);
  const n2 = await nMarks(); await tap(await scr(c)); ok(!(await dlg()) && await nMarks() === n2, 'nakon „Gotovo“ dodir na kartu ne dodaje oznaku');
  // own regatta: start and finish by tapping
  await p.evaluate(() => window.ctw.fn.openSheet('course')); await p.selectOption('#regSel', ''); await p.waitForTimeout(700);
  ok(await p.evaluate(() => window.ctw.state.editing && document.querySelector('#sheet').classList.contains('hidden')), 'vlastita regata: odmah dodavanje, panel spušten');
  const cc = await p.evaluate(() => { const m = window.ctw.map.getCenter(); return [m.lat, m.lng]; });
  await tap(await scr([cc[0] + 0.05, cc[1] - 0.05])); await tap(await scr([cc[0] - 0.05, cc[1] + 0.05]));
  ok(await p.evaluate(() => window.ctw.course.marks.map(m => m.name).join(',')) === 'Start,Cilj', 'dva dodira = Start i Cilj');
  // another tab ends adding
  await p.evaluate(() => window.ctw.fn.openSheet('routing')); await p.waitForTimeout(400);
  ok(!(await p.evaluate(() => window.ctw.state.editing)) && !(await p.isVisible('#editBar')), 'prelazak na Routing gasi dodavanje');
  await b.close();
  console.log(bad ? `\n${bad} GREŠAKA` : '\nSVE OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
