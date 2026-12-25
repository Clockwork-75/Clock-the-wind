// Clock the Wind – names and sailing information on the chart: bays, capes, islands, rocks, straits, towns, marinas,
// anchorages, fuel, lights with their character, peaks. Data: OpenStreetMap (tools/build_names.py), shipped with the app, also offline.
const SEA = '#17498c', LAND = '#33291a', F = '-apple-system,system-ui,sans-serif';
const STYLE = { // font, colour, order of importance (smaller first)
  grad: ['700 13px ', LAND, 0], otok: ['700 12px ', '#4a2f12', 1], tjesnac: ['italic 600 12px ', SEA, 2], gradic: ['600 11.5px ', LAND, 3], svjetlo: ['600 9.5px ', '#8b1160', 4], marina: ['600 10.5px ', '#0b5fa8', 5],
  gorivo: ['600 10px ', '#0b5fa8', 6], uvala: ['italic 600 10.5px ', SEA, 7], selo: ['600 10.5px ', LAND, 8], rt: ['600 10px ', '#5b3b16', 9], sidro: ['600 10px ', '#0b5fa8', 10], hrid: ['600 9.5px ', '#7a2a12', 11], vrh: ['600 9.5px ', '#5a4630', 12], zaselak: ['500 9.5px ', LAND, 13],
};
const ISLE = [[15, 7.5], [6, 9], [2, 10], [.7, 11], [.25, 12], [0, 12.5]], BAY = [[4, 9.75], [2, 10.75], [1, 11.5], [0, 12.25]];
const step = (T, v) => T.find(t => v >= t[0])[1];
// the zoom from which each thing is shown
function minZoom(k, km, x) {
  switch (k) {
    case 'grad': return x > 80000 ? 7 : 8;
    case 'gradic': return x > 8000 ? 8.75 : 9.75;
    case 'selo': return x > 1500 ? 10.25 : 11.25;
    case 'zaselak': return 12.5;
    case 'otok': return step(ISLE, km);
    case 'uvala': return step(BAY, km);
    case 'rt': return 11.75;
    case 'tjesnac': return km > 8 ? 9.5 : 11;
    case 'svjetlo': return km >= 15 ? 9 : km >= 8 ? 10.5 : 12;
    case 'marina': return 10.75;
    case 'gorivo': return 11.25;
    case 'sidro': return 12;
    case 'hrid': return 12.75;
    default: return x > 700 ? 10.75 : x > 350 ? 12 : x > 180 ? 13 : 14;   // low hills only close up
  }
}
export async function loadNames() {
  const j = await (await fetch('data/names.json')).json();
  const N = j.p.filter(p => !/^(nacionalni park|park prirode)/i.test(p[1])).map(([k, name, lat, lon, km, x]) => { const kind = j.kinds[k]; return { k: kind, name, lat, lon, km, x, z: minZoom(kind, km, x), o: STYLE[kind][2] }; });
  return N.sort((a, b) => a.o - b.o || a.z - b.z || b.km - a.km || (+b.x || 0) - (+a.x || 0));
}
const dot = (c, x, y, r, fill, line) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = 1.2; c.stroke(); } };
const SYMBOL = {
  grad: (c, x, y) => dot(c, x, y, 3, '#fff', LAND), gradic: (c, x, y) => dot(c, x, y, 2.4, '#fff', LAND), selo: (c, x, y) => dot(c, x, y, 1.8, '#fff', LAND), zaselak: (c, x, y) => dot(c, x, y, 1.2, LAND),
  svjetlo(c, x, y) { c.fillStyle = '#d6188f'; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 9, y - 2, x + 11, y - 11); c.quadraticCurveTo(x + 2, y - 9, x, y); c.stroke(); c.fill(); dot(c, x, y, 2, '#111', '#fff'); },
  hrid(c, x, y) { for (const [w, s] of [[3.4, '#fff'], [1.5, '#111']]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x + 4, y); c.moveTo(x, y - 4); c.lineTo(x, y + 4); c.stroke(); } },
  vrh(c, x, y) { c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 4, y + 3); c.lineTo(x - 4, y + 3); c.closePath(); c.fillStyle = '#6b4a25'; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); c.fill(); },
};
const badge = (t, col) => (c, x, y) => { dot(c, x, y, 7, col, '#fff'); c.font = '700 10px ' + F; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(t, x, y + .5); };
SYMBOL.marina = badge('M', '#0b5fa8'); SYMBOL.sidro = badge('⚓︎', '#3f7fb5'); SYMBOL.gorivo = badge('⛽︎', '#0b5fa8');

