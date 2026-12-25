// Clock the Wind – "Vjetar za start" (in the Routing tab): you announce the start, the app watches the stations and buoys towards the side
// the wind comes from and tells how it fills in, one hour before the start; half an hour before, whether that still holds. No route is needed.
import { analyse, compare, km, bearing, dir, spd } from './filling.js';
const H = 3600000, M = 60000, COL = { stigao: '#2fd07a', raste: '#ffc93c', slabi: '#ff8a84', miran: '#9fb3c8' }, SAY = { stigao: 'novi vjetar je tu', raste: 'raste', slabi: 'slabi', miran: 'bez promjene' };
const N8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], FULL = ['sjevera', 'sjeveroistoka', 'istoka', 'jugoistoka', 'juga', 'jugozapada', 'zapada', 'sjeverozapada'], TO = ['sjeveru', 'sjeveroistoku', 'istoku', 'jugoistoku', 'jugu', 'jugozapadu', 'zapadu', 'sjeverozapadu'];
const i8 = d => Math.round(d / 45) % 8, r0 = x => Math.round(x), w1 = x => `${N8[i8(x[2] ?? 0)]} ${r0(x[1])}`, plus = x => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(r0(x))}`;
// from the comparison with 3 days of measurements at three open-sea buoys (22–25 December 2026): 1 h and half an hour before
const PROOF = { n: 225, h60: 73, h30: 87, calls: 31, hit: 22, rises: 35, caught: 11 };

export function initFilling(c) {
  const { L, map, state, course, store, fmtTime, escH } = c, layer = L.layerGroup(), F = { plan: null, past: null, res: null, shown: false, clock: () => Date.now(), data: null };
  try { F.plan = JSON.parse(store.getItem('ctw.fill')); } catch { } if (F.plan && F.plan.start < Date.now() - 3 * H) { F.plan = null; store.removeItem('ctw.fill'); }
  const save = () => F.plan ? store.setItem('ctw.fill', JSON.stringify(F.plan)) : store.removeItem('ctw.fill'), box = () => document.querySelector('#fillBox'), hm = t => fmtTime(t, false), h5 = t => hm(Math.round(t / (5 * M)) * 5 * M), day = t => fmtTime(t);
  const slim = r => r && r.ok ? { ok: true, now: r.now, at0: r.at0, at: r.at, kind: r.kind, thr: r.thr, eta: r.eta } : null;
  // stations and models of the app: measurements from obs.json (+ what the models said there for the past hours), forecast from the loaded package
  async function input(now) {
    if (F.data) return F.data(now);
    const o = await c.loadObs(true); if (!F.past || Date.now() - F.past.got > 20 * M) try { const r = await fetch(c.PAST + '?t=' + Math.floor(Date.now() / 300000), { cache: 'no-cache' }); if (r.ok) F.past = { ...await r.json(), got: Date.now() }; } catch { /* without the past hours fewer stations can be judged */ }
    const stations = (o && o.places || []).filter(p => !p.off && p.zone !== 'planina' && (!p.vol || p.ok)).map(p => { const m = new Map(Object.entries(o.series && o.series[p.id] || {}).filter(x => x[1].wspd != null).map(([t, v]) => [+t * 1000, [+t * 1000, v.wspd, v.wdir ?? null]])); if (p.wspd != null && p.t) m.set(p.t * 1000, [p.t * 1000, p.wspd, p.wdir ?? null]); return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, kind: p.kind, s: [...m.values()].sort((a, b) => a[0] - b[0]) }; });
    const pm = F.past && F.past.models || {}, models = {}, set = state.set;
    for (const id of c.models()) models[id] = (p, t) => { const f = set.fields[id]; if (t < f.times[0]) { const h = pm[id], x = h && p.id && h[Math.round(t / H) * H]; return x && x[p.id] || null; } if (t > (f.validUntil || f.times[f.times.length - 1])) return null; const v = c.sample(f, ['u', 'v'], p.lat, p.lon, t, []); return v[0] === v[0] ? [v[0], v[1]] : null; };
    return { stations, models };
  }
  async function look(t = F.clock()) {
    const p = F.plan; if (!p) return null; const d = await input(t); return analyse({ now: t, start: Math.max(p.start, t), field: p, mark: p.mark, ...d, speed: (a, w) => state.polar.speed(a, w) });
  }
  // what is due now: the plan a day ahead, the report at −60 min, the confirmation at −30 min; opened later = the newest one that applies
  async function step(loud = true) {
    const p = F.plan; if (!p || F.busy) return; F.busy = true;
    try {
      const t = F.clock(), left = (p.start - t) / M, r = await look(t); F.res = r; if (!F.plan) return;
      if (r && r.ok) { const s = slim(r); p.first = p.first || s;
        if (left <= 62 && left > 35 && !p.h60) { p.h60 = s; F.r60 = r; if (loud) c.toast(`Vjetar za start: ${plain(head(r))}`, 12000); }
        if (left <= 33 && left > -5 && !p.h30) { p.h30 = s; F.r30 = r; if (loud) c.toast(`Pola sata do starta: ${plain(verdict30(r))}`, 12000); }
        save(); }
      render(); if (F.shown) draw();
    } catch (e) { console.warn('dojava', e); F.err = e.message; } finally { F.busy = false; }
  }
  const plain = h => h.replace(/<[^>]+>/g, '');
  function head(r) {
    const from = FULL[i8(r.from)], a = `${r0(r.at.lo)}–${r0(r.at.hi)} čv`;
    if (r.kind === 'puni') return `Vjetar se puni iz <b>${from}</b>. ${r.eta ? `Na polju ${r.thr}+ čv ${r.eta.lo - r.now < 12 * M ? `do ${h5(r.eta.hi)}, možda već uskoro` : `između ${h5(r.eta.lo)} i ${h5(r.eta.hi)}`}.` : `Na startu ${a}.`}`;
    if (r.kind === 'slabi') return `Vjetar će <b>slabjeti</b>. Na startu ${a} iz ${from}.`;
    return `Bez veće promjene: na startu ${a} iz <b>${from}</b>.`;
  }
  function verdict30(r) {
    const x = compare(F.plan.h60, r); if (!x) return head(r);
    const got = F.plan.h60.kind === 'puni' && r.at0.s >= F.plan.h60.thr - .5; if (got) return `<b>Potvrđeno: vjetar je stigao.</b> Na polju je sada ${N8[i8(r.at0.d)]} ${r0(r.at0.s)} čv, najavljeno je bilo ${F.plan.h60.thr}+.`;
    if (x.holds) return `<b>Potvrđeno.</b> ${head(r)}`;
    return `<b>Promjena:</b> ${Math.abs(x.ds) > 3 ? `na startu ${x.ds > 0 ? 'jače' : 'slabije'} za ${r0(Math.abs(x.ds))} čv nego što je najavljeno` : x.dd > 30 ? `smjer se promijenio za ${r0(x.dd)}°` : 'popunjavanje se ne razvija kako je najavljeno'}. ${head(r)}`;
  }
  function course1(r) {
    const a = r.advice, to = TO[i8(r.from)]; if (!a) return ''; const n = escH(F.plan.mark.name || 'prva oznaka'); let t;
    if (a.beat) { const s = a.side, d = s ? s.left - s.right : 0; t = Math.abs(d) >= 1 ? `Prva stranica je uz vjetar. Više vjetra je na <b>${d > 0 ? 'lijevoj' : 'desnoj'}</b> strani (oko ${r0(Math.abs(d))} čv razlike).` : 'Prva stranica je uz vjetar, a razlika među stranama je manja od 1 čv: za stranu ova dojava ne daje prednost.'; }
    else if (a.higher) t = `Prema polari broda isplati se voziti <b>oko ${a.best.up}° više</b>, prema ${to}, prvih ${(a.best.part * a.D).toFixed(1).replace('.', ',')} NM: dobitak oko <b>${a.best.gain < 1.5 ? 'minutu' : r0(a.best.gain) + ' min'}</b> do oznake ${n}.`;
    else if (Math.abs(a.best.gain) < 1) t = `<b>Svejedno.</b> Voziš li kurs ili 5° više prema ${to}, razlika do oznake ${n} je po polari broda oko minutu.`;
    else t = `<b>Ne idi više od kursa.</b> Jači vjetar je prema ${to}, ali dodatni put po polari broda ne vraća vrijeme${a.best.gain < -.5 ? ` (5° više = oko ${r0(-a.best.gain) || 1} min sporije)` : ''}.${r.kind === 'puni' ? ' Vjetar ionako dolazi prema tebi.' : ''}`;
    return `<h5>Kako voziti prvu stranicu</h5><p>${t}</p>`;
  }
  const spark = s => { const n = F.res.now, P = s.s.s.filter(x => x[0] >= n - 65 * M && x[0] <= n); if (P.length < 2) return ''; const X = t => 3 + (t - n + 65 * M) / (65 * M) * 58, Y = v => 20 - Math.min(30, v) / 30 * 17; return `<svg viewBox="0 0 64 22" width="64" height="22" aria-hidden="true"><path d="M${P.map(x => X(x[0]).toFixed(1) + ' ' + Y(x[1]).toFixed(1)).join('L')}" style="stroke:${COL[s.state]}"/><circle cx="${X(P[P.length - 1][0])}" cy="${Y(P[P.length - 1][1])}" r="2.6" style="fill:${COL[s.state]}"/></svg>`; };
  // expected wind at the race area: measured until now, then the range and the middle of the models with the correction
  function chart(r) {
    const W = 330, HH = 118, t0 = r.now - 2 * H, t1 = r.curve[r.curve.length - 1].t, past = r.own ? r.own.s.filter(x => x[0] >= t0 && x[0] <= r.now) : [], top = Math.max(12, ...r.curve.map(x => x.hi), ...past.map(x => x[1])) + 2, X = t => 24 + (t - t0) / (t1 - t0) * (W - 32), Y = v => 98 - v / top * 88, p = a => a.map(x => `${X(x[0]).toFixed(1)} ${Y(x[1]).toFixed(1)}`).join('L');
    const tick = []; for (let t = Math.ceil(t0 / H) * H; t <= t1; t += H) tick.push(t);
    return `<svg class="flc" viewBox="0 0 ${W} ${HH}" role="img" aria-label="Vjetar na regatnom polju">${[0, 5, 10, 15, 20, 25, 30].filter(v => v < top).map(v => `<path class="g" d="M24 ${Y(v)}H${W - 8}"/><text x="19" y="${Y(v) + 3}" text-anchor="end">${v}</text>`).join('')}${tick.map(t => `<text x="${X(t)}" y="112" text-anchor="middle">${hm(t)}</text>`).join('')}
      <path class="band" d="M${p(r.curve.map(x => [x.t, x.hi]))}L${p(r.curve.slice().reverse().map(x => [x.t, x.lo]))}Z"/><path class="mid" d="M${p(r.curve.map(x => [x.t, x.s]))}"/>${past.length > 1 ? `<path class="obs" d="M${p(past)}"/>` : ''}
      <path class="now" d="M${X(r.now)} 8V98"/><text x="${X(r.now) - 3}" y="13" text-anchor="end">sada</text><path class="st" d="M${X(F.plan.start)} 8V98"/><text class="st" x="${X(F.plan.start) + 3}" y="13">start</text></svg>
      <div class="dcl"><span class="flk o"></span>izmjereno${r.own ? ` (${escH(r.own.name)})` : ''} <span class="flk m"></span>očekivano, s rasponom modela</div>`;
  }
  function evidence(r) {
    const rows = [...(r.field0 ? [{ ...r.field0, own: true }] : []), ...r.rows].slice(0, 7);
    return `<h5>Što su postaje izmjerile u zadnjih sat vremena</h5><table class="dbt flt"><tr><th>Postaja</th><th>Prije 1 h → sada</th><th></th><th>Stanje</th></tr>${rows.map(x => `<tr${x.own ? ' class="own"' : ''}><td><b>${escH(x.s.name)}</b><small>${x.own ? 'na regatnom polju' : `${r0(x.s.km / 1.852)} NM prema ${N8[i8(x.s.brg)]}`} · ${hm(x.now[0])}</small></td><td>${x.hour ? w1(x.hour) : '–'} → <b>${w1(x.now)}</b></td><td>${spark(x)}</td><td><span class="dcs" style="--c:${x.other ? COL.miran : COL[x.state]}">${x.other && x.state !== 'stigao' ? 'puše iz drugog smjera' : SAY[x.state]}</span>${x.up != null ? `<small>${plus(x.up)} čv</small>` : ''}</td></tr>`).join('')}</table>${r.shade.length ? `<div class="dcl">Ne računam: ${r.shade.map(s => escH(s.name)).slice(0, 6).join(', ')} (zaklonjene, mjere puno manje od vjetra na moru).</div>` : ''}`;
  }
  const trust = r => { const h = F.plan.h30 && F.plan.h60; if (h && h.kind === 'puni' && r.at0.s >= h.thr - .5) { r = { ...r, conf: r.conf === 'slaba' ? 'srednja' : 'dobra', why: [[true, `najavljeni vjetar izmjeren je na samom polju (${r0(r.at0.s)} čv)`], ...r.why.filter(x => !/na samom polju/.test(x[1]))] }; } return `<h5>Koliko vjerovati: <span class="flq q${{ slaba: 'l', srednja: 's', dobra: 'd' }[r.conf]}">${r.conf} pouzdanost</span></h5><ul class="flw">${r.why.map(([ok, t]) => `<li class="${ok ? 'y' : 'n'}">${escH(t)}</li>`).join('')}${r.behind != null && Math.abs(r.behind) >= 2 ? `<li class="n">Na polju je sada ${r0(Math.abs(r.behind))} čv ${r.behind < 0 ? 'manje' : 'više'} nego što modeli kažu; procjena je za to ispravljena</li>` : ''}</ul><details><summary>Kako je ovo pravilo prošlo u probi</summary><div class="note">Tri plutače na otvorenom, tri dana (22.–25. 12. 2026.), ${PROOF.n} provjera. Jačina na startu bila je unutar 3 čv u ${PROOF.h60} % slučajeva sat prije, a u ${PROOF.h30} % pola sata prije. Kad je dojava rekla da se vjetar puni, pogodila je ${PROOF.hit} od ${PROOF.calls} puta. Od ${PROOF.rises} stvarnih porasta najavila je samo ${PROOF.caught}: ako dojave nema, to ne znači da vjetra neće biti.</div></details>`; };
  function timeline(p, t) {
    const S = [[p.first && p.first.now, 'Najavljeno', p.first ? hm(p.first.now) : ''], [p.h60, '1 h prije', hm(p.start - H)], [p.h30, '½ h prije', hm(p.start - H / 2)], [t >= p.start, 'Start', hm(p.start)]];
    return `<div class="flline">${S.map(([ok, a, b]) => `<div class="${ok ? 'on' : ''}"><i></i><b>${a}</b><small>${b}</small></div>`).join('')}</div>`;
  }
  function form() {
    const m = course.marks, s = m[0];
    return `<div class="note">Najavi start i aplikacija će bez rute pratiti modele i postaje sa strane s koje vjetar dolazi. <b>Sat prije starta</b> dobiješ savjet, a <b>pola sata prije</b> potvrdu ili promjenu.</div>
      <div class="row"><label>Regatno polje</label><select id="flWhere">${s ? `<option value="course">${escH(s.name || 'Start staze')} (start staze)</option>` : ''}<option value="map">Sredina karte</option></select></div>
      <div class="row"><label>Start</label><input type="datetime-local" id="flWhen" value="${local(c.raceStart() > Date.now() ? c.raceStart() : Math.ceil(Date.now() / H) * H + H)}"></div>
      <button class="btn primary block" id="flGo">Najavi start</button>`;
  }
  const local = t => new Date(t - new Date(t).getTimezoneOffset() * M).toISOString().slice(0, 16);
  function card() {
    const p = F.plan, t = F.clock(), left = p.start - t, r = F.res, due = p.h30 ? 30 : p.h60 ? 60 : 0;
    const top = `<div class="flh"><b>${escH(p.name)}</b><span>start ${day(p.start)}</span></div>${timeline(p, t)}`;
    if (!r) return `${top}<div class="note">${F.err ? 'Dojava nije uspjela: ' + escH(F.err) : 'Čitam mjerenja i prognozu…'}</div><button class="btn block" id="flStop">Prekini praćenje</button>`;
    if (!r.ok) return `${top}<div class="note">${escH(r.why)}</div><button class="btn block" id="flStop">Prekini praćenje</button>`;
    const body = due ? `<div class="flm"><small>${due === 30 ? 'Pola sata prije starta' : 'Sat prije starta'} · mjerenja do ${hm(Math.max(...r.use.map(s => s.x[0]), 0) || r.now)}</small>${due === 30 ? verdict30(r) : head(r)}</div>${course1(r)}${chart(r)}${evidence(r)}${trust(r)}`
      : `<div class="flm"><small>Zasad, po prognozi (modela: ${r.at.n})</small>Na startu <b>${r0(r.at.lo)}–${r0(r.at.hi)} čv iz ${FULL[i8(r.at.d)]}</b> (${r0(r.at.d)}°).</div><p>Zato pratim postaje prema <b>${TO[i8(r.from)]}</b>: ${r.rows.length ? r.rows.slice(0, 6).map(x => `${escH(x.s.name)} (${r0(x.s.km / 1.852)} NM)`).join(', ') : 'zasad nijedna otvorena postaja s te strane'}${r.own ? `, a na samom polju ${escH(r.own.name)}` : ''}. Promijeni li se smjer u prognozi, mijenjaju se i postaje.</p><div class="note">Savjet stiže u ${hm(p.start - H)}, potvrda u ${hm(p.start - H / 2)}. Aplikacija tada mora biti otvorena na ekranu.</div>`;
    return `${top}${body}<div class="row flb"><button class="btn" id="flMap">${F.shown ? 'Makni s karte' : 'Pokaži na karti'}</button><button class="btn" id="flStop">Prekini praćenje</button></div>`;
  }
  function render() {
    const e = box(); if (!e) return; e.innerHTML = `<div class="fl"><h3>Vjetar za start <small>bez routinga</small></h3>${F.plan ? card() : form()}</div>`;
    const go = e.querySelector('#flGo'), stop = e.querySelector('#flStop'), mp = e.querySelector('#flMap');
    if (go) go.onclick = () => { const w = e.querySelector('#flWhere').value, t = +new Date(e.querySelector('#flWhen').value), m = course.marks, z = map.getCenter(); if (!(t > Date.now())) return c.toast('Start mora biti u budućnosti', 4000); plan(w === 'course' ? { lat: m[0].lat, lon: m[0].lon, name: m[0].name || 'Start', mark: m[1] ? { lat: m[1].lat, lon: m[1].lon, name: m[1].name } : null, start: t } : { lat: z.lat, lon: z.lng, name: 'Regatno polje', mark: null, start: t }); };
    if (stop) stop.onclick = () => { F.plan = F.res = null; hide(); save(); render(); }; if (mp) mp.onclick = () => { if (F.shown) { hide(); render(); } else { F.shown = true; c.closeSheet(); draw(true); } };
  }
  function plan(p, loud = true) { F.plan = p; F.res = null; F.err = ''; save(); render(); return step(loud); }
  const hide = () => { F.shown = false; layer.clearLayers(); layer.remove(); };
  function draw(fit) {
    const r = F.res, p = F.plan; layer.clearLayers(); if (!r || !r.ok) return; layer.addTo(map); const rows = [...(r.field0 ? [{ ...r.field0, own: true }] : []), ...r.rows], z = [p.lat, p.lon], pt = (d, k) => [p.lat + k / 111.2 * Math.cos(d * Math.PI / 180), p.lon + k / (111.2 * Math.cos(p.lat * Math.PI / 180)) * Math.sin(d * Math.PI / 180)];
    // the sector the wind comes from, up to the furthest station that is used
    const far = Math.min(90, Math.max(35, ...r.rows.map(x => x.s.km))) + 6, arc = []; for (let a = -40; a <= 40; a += 5) arc.push(pt(r.from + a, far)); L.polygon([z, ...arc], { pane: 'routes', color: '#ffc93c', weight: 1.2, opacity: .7, fillColor: '#ffc93c', fillOpacity: .1, interactive: false }).addTo(layer);
    const arrow = (d, k) => L.marker(pt(d, k), { pane: 'routes', interactive: false, icon: L.divIcon({ className: 'flar', html: `<svg viewBox="0 0 40 40" style="transform:rotate(${r.from + 180}deg)"><path d="M20 3L33 20H25V37H15V20H7Z"/></svg>`, iconSize: [40, 40] }) }).addTo(layer); if (r.kind === 'puni') [.3, .55].forEach(k => arrow(r.from, far * k));
    L.circle(z, { pane: 'routes', radius: 3700, color: '#fff', weight: 2.5, fillColor: '#3ec7ff', fillOpacity: .25, interactive: false }).addTo(layer);
    if (p.mark) L.polyline([z, [p.mark.lat, p.mark.lon]], { pane: 'routes', color: '#fff', weight: 2, dashArray: '6 6', interactive: false }).addTo(layer);
    const tag = (q, h, C, cl = '') => L.marker(q, { pane: 'routes', interactive: false, icon: L.divIcon({ className: 'fltag ' + cl, html: `<i style="background:${C}"></i><b style="border-color:${C}">${h}</b>`, iconSize: [0, 0] }) }).addTo(layer);
    if (fit) map.fitBounds(L.latLngBounds([z, ...arc, ...rows.map(x => [x.s.lat, x.s.lon])]).pad(.12), { animate: false });
    // names only where they fit: the stations that say something first, the rest as dots; near the right edge the name stands on the left
    const W = map.getSize().x, busy = [], room = (q, w) => { const a = map.latLngToContainerPoint(q); for (const l of a.x + w > W - 8 ? [1, 0] : [0, 1]) { const x = l ? a.x - w - 14 : a.x + 10, R = [x, a.y - 22, x + w, a.y + 22]; if (x > 4 && x + w < W - 4 && !busy.some(b => R[0] < b[2] && R[2] > b[0] && R[1] < b[3] && R[3] > b[1])) { busy.push(R); return l ? 'left' : 'right'; } } return ''; };
    room(z, 190); const O = ['stigao', 'raste', 'slabi', 'miran'];
    for (const x of rows.filter(x => !x.own).sort((a, b) => !!a.other - !!b.other || O.indexOf(a.state) - O.indexOf(b.state))) { const C = x.other ? COL.miran : COL[x.state], q = [x.s.lat, x.s.lon], at = room(q, 150); tag(q, at ? `${escH(x.s.name)}<small>${x.hour ? w1(x.hour) + ' → ' : ''}${w1(x.now)} čv</small>` : '', C, at || 'dot'); }
    const own = map.latLngToContainerPoint(z).x > W - 215 ? ' left' : ''; tag(z, `Regatno polje<small>sada ${N8[i8(r.at0.d)]} ${r0(r.at0.s)} čv${r.kind === 'puni' && r.eta ? ` · ${r.thr}+ do ${h5(r.eta.hi)}` : ` · start ${r0(r.at.lo)}–${r0(r.at.hi)}`}</small>`, '#3ec7ff', 'own' + own);
  }
  const tick = () => { const p = F.plan; if (!p || document.hidden) return; const t = F.clock(), left = p.start - t; if (left < -2 * H) return; const every = left > 3 * H ? 30 * M : left > 70 * M ? 10 * M : 5 * M, due = left <= 60 * M && left > 35 * M && !p.h60 || left <= 30 * M && left > -5 * M && !p.h30; if (due || !F.last || t - F.last >= every) { F.last = t; step(); } };
  if (F.plan) setTimeout(tick, 500); setInterval(tick, M); document.addEventListener('visibilitychange', tick);
  return { render, plan, step, look, F, draw, hide, layer };
}
