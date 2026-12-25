// Clock the Wind – the "Poslije" tab: a finished race against the wind, the polar and the best possible route; the boat's real polar.
// Loaded only when the tab is opened. The calculations are in js/debrief.js.
import * as D from './debrief.js';
import { sample } from './field.js';

const H1 = 3600000, HIST = [['italia_meteo_arpae_icon_2i', 'ICON-2I (2,2 km)'], ['icon_eu', 'ICON-EU (7 km)'], ['best_match', 'Open-Meteo – najbolji za mjesto']];
const pc = x => x === x ? Math.round(x * 100) + ' %' : '–', n1 = x => x === x && x != null ? x.toFixed(1).replace('.', ',') : '–', col = p => p >= 0.95 ? '#1fbf6b' : p >= 0.85 ? '#ffc93c' : '#f2443a';
const mmss = s => { const a = Math.abs(Math.round(s)); return `${s < 0 ? '−' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };
const hm = h => { const m = Math.round(Math.abs(h) * 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };

export function initDebrief(c) {
  const { L, map, state, course, gps, kv, toast, fmtTime, escH, settings } = c, layer = L.layerGroup();
  const d = { name: '', pts: null, wind: false, t0: 0, t1: 0, src: '', res: null, ideal: null, field: null, busy: '', races: null, tws: 12, saved: false };
  const el = () => document.querySelector('#tab-debrief'), base = () => { const b = state.boat; return b.baseId && c.boats().find(x => x.id === b.baseId) || b; };
  const covers = f => f && f.nx && f.times && f.times[0] <= d.t0 + H1 && (f.validUntil || f.times[f.times.length - 1]) >= d.t1 - H1 && (() => { const o = [], p = d.pts[d.pts.length >> 1]; sample(f, ['u', 'v'], p.lat, p.lon, (d.t0 + d.t1) / 2, o); return o[0] === o[0]; })();

  async function take(pts, wind, name) {
    Object.assign(d, { pts, wind, name, res: null, ideal: null, field: null, saved: false });
    const sf = D.startFinish(pts, course.marks); d.t0 = sf ? sf.t0 : pts[0].t; d.t1 = sf ? sf.t1 : pts[pts.length - 1].t; d.auto = !!sf;
    const own = state.set ? state.set.models.filter(id => id !== 'marine' && covers(state.set.fields[id])) : [];
    d.own = own; d.src = wind ? 'instr' : own.includes('moja') ? 'moja' : own[0] || HIST[0][0]; render();
  }
  // the wind of a past day from the Open-Meteo archive, on a small grid around the track
  async function archive(model) {
    const all = [...d.pts, ...(course.marks || []).filter(m => d.res0 !== false && Math.abs(m.lat - d.pts[0].lat) < 3 && Math.abs(m.lon - d.pts[0].lon) < 3)];
    let s = 90, n = -90, w = 180, e = -180; for (const p of all) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
    s -= .12; n += .12; w -= .16; e += .16; const nx = Math.max(3, Math.min(9, Math.ceil((e - w) / .07) + 1)), ny = Math.max(3, Math.min(9, Math.ceil((n - s) / .05) + 1)), dlat = (n - s) / (ny - 1), dlon = (e - w) / (nx - 1), la = [], lo = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { la.push((s + j * dlat).toFixed(3)); lo.push((w + i * dlon).toFixed(3)); }
    const day = t => new Date(t).toISOString().slice(0, 10);
    const u = `https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&start_date=${day(d.t0 - 2 * H1)}&end_date=${day(Math.min(d.t1 + 4 * H1, Date.now()))}&hourly=wind_speed_10m,wind_direction_10m&models=${model}&wind_speed_unit=kn&timeformat=unixtime&timezone=GMT&cell_selection=nearest`;
    const r = await fetch(u); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(/limit/i.test(j.reason || '') ? 'arhiva vjetra je dosegnula dnevni limit – pokušaj kasnije' : 'arhiva vjetra: ' + (j.reason || r.status));
    const a = Array.isArray(j) ? j : [j], times = a[0].hourly.time.map(t => t * 1000), T = times.length, U = new Float32Array(T * nx * ny).fill(NaN), V = U.slice(); let ok = 0;
    a.forEach((q, k) => { for (let t = 0; t < T; t++) { const v = q.hourly.wind_speed_10m[t], g = q.hourly.wind_direction_10m[t]; if (v == null || g == null) continue; ok++; U[t * nx * ny + k] = -v * Math.sin(g * Math.PI / 180); V[t * nx * ny + k] = -v * Math.cos(g * Math.PI / 180); } });
    if (ok < T * nx * ny * .3) throw new Error('taj model nema podatke za taj dan – odaberi drugi izvor vjetra');
    return { lat0: s, lon0: w, dlat, dlon, nx, ny, times, vars: { u: U, v: V } };
  }
  const say = t => { d.busy = t; const b = el() && el().querySelector('#dbBusy'); if (b) b.textContent = t; };
  async function run() {
    if (d.busy) return; d.res = d.ideal = null;
    try {
      say('Uzimam vjetar…'); const own = state.set && state.set.fields[d.src];
      d.field = d.src === 'instr' ? null : own && covers(own) ? own : await archive(d.src);
      say('Računam…'); await new Promise(r => setTimeout(r, 30));
      const mar = state.set && state.set.fields.marine, marine = settings.useCurrents && covers(mar) ? mar : null;
      d.res = D.analyse({ pts: d.pts, field: d.field, instr: d.src === 'instr', polar: state.polar, marine, marks: course.marks, t0: d.t0, t1: d.t1 });
      d.saved = !!(await races()).some(r => r.t0 === d.res.t0 && r.boatId === base().id); d.busy = ''; draw(); render();
      say('Tražim najbrži mogući put po istom vjetru…'); await ideal(marine); d.busy = ''; draw(); render();
    } catch (e) { d.busy = ''; render(); toast('Analiza: ' + e.message, 7000); }
  }
  // the same start, wind and polar: how fast could it have been?
  async function ideal(marine) {
    if (!state.mask || d.src === 'instr' && !(d.field = await archive('best_match').catch(() => null))) return;
    const r = d.res, a = r.S[0], z = r.S[r.S.length - 1], marks = r.legs ? course.marks.map((m, i) => i ? m : { ...m, lat: a.lat, lon: a.lon }) : [{ lat: a.lat, lon: a.lon, name: 'Start' }, { lat: z.lat, lon: z.lon, name: 'Cilj' }];
    d.onlyEnds = !r.legs; if (d.onlyEnds && r.dist > 1.5 * Math.max(.5, D.legs([a, z, z, z], null) || 0) && Math.hypot(a.lat - z.lat, (a.lon - z.lon) * .72) * 60 < .4 * r.dist) return;   // a round course without its marks: nothing to compare with
    const w = c.getWorkers()[0], id = Math.random();
    const res = await new Promise(ok => { const f = e => { if (e.data.id !== id || e.data.progress != null) return; w.removeEventListener('message', f); ok(e.data.result); }; w.addEventListener('message', f);
      w.postMessage({ cmd: 'route', id, wind: d.field, marine, polar: state.polar.serialize(), marks: c.marksForRouting(marks), startTime: r.t0, opts: { ...c.routeOpts(), efficiency: 1 } }); });
    if (res && res.ok) d.ideal = res;
  }
  function draw() {
    layer.clearLayers(); const r = d.res; if (!r) return; layer.addTo(map);
    if (d.ideal) L.polyline(d.ideal.track.map(p => [p.lat, p.lon]), { pane: 'routes', color: '#fff', weight: 5, opacity: .8, interactive: false }).addTo(layer), L.polyline(d.ideal.track.map(p => [p.lat, p.lon]), { pane: 'routes', color: '#1666d6', weight: 2.5, dashArray: '7 6' }).bindTooltip('Najbrži mogući put po istom vjetru i polari').addTo(layer);
    let seg = [], key = null; const put = () => { if (seg.length > 1) { L.polyline(seg, { pane: 'routes', color: '#0a1426', weight: 6, opacity: .55, interactive: false }).addTo(layer); L.polyline(seg, { pane: 'routes', color: key, weight: 3.5, interactive: false }).addTo(layer); } };
    for (let i = 0; i < r.S.length; i++) { const p = r.S[i], k = p.busy || p.pct !== p.pct ? '#cfd8e3' : col(p.pct), gap = i && p.t - r.S[i - 1].t > 180000; if (k !== key || gap) { put(); seg = i && !gap ? [[r.S[i - 1].lat, r.S[i - 1].lon]] : []; key = k; } seg.push([p.lat, p.lon]); } put();
    for (const m of r.M) if (m.kind === 'tack' || m.kind === 'gybe') L.circleMarker([r.S[m.i].lat, r.S[m.i].lon], { pane: 'routes', radius: 5, color: '#0a1426', weight: 1.5, fillColor: m.loss == null ? '#cfd8e3' : m.loss <= 15 ? '#1fbf6b' : m.loss <= 30 ? '#ffc93c' : '#f2443a', fillOpacity: 1 }).bindTooltip(`${m.kind === 'tack' ? 'Okret kroz vjetar' : 'Okret kroz krmu'} ${fmtTime(m.t, false)}${m.loss != null ? ` · izgubljeno ${Math.round(Math.max(0, m.loss))} s` : ''} · ${Math.round(Math.abs(m.d))}°`).addTo(layer);
    if (!d.res._fit) { d.res._fit = 1; map.fitBounds(r.S.map(p => [p.lat, p.lon]), { padding: [50, 50], animate: false }); }
  }
  // two small charts on one time axis: % of polar and wind
  function charts(r) {
    const W = 340, X = t => 26 + (t - r.t0) / (r.t1 - r.t0) * (W - 30), smooth = k => r.S.map((p, i) => { const q = r.S.slice(Math.max(0, i - 6), i + 7).filter(x => x[k] === x[k] && !(k === 'pct' && x.busy)); return [p.t, q.length > 3 ? q.reduce((s, x) => s + x[k], 0) / q.length : NaN]; });
    const path = (S, Y) => { let o = '', pen = false; for (const [t, v] of S) { if (v !== v) { pen = false; continue; } o += `${pen ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; } return o; };
    const Yp = v => 78 - (Math.max(.5, Math.min(1.2, v)) - .5) / .7 * 70, tw = smooth('tws'), mx = Math.max(10, Math.ceil(Math.max(...tw.map(x => x[1] || 0)) / 5) * 5), Yw = v => 58 - v / mx * 50;
    const step = [.25, .5, 1, 2, 3, 6, 12].find(s => r.hours / s <= 6) || 24, ticks = []; for (let t = Math.ceil(r.t0 / (step * H1)) * step * H1; t <= r.t1; t += step * H1) ticks.push(t);
    const gr = (h, b) => ticks.map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="4" y2="${h}" class="g"/>${b ? `<text x="${X(t)}" y="${h + 10}" text-anchor="middle">${fmtTime(t, false)}</text>` : ''}`).join('');
    return `<div class="dbc"><small>Brzina u odnosu na polar (%)</small><svg viewBox="0 0 ${W} 82">${gr(78)}${[.6, .8, 1].map(v => `<line x1="26" x2="${W - 4}" y1="${Yp(v)}" y2="${Yp(v)}" class="${v === 1 ? 'r' : 'g'}"/><text x="22" y="${Yp(v) + 3}" text-anchor="end">${v * 100}</text>`).join('')}<path d="${path(smooth('pct'), Yp)}" class="a"/></svg>
      <small>Vjetar (kn)</small><svg viewBox="0 0 ${W} 72">${gr(58, true)}${[0, mx / 2, mx].map(v => `<line x1="26" x2="${W - 4}" y1="${Yw(v)}" y2="${Yw(v)}" class="g"/><text x="22" y="${Yw(v) + 3}" text-anchor="end">${v}</text>`).join('')}<path d="${path(tw, Yw)}" class="b"/></svg></div>`;
  }
  const races = async () => d.races || (d.races = (await kv.get('polar:races').catch(() => null)) || []);
  const mine = () => (d.races || []).filter(r => r.boatId === base().id);
  function polarSvg(lp) {
    const P0 = new D.Polar(base().src, 'a'), P1 = new D.Polar(lp.src, 'b'), w = d.tws, top = Math.max(...Array.from({ length: 31 }, (_, i) => Math.max(P0.speed(30 + i * 5, w), P1.speed(30 + i * 5, w)))) * 1.06, R = 150, pt = (a, v) => [12 + v / top * R * Math.sin(a * Math.PI / 180), 160 - v / top * R * Math.cos(a * Math.PI / 180)];
    const line = P => Array.from({ length: 77 }, (_, i) => { const a = 28 + i * 2, q = pt(a, P.speed(a, w)); return `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }).join('');
    const rings = []; const st = top > 14 ? 5 : top > 6 ? 2 : 1; for (let v = st; v < top; v += st) { const r = v / top * R; rings.push(`<path d="M12 ${160 - r}A${r} ${r} 0 0 1 12 ${160 + r}" class="g"/><text x="9" y="${160 - r + 3}" text-anchor="end">${v}</text>`); }
    const dots = mine().flatMap(r => r.samples).filter(q => Math.abs(q[1] - w) <= 1.5).slice(0, 700).map(q => { const x = pt(q[0], P0.speed(q[0], w) * q[2]); return `<circle cx="${x[0].toFixed(1)}" cy="${x[1].toFixed(1)}" r="1.6" class="d"/>`; }).join('');
    return `<div class="seg">${[6, 8, 10, 12, 16, 20, 25].map(v => `<button data-w="${v}" class="${v === w ? 'on' : ''}">${v} kn</button>`).join('')}</div><svg class="pol" viewBox="-4 4 190 312">${rings.join('')}${[45, 90, 135].map(a => { const q = pt(a, top); return `<line x1="12" y1="160" x2="${q[0]}" y2="${q[1]}" class="g"/><text x="${q[0] + 2}" y="${q[1] + 3}">${a}°</text>`; }).join('')}${dots}<path d="${line(P0)}" class="p0"/><path d="${line(P1)}" class="p1"/></svg>
      <div class="note"><span class="k k0"></span>konstruktorska/ORC polara &nbsp; <span class="k k1"></span>stvarna &nbsp; • minute plovidbe (±1,5 kn)</div>`;
  }
  const secRow = (l, s) => s.all.h < .05 ? '' : `<tr><td>${l}</td><td>${hm(s.all.h)}</td><td>${n1(s.all.sog)}</td><td style="font-weight:700">${pc(s.all.pct)}</td>${d.res.instr ? `<td>${s.P.h > .05 ? pc(s.P.pct) : '–'}</td><td>${s.S.h > .05 ? pc(s.S.pct) : '–'}</td>` : ''}</tr>`;
  // where the time went, in plain sentences
  function verdict(r) {
    const o = [], id = d.ideal, spd = r.S.reduce((s, p) => s + (!p.busy && p.pct === p.pct ? (1 - p.pct) * 15 : 0), 0), man = Math.max(0, r.tack.sum) + Math.max(0, r.gybe.sum);
    if (id) {
      const dt = (r.t1 - r.t0) / 1000 - (id.eta - r.t0) / 1000, rest = dt - spd - man;
      o.push(`<b>${dt > 0 ? `${hm(dt / 3600)} sporije` : `${hm(dt / 3600)} brže`} od najbržeg mogućeg puta</b> po istom vjetru i punoj polari (${hm((id.eta - r.t0) / H1)}).`);
      o.push(`Od toga: brzina ispod polare <b>${mmss(spd)}</b> · okreti <b>${mmss(man)}</b> · izbor puta i ostalo <b>${mmss(rest)}</b> (min:s).`);
    } else o.push(`Brzina ispod polare: <b>${mmss(spd)}</b> · okreti: <b>${mmss(man)}</b> (min:s).`);
    const s = r.sectors, L_ = [['uz vjetar', s.up], ['bočno', s.reach], ['niz vjetar', s.down]].filter(x => x[1].all.h > .15).sort((a, b) => (1 - b[1].all.pct) * b[1].all.h - (1 - a[1].all.pct) * a[1].all.h);
    if (L_.length && L_[0][1].all.pct < .98) o.push(`Najviše vremena ostalo je u plovidbi <b>${L_[0][0]}</b>: ${pc(L_[0][1].all.pct)} polare kroz ${hm(L_[0][1].all.h)}.`);
    if (r.instr) for (const [n, x] of L_) if (x.P.h > .2 && x.S.h > .2 && Math.abs(x.P.pct - x.S.pct) > .05) o.push(`${n[0].toUpperCase() + n.slice(1)} su ${x.P.pct > x.S.pct ? 'lijeve' : 'desne'} uzde brže za ${Math.round(Math.abs(x.P.pct - x.S.pct) * 100)} postotnih bodova – val, struja, trim ili krivo umjeren vjetrokaz.`);
    const t = r.target; if (t.up && Math.abs(t.up.twa - t.up.best) >= 4) o.push(`Uz vjetar je kut bio ${Math.round(t.up.twa)}°, a najbolji VMG daje oko ${Math.round(t.up.best)}°: ${t.up.twa > t.up.best ? 'može se voziti oštrije' : 'bolje je malo otpasti'}.`);
    if (t.down && Math.abs(t.down.twa - t.down.best) >= 6) o.push(`Niz vjetar je kut bio ${Math.round(t.down.twa)}°, a najbolji VMG daje oko ${Math.round(t.down.best)}°: ${t.down.twa > t.down.best ? 'bilo je preduboko' : 'može se voziti dublje'}.`);
    const p = state.routes[state.selected]; if (p && p.ok && !p.live && Math.abs(p.startTime - r.t0) < 45 * 60000) o.push(`Plan (${escH((c.modelById(p.model) || {}).name || '')}) je predviđao ${hm((p.eta - p.startTime) / H1)}, odvoženo je ${hm(r.hours)}.`);
    return `<ul class="dbv">${o.map(x => `<li>${x}</li>`).join('')}</ul>`;
  }
  const loc = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  function render() {
    const e = el(); if (!e) return; const r = d.res, n = gps.track.length, M = mine(), lp = M.length ? D.learnPolar(base().src, M) : null;
    e.innerHTML = `<h3>Analiza nakon regate</h3>
      <div class="note">Stvarni trag uspoređuje se s vjetrom, polarom i najbržim mogućim putem. Brod: <b>${escH(state.boat.name)}</b> (mijenja se u Postavkama).</div>
      <div class="row dbb">${n > 20 ? `<button class="btn" id="dbGps">Trag iz aplikacije (${n} točaka)</button>` : ''}<label class="btn ${d.pts ? '' : 'primary'}">Učitaj trag<input type="file" id="dbFile" accept=".gpx,.csv,.txt,.log,.nmea,application/gpx+xml,text/*" hidden></label></div>
      ${d.pts ? '' : '<div class="note">GPX iz ploterâ i satova (Navionics, Garmin, B&G, iRegatta…), NMEA zapis ili CSV iz Expeditiona. Ako zapis ima vjetar s instrumenata, koristi se on – to je najtočnije.</div>'}
      ${d.pts ? `<div class="row"><label>${escH(d.name)}</label></div>
        <div class="row"><label>Start</label><input type="datetime-local" id="dbT0" class="field" value="${loc(d.t0)}"></div><div class="row"><label>Cilj</label><input type="datetime-local" id="dbT1" class="field" value="${loc(d.t1)}"></div>
        <div class="note">${d.auto ? 'Start i cilj prepoznati su iz staze koja je sada u aplikaciji.' : 'Trag ne prolazi oznakama staze koja je sada u aplikaciji: uzet je cijeli. Za usporedbu po nogama prvo odaberi pravu stazu.'}</div>
        <div class="row"><label>Vjetar</label><select id="dbSrc" class="field">${d.wind ? `<option value="instr">Instrumenti na brodu</option>` : ''}${(d.own || []).map(id => `<option value="${id}">${escH(c.modelById(id).name)} (u aplikaciji)</option>`).join('')}${HIST.map(([id, l]) => `<option value="${id}">Arhiva: ${l}</option>`).join('')}</select></div>
        <button class="btn primary block" id="dbRun" ${d.busy ? 'disabled' : ''}>Analiziraj</button><div class="note" id="dbBusy">${d.busy}</div>` : ''}
      ${r ? `<div class="dbk"><div><b>${pc(r.all.pct)}</b><small>polare</small></div><div><b>${hm(r.hours)}</b><small>trajanje</small></div><div><b>${n1(r.dist)} NM</b><small>odvoženo</small></div><div><b>${n1(r.all.tws)} kn</b><small>vjetar</small></div></div>
        ${verdict(r)}${charts(r)}
        <table class="dbt"><tr><th></th><th>Trajanje</th><th>kn</th><th>Polar</th>${r.instr ? `<th>${c.tag(1)}</th><th>${c.tag(-1)}</th>` : ''}</tr>${secRow('Uz vjetar', r.sectors.up)}${secRow('Bočno', r.sectors.reach)}${secRow('Niz vjetar', r.sectors.down)}</table>
        <table class="dbt"><tr><th></th><th>Broj</th><th>Tipičan gubitak</th></tr><tr><td>Okreti kroz vjetar</td><td>${r.tack.n}</td><td>${r.tack.loss === r.tack.loss ? Math.round(r.tack.loss) + ' s' : '–'}</td></tr><tr><td>Okreti kroz krmu</td><td>${r.gybe.n}</td><td>${r.gybe.loss === r.gybe.loss ? Math.round(r.gybe.loss) + ' s' : '–'}</td></tr></table>
        ${r.legs ? `<table class="dbt"><tr><th>Do oznake</th><th>Trajanje</th><th>NM</th><th>kn vjetra</th><th>Polar</th></tr>${r.legs.map(l => `<tr><td>${escH(l.name)}</td><td>${hm(l.h)}</td><td>${n1(l.dist)}</td><td>${n1(l.tws)}</td><td style="font-weight:700">${pc(l.pct)}</td></tr>`).join('')}</table>` : ''}
        <div class="note">${r.instr ? 'Vjetar je s instrumenata broda.' : `Vjetar je iz modela, pa postotak polare nosi i njegovu grešku (obično ±10 %).${r.corr ? ` Smjer je ispravljen prema ${r.corr.n} okreta: stvarni vjetar bio je ${Math.abs(Math.round(r.corr.deg))}° ${r.corr.deg > 0 ? 'desnije' : 'ljevije'} od modela.` : ' Premalo okreta uz vjetar da se provjeri smjer.'}`} Boje traga: <b style="color:#1fbf6b">zeleno</b> ≥ 95 %, <b style="color:#ffc93c">žuto</b> 85–95 %, <b style="color:#f2443a">crveno</b> ispod; plavo crtkano = najbrži mogući put.</div>
        <div class="row dbb"><button class="btn primary" id="dbAdd" ${d.saved ? 'disabled' : ''}>${d.saved ? 'U stvarnoj polari ✓' : 'Dodaj u stvarnu polaru'}</button><button class="btn" id="dbClear">Makni s karte</button></div>` : ''}
      <h3>Stvarna polara broda</h3>
      ${lp ? `<div class="note"><b>${escH(base().name)}</b>: ${M.length} ${M.length === 1 ? 'regata' : M.length < 5 ? 'regate' : 'regata'}, ${hm(lp.minutes / 60)} mirne plovidbe, uobičajeno ${pc(lp.level)} polare.${lp.minutes < 120 ? ' <b>Premalo za pouzdanu polaru</b> – treba barem 2–3 sata u različitom vjetru.' : ''}</div>${polarSvg(lp)}
        ${M.map(x => `<div class="row"><label>${escH(x.name)}<br><small class="muted">${fmtTime(x.t0)} · ${pc(x.pct)} · ${x.instr ? 'instrumenti' : 'vjetar iz modela'}</small></label><button class="mini" data-del="${x.id}">obriši</button></div>`).join('')}
        <button class="btn primary block" id="dbMake">Koristi stvarnu polaru u routingu</button>` : '<div class="note">Svaka analizirana regata može se dodati u stvarnu polaru: ona kreće od konstruktorske i pomiče se prema onome što brod zaista vozi – više tamo gdje ima više odvoženih minuta.</div>'}`;
    const q = s => e.querySelector(s), on = (s, ev, f) => { const x = q(s); if (x) x[ev] = f; };
    if (q('#dbSrc')) q('#dbSrc').value = d.src;
    on('#dbGps', 'onclick', () => take(gps.track.map(p => ({ lat: p.lat, lon: p.lon, t: p.t })), false, 'Trag iz aplikacije').catch(x => toast(x.message, 5000)));
    on('#dbFile', 'onchange', async x => { const f = x.target.files[0]; if (!f) return; try { const t = D.parseTrack(await f.text()); await take(t.pts, t.wind, f.name); } catch (err) { toast('Trag nije učitan: ' + err.message, 7000); } });
    on('#dbT0', 'onchange', x => { const t = Date.parse(x.target.value); if (t) d.t0 = t; }); on('#dbT1', 'onchange', x => { const t = Date.parse(x.target.value); if (t) d.t1 = t; });
    on('#dbSrc', 'onchange', x => { d.src = x.target.value; }); on('#dbRun', 'onclick', () => { if (!(d.t1 > d.t0 + 300000)) return toast('Cilj mora biti barem 5 minuta nakon starta'); run(); render(); });
    on('#dbClear', 'onclick', () => { layer.clearLayers(); layer.remove(); });
    on('#dbAdd', 'onclick', async () => { const s = D.polarSamples(d.res); if (s.length < 10) return toast('Premalo mirne plovidbe u ovom tragu', 5000); const a = await races(); a.push({ id: 'r' + Date.now(), name: d.name.replace(/\.\w+$/, ''), boatId: base().id, t0: d.res.t0, t1: d.res.t1, instr: d.res.instr, pct: d.res.all.pct, samples: s }); await kv.set('polar:races', a); d.saved = true; render(); toast('Dodano u stvarnu polaru'); });
    e.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => { d.tws = +b.dataset.w; render(); }; });
    e.querySelectorAll('[data-del]').forEach(b => c.armDelete(b, 'Regata je izbačena iz stvarne polare', async () => { d.races = (await races()).filter(x => x.id !== b.dataset.del); await kv.set('polar:races', d.races); d.saved = false; render(); }));
    on('#dbMake', 'onclick', async () => { const b = base(); await c.addBoat({ id: 'real-' + b.id, baseId: b.id, name: `${b.name.split(' – ')[0]} – stvarna polara (${M.length})`, src: lp.src, sails: b.sails, draft: settings.draft }); settings.efficiency = 100; c.saveSettings(); render(); toast('Stvarna polara je odabrana; učinkovitost postavljena na 100 % jer je već u njoj', 6000); });
  }
  return { render: async () => { await races(); render(); }, d, take, run, layer };
}
