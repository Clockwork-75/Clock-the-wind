// Clock the RSH – the fleet by AIS (Open Waters AIS, open to web pages without a key): only while the official tracker has no positions yet.
import { toGo } from './rsh.js';
const URL_ = 'https://ais.openwaters.io/v1/vessels?bbox=-33.89,151.21,-33.79,151.34';      // Sydney Harbour from the CYCA to the Heads
export const CREDIT = 'AIS – <a href="https://openwaters.io/ais/" target="_blank" rel="noopener">Open Waters AIS</a>, aisstream.io, AISHub';
// MMSI → race entry, matched by name and length on 25 Dec 2026
const MMSI = { 203249183: 19244, 228352900: 18998, 368307410: 19002, 378111824: 18914, 503003480: 19360, 503006670: 19256, 503011250: 18971, 503014880: 18954, 503018010: 18999, 503020810: 18903, 503021150: 18993, 503026050: 18931, 503026070: 18901, 503027040: 19307, 503027070: 19021, 503036970: 18994, 503046540: 19282, 503055470: 19335, 503055800: 19044, 503061310: 19253, 503061510: 18907, 503062880: 19280, 503073900: 18938, 503076230: 19339, 503078160: 18947, 503080410: 19043, 503082310: 19000, 503089100: 18910, 503089560: 18900, 503093780: 19248, 503097760: 19298, 503098600: 19024, 503107670: 19350, 503113190: 19300, 503115370: 18906, 503118290: 18894, 503121110: 19290, 503122330: 19380, 503122740: 19281, 503138470: 19308, 503154490: 19001, 503156940: 18898, 503160120: 19009, 503180620: 19299, 503193930: 18918, 503204210: 19313, 503205920: 19293, 503243500: 18905, 503392600: 18935, 503405200: 18966, 503414900: 18917, 503437400: 18902, 503444200: 18932, 503517900: 18945, 503541800: 18912, 503580500: 19234, 503580600: 19310, 503669500: 18988, 503757400: 18969, 512005110: 18899, 512010010: 18895 };
// other names the boats may transmit
const ALSO = { 'Tribeca Loyal': ['TRIBECALOYAL', 'COMANCHE', 'ANDOOCOMANCHE', 'MASTERLOCKCOMANCHE'], 'URM Group': ['URM'], 'PRCM Employment Hero Xanthus': ['XANTHUS', 'EMPLOYMENTHEROXANTHUS'], 'Cadence & Co Odin': ['ODIN'], 'Hutchies Yeah Baby': ['YEAHBABY'], 'Making Waves – Kayle': ['KAYLE', 'MAKINGWAVES'],
  'Roaring Forty': ['ROARING40'], 'Flying Fish Arctos': ['ARCTOS'], "She's the Culprit": ['THECULPRIT', 'CULPRIT'], 'GWM Pennant Hills': ['PENNANTHILLS'], 'Employment Hero Alliance': ['ALLIANCE'], 'Kraken Sails Toecutter': ['TOECUTTER'], 'PhillipCapital Faster Forward': ['FASTERFORWARD'], 'OrderXpress Mondo': ['MONDO'], 'BCI Origami': ['ORIGAMI'], 'Love & War': ['LOVEANDWAR'] };
const N = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// GeoJSON of vessels → our boats: a known MMSI, otherwise the exact name and a length that fits
export function parseAis(j, fleet, now, maxAge = 20 * 60000) {
  const by = new Map(), out = new Map(), num = v => Number.isFinite(v) ? v : null;
  for (const b of fleet) if (b.entry) for (const n of [N(b.name), ...(ALSO[b.name] || [])]) by.set(n, b);
  const known = new Set(Object.values(MMSI)), ours = new Map(fleet.map(b => [b.entry, b]));
  for (const f of j && j.features || []) {
    const p = f.properties || {}, c = f.geometry && f.geometry.coordinates, t = Date.parse(p.seen || ''); if (!c || !(now - t < maxAge)) continue;
    let b = ours.get(MMSI[p.mmsi]); if (!b) { b = by.get(N(p.name)); if (!b || known.has(b.entry) || p.length > 0 && b.loa && Math.abs(p.length - b.loa) > Math.max(3, .25 * b.loa)) continue; }
    const q = out.get(b.entry); if (q && q.ais >= t) continue;
    out.set(b.entry, { e: b.entry, lh: null, irc: null, div: '', st: '', ret: false, fin: false, lat: c[1], lon: c[0], sog: num(p.sog), cog: num(p.cog) ?? num(p.heading), dtg: toGo(c[1], c[0]), ais: Math.min(t, now) });
  }
  return out;
}
// day = true: where each boat was last heard in the past 24 hours (a look before the race day)
export async function loadAis(fleet, now, day = false) { const r = await fetch(URL_ + (day ? '' : '&max_age=20m')); if (!r.ok) throw new Error('AIS ' + r.status); return parseAis(await r.json(), fleet, now, day ? 24 * 3600000 : undefined); }
