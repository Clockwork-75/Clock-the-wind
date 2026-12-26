// Clock the RSH – the „Utrka” panel: the fleet on the map (official tracker), rankings, comparing boats over any stage and
// time window, and our own prediction of the finish for every boat. Loaded only by the RSH app.
import * as RH from './rsh.js';
import * as RC from './race.js';
import { loadAis, CREDIT } from './ais.js';
import { distNm, angDiff, speedDirFromUV } from './geo.js';
import { sample } from './field.js';
import { Polar } from './polar.js';
const H = 3600000, COL = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300'];   // six boats at most: colours stay distinguishable
const PRE = 30 * 60000;      // the boats are on the water and choosing their end of the line: the tracker is read from half an hour before the start
export function initRace(A) {
  const { L, map, state, settings, kv, saveSettings, toast, fmtTime, fmtDur, modelById, escH, tzName } = A;
  const R = { race: RC.RACES[settings.raceId] || RC.RACES[199], t: null, snap: null, prev: new Map(), trail: new Map(), tracks: new Map(), names: new Map(), irc: null, view: 'rank', cat: 'lh', win: 6, from: null, to: null, ref: null, busy: false, err: '', sims: null, simRun: null };
  A.raceState = R;
  const el = () => document.querySelector('#tab-race'), open = () => el() && el().classList.contains('on') && !document.querySelector('#sheet').classList.contains('hidden');
  const now = () => Date.now(), started = () => now() >= R.race.start,
    pre = () => R.race.id === 199 && !started() && (R.look || now() >= R.race.start - PRE), feed = () => started() || pre(), end = () => Math.min(now(), R.race.start + (R.race.days || 6) * 24 * H), T = () => R.t || end();
  const fleetBy = new Map(); const fleet = () => { if (!fleetBy.size) (state.fleet || []).forEach(b => b.entry && fleetBy.set(b.entry, b)); return fleetBy; };
  const nameOf = e => e === 'rec' ? 'Rekord 2017' : (R.race.id === 199 && fleet().get(e) || {}).name || R.names.get(e) || '#' + e;
  const sel = () => (settings.cmp || (settings.cmp = {}))[R.race.id] || (settings.cmp[R.race.id] = R.race.id === 199 ? [19336, 19360, 18897, 18947].map((e, i) => ({ e, c: i })) : []);
  const cmpSel = () => sel().filter(x => x.c != null && x.c >= 0), isSel = e => sel().some(x => x.e === e);   // six have a colour (track, charts); more can be marked for the map
  const colOf = e => { const s = sel().find(x => x.e === e); return s ? COL[s.c] || '#ffffff' : null; };
  const onlySel = () => settings.fleetOnly === true;
  function setOnly(v) { settings.fleetOnly = v; if (settings.ovFleet === false) settings.ovFleet = true; saveSettings(); draw(); if (open()) render(); }
  const dur = ms => { const m = Math.round(Math.abs(ms) / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return `${d ? d + 'd ' : ''}${h}h ${String(m % 60).padStart(2, '0')}m`; };
  const sgn = (v, n = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(n);
  const mine = () => { (settings.cmpMine || (settings.cmpMine = {}))[R.race.id] = 1; };   // your own choice, also an empty one, stays
  function toggle(e) {
    mine();
    const s = sel(), i = s.findIndex(x => x.e === e);
    if (i >= 0) { const [x] = s.splice(i, 1), n = x.c >= 0 && s.find(y => y.c < 0); if (n) n.c = x.c; } else { const c = COL.findIndex((_, k) => !s.some(x => x.c === k)); if (c < 0 && !s.some(x => x.c < 0)) toast(`Prvih ${COL.length} brodova ima boju, trag i usporedbu, ostali su samo označeni na karti`, 4000); s.push({ e, c }); }
    saveSettings(); refresh();
  }

  // ---------- data ----------
  const snaps = new Map();
  async function statusAt(t) { const k = R.race.id + ':' + RC.snapOf(t); if (!snaps.has(k)) { const s = await RC.loadStatus(R.race, t); snaps.set(k, s); if (snaps.size > 200) snaps.delete(snaps.keys().next().value); } return snaps.get(k); }
  async function track(e) {
    const k = R.race.id + ':' + e, c = R.tracks.get(k); if (c && (c.done || now() - c.got < 9 * 60000)) return c.tr;
    try { const tr = await RC.loadTrack(R.race, e, R.race.id === 199 ? null : end()); R.tracks.set(k, { tr, got: now(), done: R.race.id !== 199 }); return tr; } catch (x) { return c ? c.tr : []; }
  }
  // the ghost: LDV Comanche's record of 2017, every 10 minutes from the same start
  let rec = null; fetch('data/record.json').then(r => r.json()).then(j => { rec = j; draw(); if (open()) render(); }).catch(() => {});
  const recTrack = () => rec ? rec.p.map((p, i) => ({ t: R.race.start + i * 600000, lat: p[0], lon: p[1], dtg: p[2], sog: i ? distNm(rec.p[i - 1][0], rec.p[i - 1][1], p[0], p[1]) * 6 : null })) : [];
  const tr = e => e === 'rec' ? recTrack() : (R.tracks.get(R.race.id + ':' + e) || {}).tr || [];
  const live = () => R.t == null && R.race.id === 199;
  let seq = 0;
  async function load() {
    const my = ++seq; R.err = '';
    if (!feed()) { R.snap = null; draw(); if (open()) render(); return; }
    if (pre()) {
      try {
        // the official tracker first; a boat it does not show yet by AIS
        const look = now() < R.race.start - PRE, [s0, a] = await Promise.all([RC.loadStatus(R.race, null).catch(x => x), loadAis([...fleet().values()], now(), look).catch(x => x)]); if (my !== seq) return;
        if (s0 instanceof Error && a instanceof Error) throw s0;
        const s = { boats: new Map(a instanceof Error ? [] : a), live: true }; if (!(s0 instanceof Error)) for (const b of s0.boats.values()) if (b.lat != null) s.boats.set(b.e, b);
        const B = [...s.boats.values()];
        if (B.length) { s.t = now(); s.pre = true; R.snap = s; for (const b of B) { const q = R.trail.get(b.e) || []; if (!q.length || q[q.length - 1][0] !== b.lat || q[q.length - 1][1] !== b.lon) q.push([b.lat, b.lon]); R.trail.set(b.e, q); } } else { R.err = 'none'; if (R.snap && now() - R.snap.t > 20 * 60000) R.snap = null; }
      } catch (e) { if (my !== seq) return; R.err = 'Tracker trenutačno nije dostupan (' + e.message + ')'; }
      draw(); if (open()) render(); return;
    }
    R.busy = true; if (open()) render();
    const t = R.t, a = live() ? null : T();
    try {
      const first = a == null ? RC.loadStatus(R.race, null) : statusAt(a);
      // the window of the averages ends at the last positions (they are 2–12 minutes old), not at this minute: otherwise "Ø 1 h" was up to a fifth too low
      const [s, p, irc, lh] = await Promise.all([first, first.then(x => statusAt(Math.max(R.race.start, x.t - R.win * H))).catch(() => null),
        RC.loadResults(R.race, R.race.irc, a).catch(() => null), R.names.size && R.race.id === R.namesOf ? null : RC.loadResults(R.race, R.race.lh, a).catch(() => null)]);
      if (my !== seq || t !== R.t) return;
      // after the race the tracker goes quiet: the last picture that had positions
      if (a == null && ![...s.boats.values()].some(b => b.lat != null) && now() - R.race.start > 30 * H) for (const k of [12, 24, 48, 72, 96]) { const q = await statusAt(now() - k * H).catch(() => null); if (my !== seq) return; if (q && [...q.boats.values()].some(b => b.lat != null)) { s.boats = q.boats; s.t = q.t; break; } }
      if (a == null && T() < R.race.start + H && ![...s.boats.values()].some(b => b.lat != null) && R.race.id === 199) {      // the first minutes: AIS until the first official positions
        const q = await loadAis([...fleet().values()], now()).catch(() => null); if (my !== seq) return;
        if (q && q.size) { R.snap = { t: now(), pre: true, live: true, boats: q }; R.err = ''; R.busy = false; draw(); if (open()) render(); return; }
      }
      if (![...s.boats.values()].some(b => b.lat != null)) { R.err = a == null ? 'Organizator trenutačno ne objavljuje pozicije.' : 'Za taj trenutak nema pozicija.'; if (a != null || !R.snap) R.snap = s; } else R.snap = s;   // just after the start the last positions before it stay until the first official ones
      if (a == null && R.race.id === 199 && [...s.boats.values()].some(b => b.lat != null)) { R.now = s; if (A.onBoats) A.onBoats(); }
      R.prevSnap = p; if (irc) R.irc = new Map(irc.map(x => [x.e, x]));
      for (const x of [...(irc || []), ...(lh || [])]) if (x.name) R.names.set(x.e, x.name); if (lh) R.namesOf = R.race.id;
      if (!sel().length && !(settings.cmpMine || {})[R.race.id]) { [...s.boats.values()].filter(b => b.lh).sort((x, y) => x.lh - y.lh).slice(0, 4).forEach((b, i) => sel().push({ e: b.e, c: i })); saveSettings(); }
      await Promise.all(cmpSel().map(x => track(x.e)));
    } catch (e) { if (my === seq) R.err = 'Tracker trenutačno nije dostupan (' + e.message + ')'; }
    if (my !== seq) return;
    R.busy = false; draw(); if (open()) render();
  }
  async function refresh() { await Promise.all(cmpSel().map(x => started() ? track(x.e) : 0)); draw(); if (open()) render(); }

  // ---------- map ----------
  map.createPane('fleet'); map.getPane('fleet').style.zIndex = 465;
  const layer = L.layerGroup(); let credited = false;
  const credit = on => { if (on === credited || !map.attributionControl) return; credited = on; map.attributionControl[on ? 'addAttribution' : 'removeAttribution'](CREDIT); };
  const lineOf = e => (fleet().get(e) || {}).line || '–', toLine = b => { const g = RH.REGATTAS[0].stages[lineOf(b.e) - 1]; return g ? distNm(b.lat, b.lon, g.marks[0].lat, g.marks[0].lon) : null; };
  const ago = b => { const m = b.ais ? Math.round((now() - b.ais) / 60000) : 0; return m < 3 ? '' : m < 90 ? `prije ${m} min` : `prije ${Math.round(m / 60)} h`; };
  const dist = d => d == null ? '–' : d < 0.54 ? Math.round(d * 185.2) * 10 + ' m' : d.toFixed(1) + ' NM';
  const boatIcon = (b, c) => L.divIcon({ className: 'rshboat', iconSize: [0, 0], html: `<svg class="${c ? 'pick' : ''}" viewBox="-10 -10 20 20" style="transform:translate(-50%,-50%) rotate(${b.cog || 0}deg)"><path d="M0-8 5 6 0 3-5 6z" fill="${b.ret ? '#6f7d8f' : c || '#e8eef6'}" stroke="#07111f" stroke-width="1.4"/></svg>` });
  function draw() {
    layer.clearLayers(); credit(false); const on = settings.ovFleet !== false && settings.mode === 'race'; if (!on) { layer.remove(); return; } layer.addTo(map);
    const B = document.querySelector('#ovFleet'); if (B) B.classList.toggle('on', on);
    if (!R.snap) return;
    credit(!!R.snap.pre && [...R.snap.boats.values()].some(b => b.ais));
    if (R.snap.pre) RH.REGATTAS[0].stages.forEach((g, i) => L.marker([g.marks[0].lat, g.marks[0].lon], { pane: 'fleet', interactive: false, icon: L.divIcon({ className: 'rshboat', iconSize: [0, 0], html: `<b class="rshline">${i + 1}</b>` }) }).addTo(layer));
    if (R.snap.pre || live() && T() < R.race.start + H) for (const { e, c } of cmpSel()) { const q = R.trail.get(e); if (q && q.length > 1) L.polyline(q, { pane: 'fleet', color: COL[c], weight: 2, dashArray: '3 4', interactive: false }).addTo(layer); }
    for (const { e, c } of cmpSel()) { const p = tr(e).filter(x => x.t <= T()); if (p.length > 1) { L.polyline(p.map(x => [x.lat, x.lon]), { pane: 'fleet', color: '#07111f', weight: 5, opacity: .6, interactive: false }).addTo(layer); L.polyline(p.map(x => [x.lat, x.lon]), { pane: 'fleet', color: COL[c], weight: 2.5, interactive: false }).addTo(layer); } }
    const g = RC.at(recTrack(), T()); if (g && g.dtg > 0) L.marker([g.lat, g.lon], { pane: 'fleet', zIndexOffset: 400, icon: L.divIcon({ className: 'rshboat', iconSize: [0, 0], html: '<svg class="pick" viewBox="-10 -10 20 20" style="transform:translate(-50%,-50%)"><circle r="6" fill="rgba(255,212,0,.25)" stroke="#ffd400" stroke-width="2" stroke-dasharray="3 2"/></svg>' }) }).bindTooltip('Rekord 2017', { permanent: true, direction: 'left', offset: [-9, 0], className: 'rshname' }).addTo(layer);
    for (const b of R.snap.boats.values()) {
      const c = colOf(b.e); if (b.lat == null || onlySel() && !c) continue;
      const m = L.marker([b.lat, b.lon], { pane: 'fleet', icon: boatIcon(b, c), zIndexOffset: c ? 500 : 0 }).addTo(layer);
      m.bindTooltip(c ? escH(nameOf(b.e)) : `${escH(nameOf(b.e))} · ${b.sog == null ? '–' : b.sog.toFixed(1)} kn · ${R.snap.pre ? 'linija ' + lineOf(b.e) : (b.lh || '–') + '. mjesto'}`, { permanent: !!c, direction: 'right', offset: [8, 0], className: c ? 'rshname' : 'rtip' });
      m.on('click', e => { L.DomEvent.stopPropagation(e); card(b.e); });
    }
  }
  function perf(b) {      // speed now against the boat's polar in the forecast wind on the map
    const f = R.race.id === 199 && state.wind, B = fleet().get(b.e), bt = B && A.boats().find(x => x.id === B.id); if (!f || !bt || b.sog == null || b.cog == null || !live()) return null;
    const t = now(); if (t < f.times[0] || t > (f.validUntil || f.times[f.times.length - 1])) return null; const o = []; sample(f, ['u', 'v'], b.lat, b.lon, t, o); if (o[0] !== o[0]) return null;
    const [tws, twd] = speedDirFromUV(o[0], o[1]); B._p = B._p || new Polar(bt.src, bt.name); const twa = Math.abs(angDiff(b.cog, twd)), v = B._p.speed(twa, tws); return { tws, twd, twa, v, pct: v > 1 ? b.sog / v * 100 : null };
  }
  function card(e) {
    const b = R.snap && R.snap.boats.get(e); if (!b || b.lat == null) return; const p = perf(b), i = R.irc && R.irc.get(e), B = R.race.id === 199 && fleet().get(e);
    const own = R.race.id === 199 && B && state.boat.id === B.id ? A.okRoutes() : [], t = T();
    const cmp = own.map(r => { const q = t >= r.startTime && t <= r.eta ? A.routeAt(r, t) : null; return q ? `<div><span class="dot" style="background:${A.mcol(r.model)}"></span>${modelById(r.model).name}: ${(d => `${Math.abs(d).toFixed(1)} NM ${d >= 0 ? 'ispred' : 'iza'} rute`)(RH.toGo(q.lat, q.lon) - b.dtg)}, ${distNm(b.lat, b.lon, q.lat, q.lon).toFixed(1)} NM od nje</div>` : ''; }).join('');
    const h = `<div class="rshcard"><b>${escH(nameOf(e))}</b>${B ? `<small>${escH(B.type || '')}</small>` : ''}<div>${R.snap.pre ? `Startna linija <b>${lineOf(e)}</b> · ${dist(toLine(b))} do nje${b.ais ? ' · AIS ' + (ago(b) || 'sada') : ''}` : b.st === 'Racing' ? '' : escH(b.st) + ' · '}${b.lh ? `<b>${b.lh}.</b> ukupno` : ''}${i && i.place ? ` · <b>${i.place}.</b> po IRC-u` : ''}</div>
      <div>SOG <b>${b.sog == null ? '–' : b.sog.toFixed(1)}</b> kn · COG <b>${b.cog == null ? '–' : Math.round(b.cog)}°</b>${R.snap.pre ? '' : ` · do cilja <b>${b.dtg.toFixed(0)}</b> NM`}</div>${R.snap.pre ? '' : `<div>Pozicija od ${hm2(R.snap.t)} ${tzName()}${live() ? ` (prije ${agoMin(R.snap.t)} min)` : ''}</div>`}
      ${p ? `<div>Vjetar po ${modelById(state.modelId).name}: ${Math.round(p.twd)}° ${p.tws.toFixed(0)} kn, TWA ${Math.round(p.twa)}°${p.pct ? ` · <b>${Math.round(p.pct)} %</b> polare` : ''}</div>` : ''}${cmp}
      <button class="btn" data-c>${isSel(e) ? 'Makni iz odabranih' : 'Odaberi brod'}</button>${B && live() && !R.snap.pre && !b.fin && !b.ret ? '<button class="btn primary" data-r>Ruta odavde</button>' : ''}</div>`;
    const sh = document.querySelector('#sheet'), o = sh && !sh.classList.contains('hidden') ? sh.getBoundingClientRect() : null, wide = innerWidth > 700;   // the card never opens under the panel
    const pop = L.popup({ className: 'rshpop', offset: [0, -4], autoPanPaddingTopLeft: [12, wide ? 70 : 125], autoPanPaddingBottomRight: o ? wide ? [innerWidth - o.left + 12, 90] : [12, innerHeight - o.top + 10] : [wide ? 90 : 12, 100] }).setLatLng([b.lat, b.lon]).setContent(h).openOn(map), n = pop.getElement();
    n.querySelector('[data-c]').onclick = () => { map.closePopup(pop); toggle(e); }; const r = n.querySelector('[data-r]'); if (r) r.onclick = () => { map.closePopup(pop); routeFrom(e); };
  }
  // the boat chosen in Routing, as the official tracker sees it now (also while the race is being replayed in this tab)
  const boatNow = b => ({ on: now() >= RH.START && now() < RH.START + 9 * 24 * H, t: R.now ? R.now.t : null, s: R.now && b && b.entry && R.now.boats.get(b.entry) || null });
  async function routeNow(b, ids) {
    try { const s = await RC.loadStatus(RC.RACES[199], null); if ([...s.boats.values()].some(x => x.lat != null)) R.now = s; } catch (x) { if (!R.now) return toast('Tracker trenutačno nije dostupan – pokušaj ponovno za minutu', 4000); toast('Tracker ne odgovara – računam od zadnje poznate pozicije', 4000); }
    const s = boatNow(b).s; if (!s || s.lat == null) return toast('Tracker nema poziciju ovog broda', 4000); if (s.fin || s.ret) return toast(s.fin ? 'Brod je već na cilju' : 'Brod je odustao', 4000);
    return routeFrom(b.entry, R.now, ids);
  }
  function routeFrom(e, snap = R.snap, only = null) {
    const b = snap.boats.get(e), B = fleet().get(e), late = now() - snap.t > 45 * 60000, t = late ? snap.t : Math.max(snap.t, now() - 20 * 60000), ids = state.set ? state.set.models.filter(id => { const f = state.set.fields[id]; return f && (!only || only.includes(id)) && f.times[0] <= t && f.validUntil > t; }) : [];
    if (!ids.length) return toast('Prognoza ne pokriva sadašnje vrijeme – preuzmi novu', 4000);
    if (state.boat.id !== B.id) A.selectBoat(B.id); return A.runRouting(ids, { marks: [{ name: B.name, lat: b.lat, lon: b.lon }, ...RH.marksAhead(b.lat, b.lon)], startTime: Math.floor(t / 60000) * 60000, from: 1 });
  }

  // ---------- our prediction: every boat routed with one model ----------
  async function simulate(all) {
    if (R.simRun) { R.simRun.stop = true; return; }
    const set = state.set, mid = state.modelId, f = set && set.fields[mid]; if (!f) return toast('Prvo preuzmi prognozu', 3000);
    const run = R.simRun = { n: 0, of: 0, stop: false }, pre = !started() || !R.snap || R.snap.pre, t0 = pre ? RH.START : Math.max(f.times[0], R.snap.t);
    const pick = new Set(sel().map(x => x.e)), list = [];
    for (const b of A.boats()) {
      if (!b.builtin || !(all || pick.has(b.entry))) continue; const s = !pre && R.snap.boats.get(b.entry);
      if (!pre && (!s || s.lat == null || s.fin || s.ret)) continue;
      list.push({ b, marks: pre ? RH.REGATTAS[0].stages[b.line - 1].marks : [{ name: b.name, lat: s.lat, lon: s.lon }, ...RH.marksAhead(s.lat, s.lon)] });
    }
    run.of = list.length; const out = {}; let k = 0; render();
    await Promise.all(A.getWorkers().map(async w => {
      while (k < list.length && !run.stop) {
        const { b, marks } = list[k++], id = Math.random();
        const r = await new Promise(res => { const on = e => { if (e.data.id !== id || e.data.progress != null) return; w.removeEventListener('message', on); res(e.data.result); }; w.addEventListener('message', on);
          w.postMessage({ cmd: 'route', id, wind: f, marine: set.fields.marine, polar: new Polar(b.src, b.name).serialize(), marks, startTime: t0, opts: { ...A.routeOpts(b), prune: 'sea', dtMin: 30, headingStep: 5, sails: false } }); });
        run.n++; if (r.ok) out[b.entry || b.id] = { eta: r.eta, up: r.stats.pctUp, max: r.stats.maxTws, tr: r.track.filter((p, i, a) => i % 2 === 0 || p.mark || i === a.length - 1).map(p => [Math.round(p.t / 1000), +p.lat.toFixed(4), +p.lon.toFixed(4)]) };
        const pb = document.querySelector('#simBar'); if (pb) { pb.style.width = run.n / run.of * 100 + '%'; document.querySelector('#simTxt').textContent = `${run.n} / ${run.of}`; }
      }
    }));
    const stop = run.stop; R.simRun = null;
    if (Object.keys(out).length) { const s = { model: mid, made: now(), pre, t0, all: all && !stop, boats: out }; R.sims = R.sims || {}; if (pre) R.sims.pre = s; R.sims.last = s; await kv.set('rsh:sims', R.sims).catch(() => {}); }
    render();
  }
  // the prediction from the cloud (all boats × all models) – or your own, when it is newer or for a model that is not in it (MOJA)
  async function loadSims() { try { const j = await (await fetch(RH.SIMS + '?t=' + Math.floor(now() / 300000), { cache: 'no-cache' })).json(); if (j && j.models) { R.cloud = j; if (open() && R.view !== 'rank') render(); } } catch { /* offline: your own calculation stays */ } }
  const simOf = mid => { const c = R.cloud && R.cloud.models[mid], l = R.sims && R.sims.last && R.sims.last.model === mid ? R.sims.last : null; return c && (!l || R.cloud.made > l.made || !l.all) ? { model: mid, made: R.cloud.made, pre: R.cloud.pre, t0: R.cloud.t0, all: true, cloud: true, boats: c.boats } : l; };
  const preSim = () => { const m = R.cloud && (R.cloud.pre ? R.cloud.models : R.cloud.start), k = m && (m[state.modelId] ? state.modelId : Object.keys(m)[0]); return k ? { model: k, boats: m[k].boats } : R.sims && R.sims.pre; };
  function simHtml() {
    if (R.race.id !== 199) return '<div class="note">Predviđanje postoji samo za utrku 2026.</div>';
    const mid = state.modelId, s = simOf(mid) || simOf('dir_ecmwf'), run = R.simRun, m = modelById(mid);
    const own = run ? `<div class="progress"><div id="simBar" style="width:${run.n / Math.max(1, run.of) * 100}%"></div></div><div class="note">Računam brodove: <span id="simTxt">${run.n} / ${run.of}</span></div><button class="btn block" data-sim="stop">Zaustavi</button>` : `<div class="row"><button class="btn" style="flex:1" data-sim="sel">Izračunaj odabrane (${sel().length})</button><button class="btn" style="flex:1" data-sim="all">Izračunaj cijelu flotu</button></div>`;
    let h = `<div class="note">Svaki brod ima vlastitu rutu po svojoj polari i modelu koji je na karti (<b>${m ? m.name : '–'}</b>), ${started() ? 'od stvarne pozicije' : 'od svoje startne linije'} do cilja. Za drugi model dodirni ga na vrhu.</div>`;
    const calc = `<details class="help"${run ? ' open' : ''}><summary>Vlastiti izračun na ovom uređaju</summary><div class="note">Za MOJU ili kad želiš najsvježije pozicije. Cijela flota traje nekoliko minuta, odabrani nekoliko sekundi.</div>${own}</details>`;
    if (!s) return h + '<div class="note">Izračun iz oblaka još nije stigao.</div>' + calc.replace('<details class="help"', '<details open class="help"');
    const byId = new Map((state.fleet || []).map(q => [String(q.entry || q.id), q])), fin = [];   // boats already home keep their real time
    if (!s.pre && R.snap) for (const b of R.snap.boats.values()) if (b.fin) { const i = R.irc && R.irc.get(b.e), q = byId.get(String(b.e)); if (q && i && i.fin) fin.push({ e: b.e, b: q, eta: i.fin, done: true }); }
    const rows = [...fin, ...Object.entries(s.boats).filter(([e]) => !fin.some(f => String(f.e) === e)).map(([e, x]) => { const b = byId.get(e); return b && { e: +e, b, eta: x.eta }; }).filter(Boolean)];
    rows.forEach(r => { r.h = r.eta - RH.START; r.cor = r.b.irc ? r.h * r.b.irc : null; const all = R.cloud && !r.done ? Object.values(R.cloud.models).map(q => q.boats[r.e] && q.boats[r.e].eta).filter(Boolean) : []; if (all.length > 2) r.span = [Math.min(...all), Math.max(...all)]; });
    const byC = rows.filter(r => r.cor).sort((a, b) => a.cor - b.cor); byC.forEach((r, i) => { r.ip = i + 1; }); rows.sort((a, b) => a.eta - b.eta).forEach((r, i) => { r.lp = i + 1; });
    const irc = R.cat === 'irc', list = irc ? byC : rows, rec = RH.START + RH.RECORD_H * H, nm = id => modelById(id) ? modelById(id).name : id;
    // who wins by each model: how sure the picture is
    let by = ''; if (R.cloud) { const most = Math.max(...Object.values(R.cloud.models).map(q => Object.keys(q.boats).length)); const W = Object.entries(R.cloud.models).map(([id, q]) => { const short = Object.keys(q.boats).length < most * 0.9; const A_ = Object.entries(q.boats).map(([e, x]) => ({ b: byId.get(e), t: x.eta - RH.START })).filter(x => x.b); const l = A_.slice().sort((a, b) => a.t - b.t)[0], c = A_.filter(x => x.b.irc).sort((a, b) => a.t * a.b.irc - b.t * b.b.irc)[0]; return l && `<tr><td style="text-align:left">${nm(id)}</td><td style="text-align:left;white-space:normal">${escH(l.b.name)}<br><small>${dur(l.t)}</small></td><td style="text-align:left;white-space:normal">${short ? '<small>prognoza završava prije dolaska cijele flote</small>' : c ? escH(c.b.name) : '–'}</td></tr>`; }).filter(Boolean);
      by = `<h3>Pobjednici po modelima</h3><table class="cmp"><tr><th style="text-align:left">Model</th><th style="text-align:left">Prvi na cilju</th><th style="text-align:left">IRC</th></tr>${W.join('')}</table>`; }
    return h + `<h3>Predviđeni poredak · ${nm(s.model)}</h3><div class="note">Izračunato ${fmtTime(s.made)}${s.pre ? ' prije starta' : ` od pozicija u ${fmtTime(s.t0, false)}`}${s.all ? '' : ' (dio flote)'}${s.cloud && Object.keys(s.boats).length < 0.9 * Math.max(...Object.values(R.cloud.models).map(q => Object.keys(q.boats).length)) ? '; ovaj model završava prije dolaska cijele flote, pa su tu samo brodovi koji stignu na vrijeme (IRC poredak zato nije potpun)' : ''}. ${rows[0] ? (rows[0].eta < rec ? '<b>Prvi brod bi srušio rekord</b> (1d 9h 15m).' : `Prvi brod ${dur(rows[0].eta - rec)} iza rekorda (1d 9h 15m).`) : ''}</div>${catSeg()}
      <table class="cmp"><tr><th>#</th><th style="text-align:left">Brod</th><th>Cilj<br><small>${tzName()}</small></th><th>${irc ? 'Korigirano' : 'Trajanje'}</th><th>${irc ? 'Ukupno' : 'IRC'}</th></tr>${list.map((r, i) => `<tr data-e="${r.e}" class="${isSel(r.e) ? 'sel' : ''}"><td>${i + 1}</td><td style="text-align:left;white-space:normal">${dot(r.e)}${escH(r.b.name)}${r.done ? ' 🏁' : r.b.pk !== 'o' ? ' <small title="Polar nije s certifikata ovog broda">≈</small>' : ''}${r.span ? `<br><small>modeli: ${dur(r.span[0] - RH.START)} – ${dur(r.span[1] - RH.START)}</small>` : ''}</td><td>${fmtTime(r.eta)}</td><td>${dur(irc ? r.cor : r.h)}</td><td>${(x => x ? x + '.' : '–')(irc ? r.lp : r.ip)}</td></tr>`).join('')}</table>
      ${by}<div class="note">≈ = brod nema objavljen vlastiti certifikat, pa ima polar sestrinskog ili sličnog broda (Loyal, InfoTrack i Wild Thing 100 imaju polar izmjeren iz tragova 16 utrka od 2017. do 2026.; Palm Beach XI je nakon preinaka dijelom procjena). Taktika, kvarovi i odustajanja nisu uračunati, pa je ovo usporedba brzina u istom vjetru, a ne jamstvo poretka.</div>${calc}`;
  }
  const dot = e => { const c = colOf(e); return c ? `<span class="dot" style="background:${c}"></span>` : ''; };
  const catSeg = () => `<div class="seg small"><button data-cat="lh" class="${R.cat === 'lh' ? 'on' : ''}">Ukupno (Line Honours)</button><button data-cat="irc" class="${R.cat === 'irc' ? 'on' : ''}">IRC (Tattersall Cup)</button></div>`;

  // ---------- before the start: who is where, line by line ----------
  function preHtml() {
    const d = R.race.start - now(), B = R.snap && R.snap.pre ? [...R.snap.boats.values()].filter(b => b.lat != null) : [], hm = t => fmtTime(t).slice(-5);
    const head = `<div class="ideal"><div><b>${d > 0 ? 'Start za ' + dur(d) : 'Start je bio prije ' + dur(d)}</b><br><small>${fmtTime(R.race.start)} ${tzName()}${tzName() === 'CET' ? ' · 13:00 u Sydneyu' : ''}. ${d > PRE ? `Od ${hm(R.race.start - PRE)}, pola sata prije starta, aplikacija svake minute čita službeni tracker. Dok organizator ne objavi pozicije, brodovi se prikazuju po AIS-u.` : d > 0 ? 'Osvježava se svake minute.' : 'Čekam prve službene pozicije utrke.'}</small></div></div>`;
    const peek = d > PRE ? `<button class="btn" data-look style="margin:0 6px 8px 0">${R.look ? 'Zatvori pogled po AIS-u' : 'Pogledaj gdje su brodovi zadnji put viđeni (AIS)'}</button>` : '';
    if (!B.length) return head + peek + (d <= PRE || R.look ? `<div class="note warn">${!R.err || R.err === 'none' ? 'Još nema pozicija ni na službenom trackeru ni po AIS-u. Aplikacija provjerava svake minute.' : R.err}</div>` : '') + '<div class="note">Do starta: kartica <b>Predviđanje</b> računa poredak cijele flote, a gore možeš izabrati utrku 2025. i isprobati sve usporedbe na stvarnim podacima.</div>';
    const nA = B.filter(b => b.ais).length, has = new Set(B.map(b => b.e)), no = [...fleet().values()].filter(b => !has.has(b.entry)).map(b => b.name).sort((a, b) => a.localeCompare(b, 'hr'));
    return `${head}${peek}<button class="btn primary" data-lines>Prikaži startne linije na karti</button>${[1, 2, 3, 4].map(n => { const l = B.filter(b => lineOf(b.e) === n).sort((a, b) => toLine(a) - toLine(b)); return l.length ? `<h3>Linija ${n} · brodova: ${l.length}</h3><table class="cmp"><tr><th style="text-align:left">Brod</th><th>Do linije</th><th>SOG</th></tr>${l.map(b => `<tr data-e="${b.e}" class="${colOf(b.e) ? 'sel' : ''}"><td style="text-align:left;white-space:normal">${dot(b.e)}${escH(nameOf(b.e))}${ago(b) ? `<br><small>${ago(b)}</small>` : ''}</td><td>${dist(toLine(b))}</td><td>${b.sog == null ? '–' : b.sog.toFixed(1)}</td></tr>`).join('')}</table>` : ''; }).join('')}
      <div class="note">Udaljenost je do sredine linije na kojoj je brod prijavljen. Zadnje čitanje ${hm(R.snap.t)} ${tzName()}. Izvor: ${[B.length - nA ? `službeni tracker CYCA (${B.length - nA})` : '', nA ? `${CREDIT} (${nA})` : ''].filter(Boolean).join(', ')}. AIS vidi samo brodove kojima je uređaj uključen.</div>${no.length ? `<div class="note">Još bez pozicije (${no.length}): ${no.map(escH).join(', ')}.</div>` : ''}`;
  }
  function showLines(boats) { const P = RH.REGATTAS[0].stages.map(g => [g.marks[0].lat, g.marks[0].lon]).concat(boats === true ? [...R.snap.boats.values()].map(b => [b.lat, b.lon]) : []), s = document.querySelector('#sheet'); if (innerWidth <= 700 && s) s.classList.add('hidden'); map.fitBounds(L.latLngBounds(P).pad(boats === true ? 0.05 : 0.9), { paddingBottomRight: [innerWidth > 700 && s && !s.classList.contains('hidden') ? innerWidth - s.getBoundingClientRect().left : 0, 0] }); }

  // ---------- rankings ----------
  function rankHtml() {
    if (!started() || R.snap && R.snap.pre) return preHtml();
    if (!R.snap) return `<div class="note">${R.err || 'Učitavam pozicije…'}</div>`;
    const B = [...R.snap.boats.values()], act = B.filter(b => b.lat != null || b.fin), lead = Math.min(...act.filter(b => !b.ret && b.dtg != null).map(b => b.dtg)), old = e => R.prevSnap && R.prevSnap.boats.get(e);
    const L0 = act.filter(b => b.lh && !b.ret).sort((a, b) => a.lh - b.lh)[0], w = Math.max(0, R.snap.t - (R.prevSnap ? R.prevSnap.t : R.race.start)) / H, wt = w < 0.95 ? Math.round(w * 60) + ' min' : w.toFixed(0) + ' h';
    const adv = b => { const o = old(b.e); return o && o.dtg != null && b.dtg != null && w > 0 ? o.dtg - b.dtg : null; }, la = L0 ? adv(L0) : null;
    const I = R.irc || new Map(), irc = R.cat === 'irc', list = act.filter(b => !irc || (I.get(b.e) || {}).tcf || b.irc).sort((a, b) => a.ret - b.ret || ((irc ? (I.get(a.e) || {}).place || a.irc : a.lh) || 999) - ((irc ? (I.get(b.e) || {}).place || b.irc : b.lh) || 999));
    const best = irc && Math.min(...list.filter(b => !b.ret).map(b => (I.get(b.e) || {}).cor || Infinity));
    let top = '';
    if (L0 && !L0.fin && L0.dtg > 0) { const left = R.race.start + RH.RECORD_H * H - R.snap.t; top = `<div class="ideal"><div><b>Vodi ${escH(nameOf(L0.e))}</b> · ${L0.dtg.toFixed(0)} NM do cilja<br><small>${left > 0 ? `Za rekord (1d 9h 15m) treba prosjek ${(L0.dtg / (left / H)).toFixed(1)} kn do ${fmtTime(R.race.start + RH.RECORD_H * H)} ${tzName()}${la != null ? `; zadnjih ${wt} ide ${(la / w).toFixed(1)} kn prema cilju` : ''}. ${(g => g ? `Duh rekorda je ${Math.abs(L0.dtg - g.dtg).toFixed(0)} NM ${g.dtg < L0.dtg ? 'ispred' : 'iza'} njega.` : '')(RC.at(recTrack(), R.snap.t))}` : 'Rekord 1d 9h 15m je prošao.'}</small></div></div>`; }
    return `${R.err ? `<div class="note warn">${R.err}</div>` : ''}${top}${catSeg()}${winSeg()}${R.snap.est ? `<div class="note">${irc ? 'Organizator još ne objavljuje poredak po IRC-u. Pojavit će se ovdje čim ga objavi.' : 'Organizator još ne objavljuje službena mjesta. Do tada je poredak po udaljenosti do cilja.'}</div>` : ''}
      <table class="cmp"><tr><th>#</th><th style="text-align:left">Brod</th>${irc ? `<th>Korig. (procjena)</th><th>Mora stići do<br><small>${tzName()}</small></th>` : '<th>Do cilja</th><th>Zaostatak</th><th>SOG</th>'}<th>Ø ${wt}</th><th>+/−</th></tr>
      ${list.map(b => { const a = adv(b), i = I.get(b.e) || {}; return `<tr data-e="${b.e}" class="${colOf(b.e) ? 'sel' : ''}"><td>${b.ret ? '✕' : irc ? i.place || b.irc || '–' : b.lh || '–'}</td><td style="text-align:left;white-space:normal">${dot(b.e)}${escH(nameOf(b.e))}${b.fin ? ' 🏁' : ''}${b.ret ? '<br><small>odustao</small>' : ''}</td>
        ${irc ? `<td>${i.cor && !b.ret ? dur(i.cor) : '–'}</td><td>${best < Infinity && i.tcf && !b.fin && !b.ret ? fmtTime(R.race.start + best / i.tcf) : b.fin ? 'na cilju' : '–'}</td>` : `<td>${b.dtg == null ? '–' : b.dtg.toFixed(0)}</td><td>${b.dtg == null || b.dtg === lead ? '–' : (b.dtg - lead).toFixed(1)}</td><td>${b.sog == null || b.fin ? '–' : b.sog.toFixed(1)}</td>`}
        <td>${a == null || b.fin ? '–' : (a / w).toFixed(1)}</td><td>${a == null || la == null || b === L0 || b.fin ? '–' : sgn(a - la)}</td></tr>`; }).join('')}</table>
      <div class="note">Dodirni brod da ga odabereš; prvih ${COL.length} odabranih dobiva boju, trag i usporedbu. <b>Ø ${wt}</b> = prosječna brzina prema cilju u odabranom razdoblju, <b>+/−</b> = koliko je NM brod dobio ili izgubio prema vodećem. ${irc ? '<b>Mora stići do</b> = kad brod mora biti na cilju da pretekne sadašnjeg vodećeg po IRC-u.' : ''} Izvor: službeni tracker CYCA.</div>`;
  }
  const winSeg = () => `<div class="seg small">${[1, 3, 6, 12, 24].map(h => `<button data-win="${h}" class="${R.win === h ? 'on' : ''}">${h} h</button>`).join('')}</div>`;

  // ---------- comparison ----------
  function cmpHtml() {
    const S = cmpSel(); if (!started()) return '<div class="note">Usporedba se puni od starta. Isprobaj je na utrci 2025. (izbor gore).</div>';
    if (!S.length) return '<div class="note">Odaberi brodove u kartici Poredak (dodirni red) ili na karti.</div>';
    if (R.ref !== 'rec' && !S.some(x => x.e === R.ref)) R.ref = S[0].e;
    const t1 = T(), f0 = Math.max(R.race.start, R.from == null ? t1 - R.win * H : R.race.start + R.from * H), f1 = Math.max(f0 + H / 6, Math.min(t1, R.to == null ? t1 : R.race.start + R.to * H)), hrs = Math.floor((t1 - R.race.start) / H);
    const o = (v, x) => `<option value="${v}" ${String(v) === String(x) ? 'selected' : ''}>`, st = S.map(x => ({ ...x, p: RC.between(tr(x.e), f0, f1), a: RC.at(tr(x.e), f1) })), rf = R.ref === 'rec' ? { p: RC.between(recTrack(), f0, f1) } : st.find(x => x.e === R.ref);
    const best = k => Math.max(...st.map(x => x.p ? x.p[k] : -1));
    const c = (x, k, n = 1) => `<td class="${x.p && x.p[k] === best(k) ? 'best' : ''}">${x.p ? x.p[k].toFixed(n) : '–'}</td>`;
    const sec = S.map(x => ({ ...x, s: RC.sections(tr(x.e).filter(p => p.t <= t1), R.race, (R.irc && R.irc.get(x.e) || {}).fin) })), n = sec[0].s.length;
    const sims = R.race.id === 199 && t1 >= R.race.start + 3 * H && preSim();   // the stored routes have a point every 2 h and the harbour is measured differently: earlier the comparison means nothing
    const simRow = sims ? S.map(x => { const s = sims.boats[x.e], a = RC.at(tr(x.e), t1); if (!s || !a) return ''; const st_ = s.tr.map(p => ({ t: p[0] * 1000, lat: p[1], lon: p[2], dtg: RH.toGo(p[1], p[2]) })), t = RC.timeAt(st_, a.dtg), q = RC.at(st_, t1); return t == null || !q ? '' : `<tr><td>${dot(x.e)}${escH(nameOf(x.e))}</td><td>${sgn(q.dtg - a.dtg)} NM</td><td>${dur(t - a.t)} ${t >= a.t ? 'ispred' : 'iza'}</td><td>${distNm(a.lat, a.lon, q.lat, q.lon).toFixed(0)} NM</td></tr>`; }).join('') : '';
    return `<div class="row"><label>Referentni brod</label><select data-ref>${S.map(x => `${o(x.e, R.ref)}${escH(nameOf(x.e))}</option>`).join('')}${o('rec', R.ref)}Rekord 2017 (Comanche)</option></select></div>
      <h3>Razmak prema referentnom brodu</h3><div class="note">NM do cilja u istom trenutku: iznad crte = ispred, ispod = iza.</div><div class="rchart" data-chart="gap"></div>
      <h3>Brzina prema cilju</h3><div class="note">Klizni prosjek 2 h, kn.</div><div class="rchart" data-chart="vmc"></div>
      <h3>Razdoblje</h3>${winSeg()}<div class="row"><label>Vlastito: od</label><select data-from>${o('', R.from == null ? '' : 'x')}–</option>${[...Array(hrs + 1).keys()].map(h => `${o(h, R.from)}${h}. sat</option>`).join('')}</select><label style="flex:none">do</label><select data-to>${o('', R.to == null ? '' : 'x')}sada</option>${[...Array(hrs + 1).keys()].slice(1).map(h => `${o(h, R.to)}${h}. sat</option>`).join('')}</select></div>
      <div class="note">${fmtTime(f0)} → ${fmtTime(f1)} (${dur(f1 - f0)})</div>
      <table class="cmp"><tr><th>Brod</th><th>Prema cilju NM</th><th>Prevaljeno NM</th><th>Ø SOG</th><th>Najviše</th><th>Dobitak</th></tr>${st.map(x => `<tr data-r="${x.e}"><td style="white-space:normal">${dot(x.e)}${escH(nameOf(x.e))}</td>${c(x, 'made')}${c(x, 'sailed')}${c(x, 'sog')}${c(x, 'max')}<td>${x.p && rf.p && x !== rf ? sgn(x.p.made - rf.p.made) : '–'}</td></tr>`).join('')}</table>
      <h3>Dionice</h3><div class="note">Vrijeme na dionici i prosjek prema cilju. Podebljano = najbrži od odabranih.</div><div class="tblwrap"><table class="cmp"><tr><th>Do</th>${S.map(x => `<th>${dot(x.e)}${escH(nameOf(x.e).slice(0, 12))}</th>`).join('')}</tr>${[...Array(n).keys()].map(k => { const m = Math.min(...sec.map(x => x.s[k].h || 1e9)); return `<tr><td>${sec[0].s[k].name}</td>${sec.map(x => { const q = x.s[k]; return `<td class="${q.h != null && q.h === m ? 'best' : ''}">${q.h == null ? '–' : `${dur(q.h * H)}<br><small>${q.kn.toFixed(1)} kn</small>`}</td>`; }).join('')}</tr>`; }).join('')}</table></div>
      ${simRow ? `<h3>Prema našem predviđanju prije starta</h3><table class="cmp"><tr><th>Brod</th><th>Razlika</th><th>Vremenski</th><th>Udaljen od rute</th></tr>${simRow}</table>` : ''}`;
  }
  // one line chart: hour of the race on x, one measure on y, a shared crosshair with every boat's value
  function chart(box, series, unit, zero) {
    const all = series.flatMap(s => s.p); if (all.length < 2) { box.innerHTML = '<div class="note">Još nema dovoljno pozicija.</div>'; return; }
    const w = Math.max(280, box.clientWidth), h = 190, l = 34, r = 10, b = 20, x1 = Math.max(...all.map(p => p[0]), 1); let y0 = Math.min(...all.map(p => p[1]), zero ? 0 : Infinity), y1 = Math.max(...all.map(p => p[1]), zero ? 0 : 0);
    if (!zero) y0 = 0; const pad = (y1 - y0) * .08 || 1; y1 += pad; if (zero) y0 -= pad;
    const X = v => l + v / x1 * (w - l - r), Y = v => 8 + (1 - (v - y0) / (y1 - y0)) * (h - b - 8), step = [1, 2, 5, 10, 20, 50, 100, 200].find(s => (y1 - y0) / s <= 5) || 500, sx = [1, 2, 3, 6, 12, 24].find(s => x1 / s <= 7) || 24;
    let g = ''; for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) g += `<line x1="${l}" x2="${w - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,${v === 0 && zero ? .35 : .08})"/><text x="${l - 5}" y="${Y(v) + 3}" text-anchor="end">${v > 0 && zero ? '+' : ''}${v}</text>`;
    for (let v = 0; v <= x1; v += sx) g += `<text x="${X(v)}" y="${h - 5}" text-anchor="middle">${v} h</text>`;
    box.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">${g}${series.map(s => `<path d="${s.p.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round"/>`).join('')}<line class="cross" y1="8" y2="${h - b}" stroke="rgba(255,255,255,.5)" visibility="hidden"/></svg><div class="rlegend">${series.map(s => `<span><i style="background:${s.c}"></i>${escH(s.n)}</span>`).join('')}</div><div class="rtt hidden"></div>`;
    const cr = box.querySelector('.cross'), tt = box.querySelector('.rtt');
    const mv = e => { const q = box.getBoundingClientRect(), v = Math.max(0, Math.min(x1, (e.clientX - q.left - l) / (w - l - r) * x1)); cr.setAttribute('x1', X(v)); cr.setAttribute('x2', X(v)); cr.setAttribute('visibility', 'visible');
      tt.classList.remove('hidden'); tt.style.left = Math.min(X(v) + 10, w - 170) + 'px'; tt.innerHTML = `<b>${v.toFixed(1)}. sat</b> · ${fmtTime(R.race.start + v * H)}` + series.map(s => { const p = s.p.reduce((a, c) => Math.abs(c[0] - v) < Math.abs(a[0] - v) ? c : a, s.p[0] || [1e9, 0]); return Math.abs(p[0] - v) > .5 ? '' : `<div><i style="background:${s.c}"></i>${escH(s.n)} <b>${zero ? sgn(p[1]) : p[1].toFixed(1)}</b> ${unit}</div>`; }).join(''); };
    box.onpointermove = mv; box.onpointerdown = mv; box.onpointerleave = () => { cr.setAttribute('visibility', 'hidden'); tt.classList.add('hidden'); };
  }
  function drawCharts() {
    const e = el(), t1 = T(), S = cmpSel(), g = e.querySelector('[data-chart=gap]'), v = e.querySelector('[data-chart=vmc]'); if (!g) return;
    const rf = tr(R.ref), hr = t => (t - R.race.start) / H;
    chart(g, S.map(x => ({ n: nameOf(x.e), c: COL[x.c], p: tr(x.e).filter(p => p.t <= t1).map(p => { const q = RC.at(rf, p.t); return q && [hr(p.t), q.dtg - p.dtg]; }).filter(Boolean) })), 'NM', true);
    chart(v, S.map(x => ({ n: nameOf(x.e), c: COL[x.c], p: tr(x.e).filter((p, i) => p.t <= t1 && p.t >= R.race.start + 2 * H && i % 2 === 0).map(p => { const q = RC.between(tr(x.e), p.t - 2 * H, p.t); return q && [hr(p.t), Math.max(0, q.vmc)]; }).filter(Boolean) })), 'kn', false);
  }

  // ---------- which boats are on the tracker ----------
  const order = () => { const S = R.snap && started() ? [...R.snap.boats.values()].filter(b => (R.cat === 'irc' ? b.irc : b.lh) && !b.ret).sort((a, b) => R.cat === 'irc' ? a.irc - b.irc : a.lh - b.lh).map(b => b.e) : []; return S.length ? S : [...fleet().values()].sort((a, b) => (b.loa || 0) - (a.loa || 0)).map(b => b.entry); };
  function showBar() {
    if (R.view === 'sim') return ''; const n = sel().length, ids = R.race.id === 199 ? [...new Set([...fleet().keys(), ...(R.snap ? R.snap.boats.keys() : [])])] : R.snap ? [...R.snap.boats.keys()] : [];
    const L = ids.filter(e => R.race.id !== 199 || fleet().has(e) || R.names.has(e)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'hr'));
    return `<div class="row rshow"><label>Na karti</label><div class="seg small"><button data-only="0" class="${onlySel() ? '' : 'on'}">Svi brodovi</button><button data-only="1" class="${onlySel() ? 'on' : ''}">Samo odabrani (${n})</button></div></div>
      <div class="row"><label>Odaberi</label><select data-add><option value="">Dodaj ili makni brod…</option><option value="top">Prvih 10 u poretku</option><option value="none">Makni sve odabrane</option><optgroup label="Brodovi">${L.map(e => `<option value="${e}">${isSel(e) ? '✓ ' : ''}${escH(nameOf(e))}</option>`).join('')}</optgroup></select></div>
      ${!n && onlySel() ? '<div class="note warn">Nijedan brod nije odabran, pa ih na karti nema.</div>' : ''}${n ? `<div class="rchips">${sel().map(x => `<button data-e="${x.e}" aria-label="Makni ${escH(nameOf(x.e))}">${dot(x.e)}${escH(nameOf(x.e))} ×</button>`).join('')}</div>` : ''}`;
  }

  // ---------- panel ----------
  let playing = null;
  function render() {
    const e = el(); if (!e) return; const top = e.scrollTop, on = started(), n = Math.floor((end() - R.race.start) / 600000);
    e.innerHTML = `<div class="row"><label>Utrka</label><select data-race>${Object.values(RC.RACES).reverse().map(r => `<option value="${r.id}" ${r === R.race ? 'selected' : ''}>${r.name}</option>`).join('')}</select></div>
      ${on ? `<div class="row rtime"><button class="mini" data-play aria-label="Pusti utrku">${playing ? '❚❚' : '▶'}</button><input type="range" data-t min="0" max="${n}" value="${Math.round((T() - R.race.start) / 600000)}" aria-label="Trenutak utrke"><button class="mini ${R.t == null ? 'on' : ''}" data-live>${R.race.id === 199 ? 'Uživo' : 'Kraj'}</button></div>
      <div class="note rtimeTxt">${timeTxt()}${R.busy ? ' · učitavam…' : ''}</div>` : ''}
      <div class="seg">${[['rank', 'Poredak'], ['cmp', 'Usporedba'], ['sim', 'Predviđanje']].map(([k, t]) => `<button data-v="${k}" class="${R.view === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${showBar()}${R.view === 'rank' ? rankHtml() : R.view === 'cmp' ? cmpHtml() : simHtml()}`;
    e.scrollTop = top;
    const q = (s, f) => e.querySelectorAll(s).forEach(f);
    e.querySelector('[data-race]').onchange = x => { stop(); R.race = RC.RACES[x.target.value]; settings.raceId = R.race.id; saveSettings(); Object.assign(R, { look: false, t: null, snap: null, irc: null, prevSnap: null, from: null, to: null, ref: null }); R.names.clear(); load(); };
    q('[data-v]', b => b.onclick = () => { R.view = b.dataset.v; render(); }); q('[data-cat]', b => b.onclick = () => { R.cat = b.dataset.cat; render(); });
    q('[data-win]', b => b.onclick = () => { R.win = +b.dataset.win; R.from = R.to = null; load(); });
    q('tr[data-e], .rchips [data-e]', x => x.onclick = () => toggle(+x.dataset.e)); q('tr[data-r]', x => x.onclick = () => { const b = R.snap && R.snap.boats.get(+x.dataset.r); if (b && b.lat != null) map.panTo([b.lat, b.lon]); });
    q('[data-ref]', x => x.onchange = () => { R.ref = x.value === 'rec' ? 'rec' : +x.value; render(); }); q('[data-from]', x => x.onchange = () => { R.from = x.value === '' ? null : +x.value; render(); }); q('[data-to]', x => x.onchange = () => { R.to = x.value === '' ? null : +x.value; render(); });
    q('[data-sim]', b => b.onclick = () => b.dataset.sim === 'stop' ? (R.simRun && (R.simRun.stop = true)) : simulate(b.dataset.sim === 'all'));
    const s = e.querySelector('[data-t]'); if (s) { s.oninput = () => { R.t = R.race.start + s.value * 600000; e.querySelector('.rtimeTxt').innerHTML = timeTxt(); }; s.onchange = () => seek(R.race.start + s.value * 600000); }
    q('[data-only]', b => b.onclick = () => setOnly(b.dataset.only === '1'));
    q('[data-add]', x => x.onchange = () => { const v = x.value; if (v === 'none') { mine(); sel().length = 0; saveSettings(); refresh(); } else if (v === 'top') { mine(); const s = sel(); s.length = 0; order().slice(0, 10).forEach((id, i) => s.push({ e: id, c: i < COL.length ? i : -1 })); saveSettings(); refresh(); } else if (v) toggle(+v); });
    q('[data-look]', b => b.onclick = async () => { R.look = !R.look; if (!R.look) R.trail.clear(); await load(); if (R.look && R.snap) showLines(true); });
    q('[data-lines]', b => b.onclick = showLines);
    const lv = e.querySelector('[data-live]'); if (lv) lv.onclick = () => { stop(); seek(null); }; const pl = e.querySelector('[data-play]'); if (pl) pl.onclick = play;
    if (R.view === 'cmp') drawCharts();
  }
  // live: when the positions are from, not what time it is now
  const hm2 = t => fmtTime(t).split(' ').pop(), agoMin = t => Math.max(0, Math.round((now() - t) / 60000)), NEW = 12 * 60000;   // the organiser sends new ones every 10 minutes, about 2 minutes later
  const posTxt = () => { const t = R.snap.t, m = agoMin(t); return `<b>Pozicije od ${hm2(t)} ${tzName()}</b> (prije ${m < 90 ? m + ' min' : Math.round(m / 60) + ' h'}) · ${dur(t - R.race.start)} od starta<br>${m > 25 ? 'Organizator kasni s novim pozicijama.' : m >= 12 ? 'Nove pozicije stižu svaki čas.' : `Nove oko ${hm2(t + NEW)}. Organizator ih šalje svakih 10 minuta.`}`; };
  const timeTxt = () => live() && R.snap && R.snap.live && !R.snap.pre ? posTxt() : `${fmtTime(T())} ${tzName()} · ${dur(T() - R.race.start)} od starta${R.t == null && R.race.id === 199 ? ' · uživo' : ''}${R.race.id !== 199 ? ' · vjetar na karti je današnja prognoza, ne tadašnji' : ''}`;
  async function seek(t) { R.t = t != null && t >= end() - 600000 ? null : t; if (state.set && t != null && t >= state.set.times[0] && t <= state.set.times[state.set.times.length - 1]) A.setTime(t); await load(); }
  const stop = () => { playing = null; };
  async function play() {      // the race again, half an hour a step
    if (playing) { stop(); render(); return; } const me = playing = {}; if (R.t == null) R.t = R.race.start;
    while (playing === me) { const t0 = performance.now(); await seek(R.t); if (R.t == null || playing !== me) break; R.t += 1800000; await new Promise(r => setTimeout(r, Math.max(50, 700 - (performance.now() - t0)))); }
    if (playing === me) stop(); render();
  }
  // live while the app is on the screen: every minute from half an hour before the start until 20 minutes after it, then every 5
  let held = 0;
  setInterval(() => {
    if (document.hidden || R.race.id !== 199 || R.t != null || now() > R.race.start + 9 * 24 * H) return;
    const a = document.activeElement; if (a && a.tagName === 'SELECT' && open() && el().contains(a) && held < 2) { held++; return; } held = 0;   // do not close a list somebody is choosing from
    const m5 = Math.floor(now() / 60000) % 5 === 0;
    if (feed()) { if (m5 || now() < R.race.start + 20 * 60000) load(); } else if (m5 && open() && R.view === 'rank') render();
  }, 60000);
  // new official positions on the screen within 20 s: asked only from the minute they are due, one small request
  let asking = false;
  setInterval(async () => {
    if (document.hidden || R.race.id !== 199 || R.t != null || !started() || now() > R.race.start + 9 * 24 * H) return;
    const x = open() && el().querySelector('.rtimeTxt'); if (x && !R.busy) x.innerHTML = timeTxt();
    const shown = R.snap && R.snap.live && !R.snap.pre ? R.snap.t : 0, age = now() - shown; if (asking || R.busy || age < 11.5 * 60000 || age > 15 * 60000 && Math.floor(now() / 20000) % 3) return;   // the organiser is late: once a minute is enough
    asking = true; try { const s = await RC.loadStatus(R.race, null); const a = document.activeElement, pick = a && a.tagName === 'SELECT' && open() && el().contains(a) && age < 14 * 60000; if (!pick && s.t > shown) await load(); } catch { } asking = false;
  }, 20000);
  for (const d of [2000 - PRE, 60000]) if (RH.START + d > now()) setTimeout(() => { if (R.race.id === 199 && R.t == null) load(); }, Math.min(2 ** 31 - 1, RH.START + d - now()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && live() && feed()) load(); });
  const ov = document.querySelector('#ovFleet'); if (ov) ov.onclick = () => { settings.ovFleet = settings.ovFleet === false; saveSettings(); ov.classList.toggle('on', settings.ovFleet); draw(); };
  (async () => { R.sims = await kv.get('rsh:sims').catch(() => null) || null; load(); loadSims(); setInterval(() => { if (!document.hidden) loadSims(); }, 15 * 60000); })();
  return { render: () => { render(); }, draw, load, R, seek, simulate, card, boatNow, routeNow };
}
