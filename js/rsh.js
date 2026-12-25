// Clock the RSH – what differs from the Adriatic app: area, models, places, the course and the race itself.
// No browser code here: tools/rsh/build_package.mjs uses the same lists.
export const BBOX = { s: -45, n: -32.5, w: 145.5, e: 154.5 };
export const WIDE = { s: -50, n: -28, w: 138, e: 164 };     // the coarse global models: a wider view (fronts and lows on their way)
export const START = Date.UTC(2026, 11, 26, 2, 0);          // 13:00 AEDT
export const RECORD_H = 33 + 15 / 60 + 24 / 3600;           // 1 d 9 h 15 min 24 s (LDV Comanche, 2017)
export const RACE_ID = 199;
export const FEED = 'https://feeds.cycaracing.com/v2/races/';
export const OBS = 'https://raw.githubusercontent.com/Clockwork-75/Clock-the-wind/obs-rsh/obs.json';
export const SIMS = 'https://raw.githubusercontent.com/Clockwork-75/Clock-the-wind/rsh-flota/fleet.json';   // the whole fleet by every model, calculated after each forecast (tools/rsh/fleet_sim.mjs)
export const MODEL_INFO = [
  { src: 'ecmwf', id: 'dir_ecmwf', name: 'ECMWF', res: '9 km · ECMWF', color: '#e040fb', note: 'ECMWF IFS HRES u punoj rezoluciji (9 km), 9 dana – najbolji globalni model' },
  { src: 'ukmo', id: 'dir_ukmo', name: 'UKMO', res: '10 km · Met Office', color: '#ff1744', note: 'UK Met Office Unified Model (10 km) – isti model na kojem australski BOM gradi svoj ACCESS, ~7 dana' },
  { src: 'icon', id: 'dir_icon', name: 'ICON', res: '13 km · DWD', color: '#ffffff', note: 'DWD ICON Global, izvorna mreža 13 km, 7,5 dana' },
  { src: 'gfs', id: 'dir_gfs', name: 'GFS', res: '13 km · NOAA', color: '#ffee00', note: 'NOAA GFS 13 km (udari i tlak 25 km), 9 dana' },
  { src: 'gem', id: 'dir_gem', name: 'GEM', res: '15 km · Kanada', color: '#ff9100', note: 'Environment Canada GDPS 15 km' },
  { src: 'arpege', id: 'dir_arpege', name: 'ARPEGE', res: '25 km · Météo-France', color: '#ff80ab', note: 'Météo-France ARPEGE World, ~4 dana, šire područje', wide: true },
  { src: 'aifs', id: 'dir_aifs', name: 'AIFS', res: '25 km · ECMWF AI', color: '#9e9e9e', note: 'ECMWF-ov model umjetne inteligencije, 6-satni koraci, šire područje', wide: true },
];
export const PLACES = [
  ['Newcastle', -32.93, 151.78, 7], ['Sydney', -33.87, 151.21, 5], ['Sydney Heads', -33.832, 151.295, 11], ['Botany Bay', -34.0, 151.2, 9], ['Wollongong', -34.42, 150.9, 7], ['Kiama', -34.67, 150.85, 9],
  ['Jervis Bay', -35.05, 150.74, 7], ['Ulladulla', -35.36, 150.48, 8], ['Batemans Bay', -35.71, 150.18, 7], ['Montague Is.', -36.25, 150.23, 8], ['Bermagui', -36.43, 150.07, 9], ['Merimbula', -36.89, 149.91, 9],
  ['Eden', -37.07, 149.91, 7], ['Green Cape', -37.26, 150.05, 9], ['Gabo Is.', -37.57, 149.91, 8], ['Mallacoota', -37.56, 149.75, 10], ['Lakes Entrance', -37.88, 147.98, 8], ['Wilsons Promontory', -39.03, 146.38, 8],
  ['Flinders Is.', -40.0, 148.05, 7], ['Cape Barren Is.', -40.4, 148.2, 9], ['Eddystone Point', -41.0, 148.35, 9], ['St Helens', -41.32, 148.25, 8], ['Bicheno', -41.87, 148.3, 8], ['Freycinet', -42.2, 148.3, 9], ['Schouten Is.', -42.32, 148.27, 10],
  ['Maria Is.', -42.65, 148.08, 8], ['Tasman Is.', -43.24, 148.0, 7], ['Port Arthur', -43.15, 147.85, 10], ['Storm Bay', -43.15, 147.55, 9], ['Iron Pot', -43.06, 147.417, 11], ['Bruny Is.', -43.3, 147.3, 9], ['Hobart', -42.88, 147.33, 5], ['Canberra', -35.28, 149.13, 6],
].map(([name, lat, lon, z]) => ({ name, lat, lon, z }));
// Sailing Instructions 2026, 14.2 and 15: S = the mark is left to starboard, P = to port
const X = { lat: -33.8295, lon: 151.2803 };
const off = (a, brg, nm) => ({ lat: +(a.lat + nm * Math.cos(brg * Math.PI / 180) / 60).toFixed(5), lon: +(a.lon + nm * Math.sin(brg * Math.PI / 180) / 60 / Math.cos(a.lat * Math.PI / 180)).toFixed(5) });
const V = off(X, 0, 0.2), Z = off(V, 115, 1.2), Y = off(X, 115, 1.2), W = off(X, 123, 1.3);
const rest = [
  { name: 'Tasman Island', lat: -43.25, lon: 148.0, side: 'S' },
  { name: 'Iron Pot', lat: -43.05833, lon: 147.41667, side: 'S' },
  { name: 'John Garrow Light', lat: -42.91333, lon: 147.36667, side: 'P' },
  { name: 'Cilj – Hobart, Battery Point', lat: -42.88667, lon: 147.34167 },
];
const line = (n, lat, lon, a, b) => ({ name: `Startna linija ${n}`, start: START, marks: [{ name: `Start – linija ${n}`, lat, lon }, { name: a[0], ...a[1], side: 'S' }, { name: b[0], ...b[1], side: 'S' }, ...rest.map(m => ({ ...m }))] });
export const REGATTAS = [{ id: 'rsh', name: 'Rolex Sydney Hobart 2026', org: 'CYCA · 628 NM', start: START, stages: [
  line(1, -33.8487, 151.2632, ['Oznaka V (žuta)', V], ['Oznaka Z (žuta)', Z]),
  line(2, -33.8511, 151.2603, ['Oznaka V (žuta)', V], ['Oznaka Y (bijela)', Y]),
  line(3, -33.8537, 151.2575, ['Oznaka X (bijela)', X], ['Oznaka Y (bijela)', Y]),
  line(4, -33.8562, 151.2540, ['Oznaka X (bijela)', X], ['Oznaka W (žuta)', W]),
] }];
// distance to go along the course (NM): the same rule for the real boats and for our routes, so they can be compared
const R = 3440.065, D = Math.PI / 180;
export const nm = (a, b, c, d) => { const x = Math.sin((c - a) * D / 2) ** 2 + Math.cos(a * D) * Math.cos(c * D) * Math.sin((d - b) * D / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const T = rest, L1 = nm(T[0].lat, T[0].lon, T[1].lat, T[1].lon), L2 = nm(T[1].lat, T[1].lon, T[2].lat, T[2].lon), L3 = nm(T[2].lat, T[2].lon, T[3].lat, T[3].lon);
export function toGo(lat, lon) {
  if (lat < -42.6 && lon < 147.93) {                         // Storm Bay and the Derwent
    if (lat < -43.055) return nm(lat, lon, T[1].lat, T[1].lon) + L2 + L3;
    if (lat < -42.913) return nm(lat, lon, T[2].lat, T[2].lon) + L3;
    return nm(lat, lon, T[3].lat, T[3].lon);
  }
  return nm(lat, lon, T[0].lat, T[0].lon) + L1 + L2 + L3;
}
// the marks still ahead of a boat at this position
export function marksAhead(lat, lon) {
  const m = rest.map(x => ({ ...x }));
  if (lat < -42.6 && lon < 147.93) return lat < -43.055 ? m.slice(1) : lat < -42.913 ? m.slice(2) : m.slice(3);
  if (lat < -43.2 && lon < 148.0) return m.slice(1);
  return m;
}
