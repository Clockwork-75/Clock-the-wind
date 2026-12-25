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
        S.obs = AC.stationObs(o.places, o.series, last, S.fleet.length ? S.fleet : [{ lat: -34.2, lon: 151.3 }]);   // before the start: the first miles of the course
      }
    } catch (e) { S.err = 'Mjerenja trenutačno nisu dostupna.'; }
    S.busy = false; judge(); if (open()) render();
    if (!state.set && (S.wait = (S.wait || 0) + 1) < 40) setTimeout(update, 3000);   // the forecast is still loading
  }
  function judge() {
    S.rank = AC.rank({ ...S.hours, ...S.own }, now(), S.win); const f = state.set && state.set.fields[state.modelId];
    const was = S.rank12 && S.rank12.list[0]; S.rank12 = S.win === 12 ? S.rank : AC.rank({ ...S.hours, ...S.own }, now(), 12); if (A.changed && S.rank12.list[0] && (!was || was.id !== S.rank12.list[0].id)) A.changed();
    S.near = f && S.obs ? AC.nowAt(f, S.obs, S.t) : []; S.adv = AC.advice(S.rank12, state.modelId, S.near); banner();
  }
  // ---------- the warning on the map ----------
  function text(a) {
    const o = a.off, now_ = o ? `${escH(o.name)}: izmjereno <b>${Math.round(o.tws)} kn ${wd(o.twd)}</b>, ${name(state.modelId)} daje ${Math.round(o.s)} kn ${wd(o.dir)}.` : '';
    if (a.kind === 'switch') return `<b>Stvarnosti je bliži ${name(a.best.id)}</b><small>${a.best.s && a.cur.s ? `Zadnjih 12 h na postajama griješi ${a.best.s.err.toFixed(1)} kn, a ${name(a.cur.id)} na karti ${a.cur.s.err.toFixed(1)} kn. ` : ''}${now_}</small>`;
    return `<b>${name(state.modelId)} sada ne pogađa stvarni vjetar</b><small>${now_}${a.best ? ` Bliži je ${name(a.best.id)}.` : ''}</small>`;
  }
  let box = null;
  function banner() {
    if (!box) { box = document.createElement('div'); box.id = 'accWarn'; box.className = 'glass hidden'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const a = S.adv, on = settings.accWarn !== false && a && settings.accHide !== a.key; box.classList.toggle('hidden', !on); if (!on) return; box.classList.toggle('jako', a.level === 'jako');
    box.innerHTML = `<div class="t">⚠ <div>${text(a)}</div><button class="x" aria-label="Ukloni upozorenje">×</button></div><div class="b">${a.best && state.set && state.set.fields[a.best.id] ? `<button data-go>Prikaži ${name(a.best.id)}</button>` : ''}<button data-more>Točnost</button></div>`;
    box.querySelector('.x').onclick = () => { settings.accHide = a.key; saveSettings(); banner(); };
    const g = box.querySelector('[data-go]'); if (g) g.onclick = () => A.selectModel(a.best.id); box.querySelector('[data-more]').onclick = () => A.openSheet('acc');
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
    h += `<div class="row"><label>Upozorenje na karti kad model promašuje</label><input type="checkbox" data-warn ${settings.accWarn !== false ? 'checked' : ''}></div>
      ${settings.accWarn !== false && S.adv && settings.accHide === S.adv.key ? '<button class="btn block" data-back>Vrati uklonjeno upozorenje</button>' : ''}
      <button class="btn block" data-upd ${S.busy ? 'disabled' : ''}>${S.busy ? 'Uspoređujem…' : 'Osvježi usporedbu'}</button>
      <div class="note">${S.t ? `Usporedba do ${fmtTime(S.t)}. ` : ''}Tracker ne šalje izmjeren vjetar, nego položaj, brzinu i kurs, pa se vjetar s brodova prosuđuje preko njihovih polara. Provjereno na utrci 2025.: velik promašaj (krivi smjer, front koji kasni) flota pouzdano otkrije, a dva slična modela ne može razlučiti, zato odlučuju postaje. Najtočniji zadnjih sati ne mora biti najtočniji i sutra. MOJA nije u poretku jer se sama namješta prema mjerenjima.</div>`;
    e.innerHTML = h; e.scrollTop = top; const q = (s, f) => e.querySelectorAll(s).forEach(f);
    q('[data-win]', x => x.onclick = () => { S.win = settings.accWin = +x.dataset.win; saveSettings(); judge(); render(); }); q('[data-go]', x => x.onclick = () => { if (state.set && state.set.fields[x.dataset.go]) A.selectModel(x.dataset.go); });
    e.querySelector('[data-warn]').onchange = x => { settings.accWarn = x.target.checked; delete settings.accHide; saveSettings(); banner(); render(); };
    const k = e.querySelector('[data-back]'); if (k) k.onclick = () => { delete settings.accHide; saveSettings(); banner(); render(); }; e.querySelector('[data-upd]').onclick = () => { update(); render(); };
  }
  setInterval(() => { if (!document.hidden) update(); }, 10 * 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden && (!S.t || now() - S.t > 80 * 60000)) update(); });
  setTimeout(update, 2500);
  return { S, render, update, modelChanged: () => { judge(); if (open()) render(); }, best: () => { const R = S.rank12; return R && R.n >= 3 && R.list.length && state.set && state.set.fields[R.list[0].id] ? R.list[0].id : null; } };
}
