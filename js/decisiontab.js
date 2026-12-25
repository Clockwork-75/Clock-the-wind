// Clock the Wind – the "Odluka" tab: where the models' routes part, until when to choose, what a wrong choice costs and which side
// the buoys and stations support. Loaded only when the tab is opened; nothing is drawn on the chart until asked for.
import * as X from './decision.js';
import { distNm } from './geo.js';
import { segmentHitsLand } from './landmask.js';

const H1 = 3600000, COL = { Lijevo: '#ff5a52', Sredina: '#ffc93c', Desno: '#2fd07a' }, WAY = { Lijevo: 'lijevo', Sredina: 'sredinom', Desno: 'desno' };
const ROSE = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const mins = m => m == null ? '–' : m < .5 ? '0' : m < 90 ? `${Math.round(m)} min` : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
const n1 = x => x.toFixed(1).replace('.', ',');
const wtxt = v => { if (!v) return '–'; const s = Math.hypot(v[0], v[1]); if (s < 1) return 'tiho'; const d = (Math.atan2(-v[0], -v[1]) * 180 / Math.PI + 360) % 360; return `${ROSE[Math.round(d / 22.5) % 16]} ${Math.round(s)}`; };

export function initDecision(c) {
  const { L, map, state, course, toast, fmtTime, escH } = c, layer = L.layerGroup(), d = { res: null, busy: '', shown: -1, timer: 0, asked: 0 };
  const el = () => document.querySelector('#tab-decision'), open = () => { const e = el(); return e && e.classList.contains('on') && !document.querySelector('#sheet').classList.contains('hidden'); };
  const name = id => escH((c.modelById(id) || {}).name || id);
  const say = t => { d.busy = t; const b = el() && el().querySelector('#dcBusy'); if (b) b.textContent = t; };
  // all routes of a stage over the free workers
  async function many(jobs, label, F) {   // F = the forecast as it was at the start: a refill meanwhile must not mix two forecasts
    const ws = c.getWorkers(), base = c.routeOpts(), step = L => Math.max(base.dtMin, L > 90 ? 20 : L > 45 ? 15 : 10), out = new Array(jobs.length), polar = state.polar.serialize(), marine = F.marine; let next = 0, done = 0; say(`${label} 0/${jobs.length}`);
    await Promise.all(ws.map(async w => { while (next < jobs.length) { const i = next++, J = jobs[i], id = Math.random();
      out[i] = await new Promise(ok => { const f = e => { if (e.data.id !== id || e.data.progress != null) return; w.removeEventListener('message', f); ok(e.data.result); }; w.addEventListener('message', f);
        w.postMessage({ cmd: 'route', id, wind: F[J.m], marine, polar, marks: J.marks, startTime: J.t, opts: { ...base, dtMin: step(J.marks.slice(1).reduce((q, m, k) => q + distNm(J.marks[k].lat, J.marks[k].lon, m.lat, m.lon), 0)), sails: false, prune: 'hybrid', headingStep: 4, sectorDeg: 2 } }); });
      say(`${label} ${++done}/${jobs.length}`); } }));
    return out;
  }
  async function run(live) {
    if (d.busy) return; if (!state.set) return toast('Prvo preuzmi prognozu (kartica Prognoza)', 4000); if (course.marks.length < 2) return toast('Staza nema start i cilj', 4000);
    try {
      let marks = course.marks, t0 = c.raceStart(); say('Pripremam…'); render();
      if (live) { say('Tražim točnu GPS poziciju…'); const f = await c.fix(); if (!f) { d.busy = ''; return render(); } marks = [{ name: 'Moja pozicija', lat: f.lat, lon: f.lon }, ...marks.slice(f.idx)]; t0 = Math.floor(Date.now() / 60000) * 60000; }
      const set = state.set, F0 = { ...set.fields }, M = c.models().filter(id => { const f = set.fields[id]; return f.times[0] <= t0 && (f.validUntil || f.times[f.times.length - 1]) > t0; });
      if (M.length < 2) { d.busy = ''; render(); return toast(M.length ? 'Za usporedbu trebaju barem dva modela u prognozi' : 'Prognoza ne pokriva vrijeme starta – preuzmi novu ili promijeni start', 6000); }
      const mk = c.marksForRouting(marks), R = await many(M.map(m => ({ m, marks: mk, t: t0 })), 'Rute po modelima', F0), ok = M.map((id, j) => ({ id, ...R[j] })).filter(r => r.ok);
      if (ok.length < 2) { d.busy = ''; render(); return toast('Nema dovoljno ruta za usporedbu: ' + (R.find(r => !r.ok) || {}).error, 7000); }
      const S = X.findSplits(ok, state.mask).slice(0, 3), jobs = [];
      for (const s of S) { s.name0 = marks[s.leg].name || (s.leg ? 'Oznaka ' + s.leg : 'Start'); s.name1 = marks[s.leg + 1].name || 'Oznaka ' + (s.leg + 1); s.t0 = s.leg ? s.t0 : t0; s.job = jobs.length; for (const op of s.options) for (const r of ok) jobs.push({ m: r.id, marks: [s.from, { ...op.gate, name: 'g' }, s.to], t: s.t0 }); if (s.leg) for (const r of ok) jobs.push({ m: r.id, marks: [s.from, s.to], t: s.t0 }); }
      const Q = jobs.length ? await many(jobs, 'Što gubiš ako pogriješiš', F0) : [], J = ok.length, h = r => r && r.ok ? (r.eta - r.startTime) / H1 : null;
      for (const s of S) { const T = s.options.map((_, k) => ok.map((_, j) => h(Q[s.job + k * J + j]))), T0 = s.leg ? ok.map((_, j) => h(Q[s.job + s.options.length * J + j])) : ok.map(r => (r.legs[0].eta - t0) / H1); s.loss = X.losses(T, T0); s.max = Math.max(0, ...s.loss.flat().filter(v => v != null)); s.safe = s.loss.findIndex(r => r.every(v => v == null || v < 1)); if (s.safe < 0) { X.dropWorse(s); if (s.options.length === 1) s.safe = 0; } }
      d.res = { set, F: F0, live, t0, at: Date.now(), models: ok.map(r => r.id), eta: ok.map(r => r.eta), splits: S.filter(s => s.max >= 1 && s.safe < 0).sort((a, b) => a.leg - b.leg), safe: S.filter(s => s.max >= 1 && s.safe >= 0).map(s => ({ a: s.name0, b: s.name1, side: s.options[s.safe].side, max: s.max })), small: S.length > 0, out: M.filter(id => !ok.some(r => r.id === id)) };
      say('Uspoređujem s mjerenjima…'); await Promise.all([c.loadObs(), loadPast()]); d.busy = ''; assess(); hide(); render(); follow();
    } catch (e) { d.busy = ''; render(); toast('Odluka: ' + e.message, 7000); }
  }
  // what the models said for the last 12 h at the stations: the cloud package itself starts only ~2 h back
  async function loadPast() {
    if (d.past && Date.now() - d.past.got < 8 * 60000 || !navigator.onLine) return;
    try { const r = await fetch(c.PAST + '?t=' + Math.floor(Date.now() / 300000), { cache: 'no-cache' }); if (r.ok) d.past = { ...await r.json(), got: Date.now() }; } catch { /* the package alone, with fewer hours */ }
  }
  // which side the measurements support now, and how that changed in the last hours
  function assess() {
    const r = d.res, o = state.obs; if (!r) return; const F = r.models.map(id => state.set && state.set.fields[id] || r.F[id]), now = Date.now();
    const sk = o && o.skill && (o.skill['72h'] || o.skill['24h']) || [], prior = r.models.map(id => { const x = sk.find(q => q.id === id); return x ? x.mae : NaN; });
    for (const s of r.splits) {
      const lead = (s.D.t - now) / H1, st = o ? X.stations(s, o.places) : [], fresh = o && now / 1000 - o.created < 3 * 3600, one = t => { const f = X.fit(F, st, o.series || {}, t, d.past && d.past.models, r.models), w = X.weights(f.err, Math.max(0, (s.D.t - t) / H1)); return { t, f, ...X.lean(s.loss, w, f.err), w }; };
      s.lead = lead; s.early = lead > 12; s.use = !s.early && fresh && st.length > 0; s.now = null; s.past = [];
      if (s.use) { const t = o.created * 1000, a = one(t); if (a.f.n >= 6 && a.f.places >= 2 && a.side >= 0) { s.now = a; s.past = [3, 2, 1].map(h => one(t - h * H1)).filter(q => q.f.n >= 6 && q.f.hours >= 2 && q.side >= 0); } }
      s.sum = s.now || { ...X.lean(s.loss, X.weights(prior, 8), prior), prior: true };
      const K = s.options.length, tw = Math.max(now, Math.min(s.D.t, now + 6 * H1)); s.watchT = Math.ceil(tw / H1 - .25) * H1;
      s.watch = lead > 0 && !s.early ? X.telling(F, s.sum.best, K, st, s.watchT).slice(0, 3) : [];
      s.sta = s.now ? X.telling(F, s.sum.best, K, st, o.created * 1000).map(x => { const m = X.reading(x.p, o.series || {}, o.created * 1000) || X.reading(x.p, o.series || {}, o.created * 1000 - 1200000); if (!m) return null; const e = x.g.map(g => g ? Math.hypot(g.u - m[0], g.v - m[1]) : Infinity), q = e.map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]); return { ...x, m, for: q[1][0] - q[0][0] >= 1 ? q[0][1] : -1 }; }).filter(Boolean).slice(0, 5) : [];
    }
  }
  // until the last decision the measurements are fetched again every 10 minutes; a change of side is said aloud
  function follow() {
    clearInterval(d.timer); d.timer = setInterval(async () => {
      const r = d.res; if (!r || !r.splits.some(s => s.D.t > Date.now() - H1 / 2)) return clearInterval(d.timer); if (document.hidden || d.busy) return;
      const was = r.splits.map(s => s.now ? s.now.side : -1); await Promise.all([c.loadObs(true), loadPast()]); assess();
      r.splits.forEach((s, i) => { if (s.now && s.lead > 0 && s.now.side !== was[i] && s.now.clear >= .5) toast(`Odluka do ${fmtTime(s.D.t, false)}: mjerenja sada naginju ${WAY[s.options[s.now.side].side]}`, 8000); });
      if (open()) render();
    }, 10 * 60000);
  }
  // the name of something near a point, for orientation
  function near(p) {
    const add = { tjesnac: 0, otok: 0, grad: .5, gradic: .5, rt: .8, hrid: 1.2, selo: 1.5, uvala: 2.5 }; let b = null, bs = 5;
    for (const n of state.names || []) { if (add[n.k] == null || Math.abs(n.lat - p.lat) > .2 || Math.abs(n.lon - p.lon) > .3) continue; const s = Math.max(0, distNm(p.lat, p.lon, n.lat, n.lon) - (n.k === 'otok' || n.k === 'tjesnac' ? n.km / 4 : 0)) + add[n.k]; if (s < bs) { bs = s; b = n; } }
    return b ? escH(b.name) : '';
  }
  const hide = () => { layer.clearLayers(); layer.remove(); d.shown = -1; };
  function show(i) {
    hide(); const s = d.res.splits[i]; d.shown = i; c.closeSheet(); layer.addTo(map);
    const way = s.options.map(o => [...(o.at && state.mask && segmentHitsLand(state.mask, s.D.lat, s.D.lon, o.at.lat, o.at.lon) ? [] : [[s.D.lat, s.D.lon]]), ...(o.at ? [[o.at.lat, o.at.lon]] : []), ...o.track.filter(q => q.t > (o.at ? o.tD : s.D.t) + 60000).map(q => [q.lat, q.lon])]); map.fitBounds(way.flat(), { padding: [60, 90], animate: false });
    // the names stand outside of the lines: the left one to the left of the way, the right one to the right, the middle one further on; the time behind the start of the decision
    d.way = way; const px = q => map.latLngToContainerPoint(q), a = px([s.D.lat, s.D.lon]), z = px(way[0][way[0].length - 1]), l = Math.hypot(z.x - a.x, z.y - a.y) || 1, ux = (z.x - a.x) / l, uy = (z.y - a.y) / l, at = (x, y) => `left:${Math.round(x)}px;top:${Math.round(y)}px`;
    s.options.forEach((o, k) => { const p = way[k], C = COL[o.side], side = o.side === 'Lijevo' ? 1 : o.side === 'Desno' ? -1 : 0, along = q => { const e = px(q); return (e.x - a.x) * ux + (e.y - a.y) * uy; };
      const spot = side ? [o.gate.lat, o.gate.lon] : p.reduce((b, q) => Math.abs(along(q) - .72 * l) < Math.abs(along(b) - .72 * l) ? q : b, p[0]);
      L.polyline(p, { pane: 'routes', color: '#0a1426', weight: 8, opacity: .6, interactive: false }).addTo(layer); L.polyline(p, { pane: 'routes', color: C, weight: 4.5, interactive: false }).addTo(layer);
      L.marker(spot, { pane: 'routes', interactive: false, icon: L.divIcon({ className: 'dcpin', html: `<b style="background:${C};${at(side * uy * 44, -side * ux * 22)}">${o.side}</b>`, iconSize: [0, 0] }) }).addTo(layer); });
    L.marker([s.D.lat, s.D.lon], { pane: 'routes', interactive: false, zIndexOffset: 500, icon: L.divIcon({ className: 'dcpin', html: `<i></i><b class="d" style="${at(-ux * 74, -uy * 28)}">Odluka do ${fmtTime(s.D.t, false)}</b>`, iconSize: [0, 0] }) }).addTo(layer);
  }
  const chip = (o, t = o.side) => `<span class="dcs" style="--c:${COL[o.side]}">${t}</span>`;
  const bar = (s, q) => `<div class="dcb">${s.options.map((o, k) => q.share[k] > .005 ? `<i style="flex:${q.share[k]};background:${COL[o.side]}">${q.share[k] >= .16 ? Math.round(q.share[k] * 100) + ' %' : ''}</i>` : '').join('')}</div>`;
  function verdict(s) {
    const a = s.now, o = s.options; if (s.lead < -.1) return 'Vrijeme za ovu odluku je prošlo.';
    if (!a) return s.early ? `Prerano za mjerenja: odluka je za ${Math.round(s.lead)} h, a mjerenja vrijede tek zadnjih 12 h prije nje. Zasad vrijedi dosadašnja točnost modela.` : 'Nema dovoljno svježih mjerenja uz ovaj dio staze. Zasad vrijedi dosadašnja točnost modela.';
    const far = s.lead > 3, pct = a.clear >= 2 ? (far ? 8 : 9) : a.clear >= 1 ? (far ? 7 : 8) : far ? 7 : 7.5;
    const by = a.err.map((v, k) => [v, k]).filter(x => x[0] === x[0]).sort((x, y) => x[0] - y[0]), out = by[2] && by[2][0] - by[1][0] >= 1 ? by[2] : null;
    if (a.clear < .5 && out) return `Mjerenja govore <b>protiv</b> ${chip(o[out[1]], { Lijevo: 'lijeve strane', Sredina: 'sredine', Desno: 'desne strane' }[o[out[1]].side])}: ti modeli griješe ${n1(out[0] - by[0][0])} čv više. Između preostale dvije još ne presuđuju.`;
    if (a.clear < .5) return `Mjerenja <b>još ne presuđuju</b>: skupine modela jednako dobro pogađaju postaje (razlika ${n1(a.clear)} čv).`;
    const N = a.best.filter(k => k === a.side).length, M = a.best.length, few = N < M / 2 ? ` Iza te strane ${N === 1 ? 'stoji samo 1 model' : N < 5 ? `stoje samo ${N} modela` : `stoji ${N} modela`} od ${M}.` : '';
    return `Mjerenja ${a.clear >= 1 ? '<b>jasno</b>' : '<b>blago</b>'} naginju ${chip(o[a.side], WAY[o[a.side].side])}: ti modeli zadnjih ${a.f.hours} h griješe ${n1(a.err[a.side])} čv, ostali ${n1(a.err[a.side] + a.clear)} čv i više.${few}${a.f.hours >= 5 ? ` Takva prednost se u provjeri održala u oko ${String(pct).replace('.', ',')} od 10 slučajeva.` : ' Usporedba je zasad kratka, uzmi je s rezervom.'}`;
  }
  function card(s, i) {
    const o = s.options, a = s.sum, K = o.length, grp = o.map((_, g) => o.map((_, k) => { const v = s.loss[k].filter((x, j) => a.best[j] === g && x != null); return v.length ? v.reduce((p, x) => p + x, 0) / v.length : null; })), G = o.map((_, g) => g).filter(g => a.best.includes(g)), pk = o[a.pick], nm = near(s.D), M = d.res.models;
    const ex = a.exp.map((v, k) => [v, k]).filter(x => x[0] != null).sort((x, y) => x[0] - y[0]), good = ex.filter(x => x[0] - ex[0][0] < 1).map(x => x[1]), rest = ex.filter(x => x[0] - ex[0][0] >= 1), worst = s.loss.map((r, k) => [Math.max(...r.filter(v => v != null)), k]).filter(x => x[0] > -Infinity && s.loss[x[1]].filter(v => v != null).length >= .6 * M.length).sort((x, y) => x[0] - y[0])[0];
    return `<div class="dcc"><h4>${i + 1}. odluka <small>${escH(s.name0)} → ${escH(s.name1)}</small></h4>
      <div class="dcw">${s.D.atStart ? 'Odluka je <b>već na početku</b>' : `Odluči do <b>${fmtTime(s.D.t)}</b>`}<small>${s.lead > 0 ? `još ${mins(s.lead * 60)}` : 'prošlo'}${nm ? ` · blizu: ${nm}` : ''} · putovi se razmaknu do ${n1(s.gap)} NM</small></div>
      <div class="dcp" style="--c:${COL[pk.side]}">Prijedlog: <b>${rest.length ? good.map(k => WAY[o[k].side]).join(' ili ') : 'svejedno'}</b><small>očekivani gubitak ${mins(ex[0][0])}${rest.length ? `, a ${rest.map(x => `${WAY[o[x[1]].side]} ${mins(x[0])}`).join(', ')}` : ' na svakoj strani'}${rest.length && !good.includes(a.share.indexOf(Math.max(...a.share))) && a.share[a.pick] < Math.max(...a.share) - .2 ? ' · druga strana je vjerojatnija, ali ovdje manje gubiš ako pogriješiš' : ''}${worst ? ` · najmanji rizik: ${WAY[o[worst[1]].side]} (najviše −${mins(worst[0])})` : ''}</small></div>
      <div class="note">${verdict(s)}</div>
      ${bar(s, a)}<div class="dcl">${a.prior ? 'broj modela iza svake strane, prema njihovoj dosadašnjoj točnosti' : `broj modela iza svake strane; više vrijede oni koji bolje pogađaju mjerenja (postaja: ${a.f.places})`}</div>
      ${s.past.length ? `<div class="dct">${[...s.past, s.now].map(q => `<div><small>${fmtTime(q.t, false)}</small>${bar(s, q)}</div>`).join('')}</div>` : ''}
      <h5>Koliko gubiš ako pogriješiš</h5>
      <table class="dbt dcm"><tr><th>Ti odeš</th>${G.map(g => `<th>ako je točno<br>${chip(o[g])}</th>`).join('')}</tr>${o.map((x, k) => `<tr><td>${chip(x)}</td>${G.map(g => `<td class="${grp[g][k] == null ? '' : grp[g][k] < 1.5 ? 'ok' : grp[g][k] >= .5 * s.max && grp[g][k] >= 5 ? 'bad' : ''}">${grp[g][k] == null ? '–' : grp[g][k] < 1.5 ? 'najbrže' : '−' + mins(grp[g][k])}</td>`).join('')}</tr>`).join('')}</table>
      ${s.sta.length ? `<h5>Što postaje kažu sada</h5><table class="dbt"><tr><th></th><th>Mjeri</th>${G.map(g => `<th>${chip(o[g])}</th>`).join('')}<th>Za</th></tr>${s.sta.map(x => `<tr><td>${escH(x.p.name)}</td><td><b>${wtxt(x.m)}</b></td>${G.map(g => `<td>${x.g[g] ? wtxt([x.g[g].u, x.g[g].v]) : '–'}</td>`).join('')}<td>${x.for >= 0 ? chip(o[x.for]) : '<span class="muted">ništa</span>'}</td></tr>`).join('')}</table>` : ''}
      ${s.watch.length ? `<h5>Prati do odluke (oko ${fmtTime(s.watchT, false)})</h5><ul class="dbv">${s.watch.map(x => `<li><b>${escH(x.p.name)}</b>: ${[...G.filter(g => x.g[g]).reduce((m, g) => { const t = wtxt([x.g[g].u, x.g[g].v]); return m.set(t, [...(m.get(t) || []), g]); }, new Map())].map(([t, q]) => `${t} → ${q.map(g => chip(o[g])).join(' ')}`).join(' &nbsp; ')}</li>`).join('')}</ul>` : ''}
      <button class="btn block" data-show="${i}">${d.shown === i ? 'Makni s karte' : 'Pokaži na karti'}</button>
      <details><summary>Po modelima</summary><table class="dbt"><tr><th>Ako je točan</th>${o.map(x => `<th>${chip(x)}</th>`).join('')}<th>Povjerenje</th></tr>${M.map((id, j) => `<tr><td><span class="dot" style="background:${c.mcol(id)}"></span>${name(id)}</td>${o.map((_, k) => `<td>${s.loss[k][j] == null ? '–' : s.loss[k][j] < .5 ? '0' : '−' + mins(s.loss[k][j])}</td>`).join('')}<td>${s.now ? Math.round(s.now.w[j] * 100) + ' %' : '–'}</td></tr>`).join('')}</table></details></div>`;
  }
  function render() {
    const e = el(); if (!e) return; const r = d.res, old = r && r.set !== state.set, y = e.scrollTop, isOpen = [...e.querySelectorAll('details')].map(x => x.open);
    e.innerHTML = `<h3>Karta odluka</h3>
      ${r ? '' : '<div class="note">Izračuna rutu po svakom modelu, nađe gdje se razilaze i koliko gubiš ako odabereš krivu stranu. Do odluke prati plutače i postaje i kaže na koju stranu mjerenja naginju. Na karti se ništa ne crta dok to ne zatražiš.</div>'}
      <div class="row dbb"><button class="btn primary" id="dcRun" ${d.busy ? 'disabled' : ''}>${r ? 'Izračunaj ponovno' : 'Izračunaj od starta'}</button><button class="btn" id="dcGps" ${d.busy ? 'disabled' : ''}>Odavde, sada (GPS)</button></div>
      <div class="note" id="dcBusy">${d.busy}</div>
      ${r ? `${old ? '<div class="note"><b>Prognoza je u međuvremenu obnovljena</b> – izračunaj ponovno.</div>' : ''}
        ${r.splits.length ? '' : `<div class="dcw"><b>${r.small ? 'Nema prave odluke' : 'Svi modeli vode istim putem'}</b><small>${r.safe.length ? 'Modeli se slažu koja je strana dobra.' : r.small ? 'Putovi se razilaze, ali kriva strana stoji manje od minute.' : 'Po njima nema odluke o strani; razlikuje se samo vrijeme dolaska.'}</small></div>`}
        ${r.safe.map(x => `<div class="note">${escH(x.a)} → ${escH(x.b)}: putovi se razilaze, ali <span class="dcs" style="--c:${COL[x.side]}">${WAY[x.side]}</span> je dobro po svim modelima; kriva strana stoji do ${mins(x.max)}.</div>`).join('')}
        ${r.splits.map(card).join('')}
        <div class="note">${r.live ? 'Od GPS pozicije' : 'Od starta'} ${fmtTime(r.t0)} · izračunato ${fmtTime(r.at, false)} · ${r.models.length} modela, dolazak ${fmtTime(Math.min(...r.eta), false)}–${fmtTime(Math.max(...r.eta), false)}${r.out.length ? ` · bez rute: ${r.out.map(name).join(', ')}` : ''}.${state.obs ? ` Mjerenja od ${fmtTime(state.obs.created * 1000, false)}${r.splits.some(s => s.lead > 0) ? ', osvježavaju se svakih 10 min do odluke' : ''}.` : ''} Lijevo i desno gleda se prema sljedećoj oznaci. Ne uzima u obzir protivnike, a ako svi modeli griješe jednako, ovdje se to ne vidi.</div>` : ''}`;
    e.querySelectorAll('details').forEach((x, i) => { x.open = !!isOpen[i]; }); e.scrollTop = y;
    e.querySelector('#dcRun').onclick = () => run(false); e.querySelector('#dcGps').onclick = () => run(true);
    e.querySelectorAll('[data-show]').forEach(b => { b.onclick = () => { const i = +b.dataset.show; if (d.shown === i) { hide(); render(); } else show(i); }; });
  }
  return { render: async () => { if (d.res && !d.busy) { await Promise.all([c.loadObs(), loadPast()]); assess(); } render(); }, run, d, assess, layer, hide };
}
