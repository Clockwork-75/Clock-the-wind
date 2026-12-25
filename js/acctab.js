// Clock the RSH – the „Točnost” panel: which forecast is closest to reality (stations + the fleet's own movement), and the
// warning on the map when the model you are looking at is not the one to trust. Loaded only by the RSH app.
import * as AC from './accuracy.js';
import * as RC from './race.js';
import * as RH from './rsh.js';
import { Polar } from './polar.js';
const H = 3600000, ACC = RH.OBS.replace('obs.json', 'acc.json');
export function initAcc(A) {
  const { state, settings, saveSettings, fmtTime, modelById, mcol, escH } = A, race = RC.RACES[199], now = () => Date.now();
  const S = { hours: {}, made: 0, own: {}, rank: null, near: [], adv: null, win: settings.accWin || 12, busy: false, snaps: new Map(), at: null, err: '' };
  const el = () => document.querySelector('#tab-acc'), open = () => el() && el().classList.contains('on') && !document.querySelector('#sheet').classList.contains('hidden');
  const name = id => (modelById(id) || { name: id }).name, dot = id => `<span class="dot" style="background:${mcol(id)}"></span>`, dirs = ['S', 'SI', 'I', 'JI', 'J', 'JZ', 'Z', 'SZ'], wd = d => dirs[Math.round(((d % 360) + 360) % 360 / 45) % 8];
  const pol = new Map(); const polar = e => { if (!pol.size) for (const b of A.boats()) if (b.builtin && b.entry) pol.set(b.entry, new Polar(b.src, b.name)); return pol.get(e); };
  async function boatsAt(t) {
    if (t <= race.start + H / 2) return []; const k = RC.snapOf(t); if (!S.snaps.has(k)) S.snaps.set(k, await RC.loadStatus(race, t)); return [...S.snaps.get(k).boats.values()].map(b => ({ ...b, pol: polar(b.e) }));
  }
  const alive = b => b.lat != null && !b.fin && !b.ret;
  // the hours come from the cloud (acc.json, every half hour); what is newer is calculated here from the forecast on the device
  async function update() {
    if (S.busy) return; S.busy = true; S.err = '';
    try { const j = await (await fetch(ACC + '?t=' + Math.floor(now() / 300000), { cache: 'no-cache' })).json(); if (j && j.hours) { S.hours = j.hours; S.made = j.made; } } catch { S.err = 'Zadnji izračun iz oblaka nije dostupan.'; }
    try {
      await A.loadObs(true); const o = state.obs, set = state.set;
      if (o && o.series && set) {
        const f = {}; for (const m of RH.MODEL_INFO) if (set.fields[m.id]) f[m.id] = set.fields[m.id];
        const last = Math.floor((now() - 10 * 60000) / H) * H; S.own = {};
        for (let t = last; t > last - 4 * H; t -= H) { if (S.hours[t] && S.made > t + 50 * 60000) continue; let b = []; try { b = await boatsAt(t); } catch { /* the tracker is silent: stations only */ } const r = AC.scoreHour(f, AC.stationObs(o.places, o.series, t, b.filter(alive)), b, set.fields.marine, t); if (Object.keys(r).length) S.own[t] = r; }
        S.t = last; let b = []; try { b = await boatsAt(last); } catch { /* – */ } S.fleet = b.filter(alive);
        where(o, f, set.fields.marine, last);
        S.obs = AC.stationObs(o.places, o.series, last, S.fleet.length ? S.fleet : [{ lat: -34.2, lon: 151.3 }]);   // before the start: the first miles of the course
      }
    } catch (e) { S.err = 'Mjerenja trenutačno nisu dostupna.'; }
    S.busy = false; judge(); if (open()) render();
    if (!state.set && (S.wait = (S.wait || 0) + 1) < 40) setTimeout(update, 3000);   // the forecast is still loading
  }
  // every stretch of the course by itself: measured now, two hours ago, and the model closest to it in the last three hours
  function where(o, f, marine, last) {
    const t = now(); S.changes = AC.windChanges(o.places, o.series, t).map(c => { const w = state.set.fields[state.modelId]; const m = w ? [c.from.t, c.to.t].map(x => AC.nowAt(w, [{ lat: c.lat, lon: c.lon, tws: 0, twd: 0, d: 0 }], x)[0]) : []; const i = AC.REGIONS.findIndex(r => r[0] === c.region), at = AC.REGIONS.map((r, k) => S.fleet.some(x => AC.inReg(r, x.lat)) ? k : -1).filter(k => k >= 0), lead = at.length ? Math.max(...at) : 0; return { ...c, m, near: at.length ? at.includes(i) || i === lead + 1 : i <= 1 }; });   // where the boats are and the stretch ahead of the leader
    S.where = AC.REGIONS.map(r => {
      const a = AC.regionWind(o.places, o.series, r, last), b = AC.regionWind(o.places, o.series, r, last - 2 * H), hrs = {}, P = o.places.filter(p => AC.inReg(r, p.lat));
      for (let h = last; h > last - 3 * H; h -= H) { const k = S.snaps.get(RC.snapOf(h)), B = k ? [...k.boats.values()].filter(x => x.lat != null && AC.inReg(r, x.lat)).map(x => ({ ...x, pol: polar(x.e) })) : [], q = AC.scoreHour(f, AC.stationObs(P, o.series, h, null), B, marine, h, [1, 6]); if (Object.keys(q).length) hrs[h] = q; }
      const R = AC.rank(hrs, last, 3, 3); return { name: r[0], a, b, best: R.n >= 2 && R.list.length ? R.close : [], boats: S.fleet.filter(x => AC.inReg(r, x.lat)).length };
    });
  }
  function judge() {
    S.rank = AC.rank({ ...S.hours, ...S.own }, now(), S.win); const f = state.set && state.set.fields[state.modelId];
    const was = S.rank12 && S.rank12.list[0]; S.rank12 = S.win === 12 ? S.rank : AC.rank({ ...S.hours, ...S.own }, now(), 12); if (A.changed && S.rank12.list[0] && (!was || was.id !== S.rank12.list[0].id)) A.changed();
    S.near = f && S.obs ? AC.nowAt(f, S.obs, S.t) : []; 
    // the notice „now the most accurate is …”: the last eight hours, the newest count most, so that it follows a change of weather
    const { id: h, R: Q } = AC.holder(settings.accBest, { ...S.hours, ...S.own }, now()); S.now = Q;
    S.adv = AC.advice(S.rank12, state.modelId, S.near);
    // one voice: of two practically equal models every notice names the same one
    const H1 = S.rank12.list.find(r => r.id === h); if (S.adv && S.adv.kind === 'switch' && H1 && H1.gap < 0.6) S.adv = h === state.modelId ? null : { ...S.adv, best: H1, key: `switch:${state.modelId}:${h}` };
    if (h && h !== settings.accBest && (S.t || Object.keys(S.own).length)) { settings.accPrev = settings.accBest || null; settings.accBest = h; settings.accSince = now(); saveSettings(); }
    banner();
  }
  // ---------- the warning on the map ----------
  function text(a) {
    const o = a.off, now_ = o ? `${escH(o.name)}: izmjereno <b>${Math.round(o.tws)} kn ${wd(o.twd)}</b>, ${name(state.modelId)} daje ${Math.round(o.s)} kn ${wd(o.dir)}.` : '';
    if (a.kind === 'switch') return `<b>Stvarnosti je bliži ${name(a.best.id)}</b><small>${a.best.s && a.cur.s ? `Zadnjih 12 h na postajama griješi ${a.best.s.err.toFixed(1)} kn, a ${name(a.cur.id)} na karti ${a.cur.s.err.toFixed(1)} kn. ` : ''}${now_}</small>`;
    return `<b>${name(state.modelId)} sada ne pogađa stvarni vjetar</b><small>${now_}${a.best ? ` Bliži je ${name(a.best.id)}.` : ''}</small>`;
  }
  const kt = w => `${Math.round(w.tws)} kn ${w.twd == null ? '' : wd(w.twd)}`;
  function changeText(c) {
    const head = c.kind === 'smjer' ? 'Vjetar je okrenuo' : c.kind === 'jače' ? 'Vjetar je naglo ojačao' : 'Vjetar je naglo oslabio', [x, y] = c.m || []; let m = '';
    if (x && y) { const ok = c.kind === 'smjer' ? Math.abs(((y.dir - c.to.twd + 540) % 360) - 180) <= 35 : Math.abs(y.s - c.to.tws) <= 7; m = ` ${name(state.modelId)} za sada daje ${Math.round(y.s)} kn ${wd(y.dir)}${ok ? ', dakle to je predvidio' : ', dakle to nema'}.`; }
    return `<b>${head}: ${escH(c.region)}</b><small>${escH(c.name)} ${fmtTime(c.from.t).split(' ')[2]} ${kt(c.from)} → ${fmtTime(c.to.t).split(' ')[2]} <b>${kt(c.to)}</b>.${m}</small>`;
  }
  // everything worth telling now, the most urgent first; each notice has a key, so × removes that one and the next change shows again
  function notices() {
    const N = [], t = now(), b = settings.accBest, r = S.now && S.now.list.find(x => x.id === b), can = id => id !== state.modelId && state.set && state.set.fields[id];
    for (const c of (S.changes || []).slice().sort((x, y) => y.size - x.size)) if (c.big && c.near && t - c.to.t < 90 * 60000) N.push({ key: `wind:${c.region}:${c.kind}:${Math.floor(c.to.t / (3 * H))}`, level: 'jako', html: changeText(c) });
    if (b && r && t - settings.accSince < 6 * H) { const tie = S.now.list.filter(i => i.id !== b && Math.abs(i.x - r.x) < 0.4).map(i => i.id); N.push({ key: `best:${b}:${settings.accSince}`, html: `<b>Sada je najtočniji ${name(b)}${settings.accPrev ? ` <span style="font-weight:400">(prije ${name(settings.accPrev)})</span>` : ''}</b><small>${r.s ? `Na postajama griješi ${r.s.err.toFixed(1)} kn. ` : ''}${tie.length ? `Podjednako dobar: ${tie.slice(0, 2).map(name).join(', ')}. ` : ''}Od ${fmtTime(settings.accSince)}.</small>`, go: can(b) ? b : null }); }
    const a = S.adv; if (a && !(a.kind === 'switch' && N.some(n => n.go === a.best.id && !hidden(n.key)))) N.push({ key: a.key, level: a.level, html: text(a), go: a.best && can(a.best.id) ? a.best.id : null });
    return N;
  }
  const hidden = k => (settings.accGone || []).includes(k);
  let box = null;
  function banner() {
    if (!box) { box = document.createElement('div'); box.id = 'accWarn'; box.className = 'glass hidden'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    S.notes = notices(); const L = settings.accWarn === false ? [] : S.notes.filter(n => !hidden(n.key)).slice(0, 2); box.classList.toggle('hidden', !L.length); if (!L.length) return; box.classList.toggle('jako', L.some(n => n.level === 'jako'));
    const go = L.find(n => n.go); box.innerHTML = L.map((n, i) => `<div class="t"><span>${n.level === 'jako' ? '⚠' : '◉'}</span><div>${n.html}</div><button class="x" data-x="${i}" aria-label="Ukloni obavijest">×</button></div>`).join('') + `<div class="b">${go ? `<button data-go>Prikaži ${name(go.go)}</button>` : ''}<button data-more>Točnost</button></div>`;
    box.querySelectorAll('.x').forEach(x => x.onclick = () => { settings.accGone = [...(settings.accGone || []), L[+x.dataset.x].key].slice(-40); saveSettings(); banner(); if (open()) render(); });
    const g = box.querySelector('[data-go]'); if (g) g.onclick = () => A.selectModel(go.go); box.querySelector('[data-more]').onclick = () => A.openSheet('acc');
  }
  // ---------- the panel ----------
  const fitTxt = f => f < 0.9 ? 'dobro' : f < 1.5 ? 'srednje' : 'slabo', sgn = (v, n = 1) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(n);
  function render() {
    const e = el(); if (!e) return; const R = S.rank, L = R ? R.list : [], b = L[0], top = e.scrollTop, fl = L.some(r => r.b), cur = L.find(r => r.id === state.modelId);
    let h = `<div class="seg small">${[[3, 'Zadnja 3 h'], [12, '12 h'], [48, '48 h'], [240, 'Sve']].map(([k, t]) => `<button data-win="${k}" class="${S.win === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    if (!b) h += `<div class="note">${S.busy ? 'Uspoređujem prognoze sa stvarnošću…' : S.err || 'Još nema dovoljno mjerenja za to razdoblje.'}</div>`;
    else {
      const two = R.close.length > 1;
      h += `<div class="ideal real">${dot(b.id)}<div><b>${two ? `Najbliži stvarnosti: ${R.close.slice(0, 3).map(name).join(', ')}` : `Najbliži stvarnosti: ${name(b.id)}`}</b><br><small>${R.n < 3 ? 'Tek ' + R.n + ' h usporedbe, sud još nije pouzdan.' : two ? 'Razlika među njima je premala da bi jedan bio sigurno bolji.' : 'Jasno ispred ostalih u ovom razdoblju.'}</small></div></div>
        ${b.id !== state.modelId && state.set && state.set.fields[b.id] ? `<button class="btn block" data-go="${b.id}">Prikaži ${name(b.id)} na karti</button>` : ''}
        <table class="cmp"><tr><th>#</th><th style="text-align:left">Model</th><th>Greška</th><th>Jačina</th><th>Smjer</th>${fl ? '<th>Flota</th>' : ''}</tr>
        ${L.map((r, i) => `<tr data-go="${r.id}" class="${r.id === state.modelId ? 'sel' : ''}"><td>${i + 1}</td><td style="text-align:left">${dot(r.id)}${name(r.id)}</td><td class="${i ? '' : 'best'}">${r.s ? r.s.err.toFixed(1) + ' kn' : '–'}</td><td>${r.s ? sgn(r.s.bias) + ' kn' : '–'}</td><td>${r.s && r.s.dir != null ? sgn(r.s.dir, 0) + '°' : '–'}</td>${fl ? `<td>${r.b ? fitTxt(r.b.fit) + (r.b.ratio ? `<br><small>${Math.abs(r.b.ratio - 1) < 0.03 ? 'brzina točna' : Math.round(Math.abs(r.b.ratio - 1) * 100) + ' % ' + (r.b.ratio > 1 ? 'brži' : 'sporiji')}</small>` : '') : '–'}</td>` : ''}</tr>`).join('')}</table>
        <div class="note"><b>Greška</b> = prosječna razlika prognoze i izmjerenog vjetra na postajama (jačina i smjer zajedno). <b>Jačina</b>: + znači da model daje previše vjetra. <b>Smjer</b>: + znači da je u modelu zakrenut udesno.${fl ? ' <b>Flota</b> = odgovara li kretanje brodova vjetru tog modela i koliko su brži ili sporiji nego što bi po njemu trebali biti.' : ' Od starta se dodaje i stupac <b>Flota</b>.'}</div>`;
      if (S.near.length) h += `<h3>${S.fleet && S.fleet.length ? 'Sada najbliže floti' : 'Sada uz početak staze'}</h3><table class="cmp"><tr><th style="text-align:left">Mjesto</th><th>Izmjereno</th><th>${name(state.modelId)}</th></tr>${S.near.map(o => `<tr><td style="text-align:left;white-space:normal">${escH(o.name)}</td><td>${Math.round(o.tws)} kn ${o.tws >= 1 ? wd(o.twd) : ''}</td><td style="${o.err >= Math.max(9, 0.6 * o.tws) ? 'color:var(--bad)' : ''}">${Math.round(o.s)} kn ${wd(o.dir)}</td></tr>`).join('')}</table>`;
    }
    if (S.where && S.where.some(w => w.a)) h += `<h3>Što se gdje događa</h3><table class="cmp"><tr><th style="text-align:left">Dio staze</th><th>Prije 2 h</th><th>Sada</th><th>Najbliži</th></tr>${S.where.filter(w => w.a).map(w => `<tr><td style="text-align:left;white-space:normal">${w.name}${w.boats ? `<br><small>${w.boats} brodova</small>` : ''}</td><td>${w.b ? kt(w.b) : '–'}</td><td><b>${kt(w.a)}</b></td><td style="white-space:normal">${w.best.length ? w.best.length > 3 ? 'podjednaki' : w.best.map(i => dot(i) + name(i)).join('<br>') : '–'}</td></tr>`).join('')}</table><div class="note">Prosjek postaja na tom dijelu obale i otocima. Najbliži = model koji je ondje najmanje griješio zadnja 3 sata.</div>${(S.changes || []).length ? `<h3>Promjene vjetra zadnja 2 sata</h3>${S.changes.map(c => `<div class="note" style="margin:6px 0">${changeText(c)}</div>`).join('')}` : ''}`;
    h += `<div class="row"><label>Obavijesti na karti (najtočnija prognoza, promjena vjetra)</label><input type="checkbox" data-warn ${settings.accWarn !== false ? 'checked' : ''}></div>
      ${settings.accWarn !== false && (S.notes || []).some(n => hidden(n.key)) ? '<button class="btn block" data-back>Vrati uklonjene obavijesti</button>' : ''}
      <button class="btn block" data-upd ${S.busy ? 'disabled' : ''}>${S.busy ? 'Uspoređujem…' : 'Osvježi usporedbu'}</button>
      <div class="note">${S.t ? `Usporedba do ${fmtTime(S.t)}. ` : ''}Tracker ne šalje izmjeren vjetar, nego položaj, brzinu i kurs, pa se vjetar s brodova prosuđuje preko njihovih polara. Provjereno na utrci 2025.: velik promašaj (krivi smjer, front koji kasni) flota pouzdano otkrije, a dva slična modela ne može razlučiti, zato odlučuju postaje. Najtočniji zadnjih sati ne mora biti najtočniji i sutra. MOJA nije u poretku jer se sama namješta prema mjerenjima.</div>`;
    e.innerHTML = h; e.scrollTop = top; const q = (s, f) => e.querySelectorAll(s).forEach(f);
    q('[data-win]', x => x.onclick = () => { S.win = settings.accWin = +x.dataset.win; saveSettings(); judge(); render(); }); q('[data-go]', x => x.onclick = () => { if (state.set && state.set.fields[x.dataset.go]) A.selectModel(x.dataset.go); });
    e.querySelector('[data-warn]').onchange = x => { settings.accWarn = x.target.checked; settings.accGone = []; saveSettings(); banner(); render(); };
    const k = e.querySelector('[data-back]'); if (k) k.onclick = () => { settings.accGone = []; saveSettings(); banner(); render(); }; e.querySelector('[data-upd]').onclick = () => { update(); render(); };
  }
  setInterval(() => { if (!document.hidden) update(); }, 10 * 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden && (!S.t || now() - S.t > 80 * 60000)) update(); });
  setTimeout(update, 2500);
  return { S, render, update, modelChanged: () => { judge(); if (open()) render(); }, best: () => { const R = S.rank12; return R && R.n >= 3 && R.list.length && state.set && state.set.fields[R.list[0].id] ? R.list[0].id : null; } };
}