// chooses what fits on this screen: nothing overlaps, measurements (free) always win. tiles: the online map already has the towns
export function layoutNames(ctx, map, N, free, tiles) {
  const z = map.getZoom(), size = map.getSize(), b = map.getBounds().pad(.05), s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast(), out = [], G = new Map();
  const hits = (x0, y0, x1, y1, add) => { for (let i = x0 >> 6; i <= x1 >> 6; i++) for (let j = y0 >> 6; j <= y1 >> 6; j++) { const k = i * 4096 + j, L = G.get(k); if (add) L ? L.push(add) : G.set(k, [add]); else if (L && L.some(q => q[0] < x1 && q[2] > x0 && q[1] < y1 && q[3] > y0)) return true; } return false; };
  const cap = Math.round(size.x * size.y / 5200);   // calm picture: at most one name per ~72 × 72 px
  for (const p of N) {
    if (p.z > z || p.lat < s || p.lat > n || p.lon < w || p.lon > e || tiles && (p.k === 'grad' || p.k === 'gradic' || p.k === 'selo')) continue;
    const pt = map.latLngToContainerPoint([p.lat, p.lon]), sym = SYMBOL[p.k], r = p.k === 'marina' || p.k === 'gorivo' || p.k === 'sidro' ? 8 : p.k === 'svjetlo' ? 6 : 4;
    let t = p.name; if (p.k === 'svjetlo') t = z >= 11 ? p.x || p.name : ''; else if (p.k === 'vrh') t = `${p.name} ${p.x}`; else if (r === 8 && z < 11.5) t = '';
    ctx.font = STYLE[p.k][0] + F; const tw = t ? ctx.measureText(t).width : 0, h = 13;
    const at = !sym ? [[0, 0], [0, -11], [0, 11], [0, -22], [0, 22]] : !t ? [[0, 0]] : [[r + 3 + tw / 2, 0], [-r - 3 - tw / 2, 0], [0, -r - 8], [0, r + 8]];
    for (const [dx, dy] of at) {
      const x = pt.x + dx, y = pt.y + dy, x0 = Math.min(x - tw / 2, sym ? pt.x - r : 1e9) - 3, x1 = Math.max(x + tw / 2, sym ? pt.x + r : -1e9) + 3, y0 = Math.min(y - h / 2, sym ? pt.y - r : 1e9) - 1, y1 = Math.max(y + h / 2, sym ? pt.y + r : -1e9) + 1;
      if (x0 < 0 || y0 < 0 || x1 > size.x || y1 > size.y || hits(x0, y0, x1, y1) || !free((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2)) continue;
      const box = [x0, y0, x1, y1]; hits(x0, y0, x1, y1, box); out.push({ p, t, x, y, px: pt.x, py: pt.y, sym, box }); break;
    }
    if (out.length >= cap) break;
  }
  return out;
}
export function paintNames(ctx, L) {
  ctx.lineJoin = 'round';
  for (const o of L) {
    if (o.sym) o.sym(ctx, o.px, o.py); if (!o.t) continue;
    ctx.font = STYLE[o.p.k][0] + F; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.88)'; ctx.strokeText(o.t, o.x, o.y); ctx.fillStyle = STYLE[o.p.k][1]; ctx.fillText(o.t, o.x, o.y);
  }
  ctx.textBaseline = 'alphabetic';
}
