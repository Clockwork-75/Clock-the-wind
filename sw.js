// Clock the Wind service worker: app shell offline + cache-as-you-go map tiles.
const SHELL = 'ctw-shell-v111';
const TILES = 'ctw-tiles-v2';   // v2: old cache may hold CARTO "API key required" tiles
const ASSETS = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/polar.js', 'js/sails.js', 'js/geo.js', 'js/landmask.js', 'js/field.js', 'js/forecast.js',
  'js/db.js', 'js/layers.js', 'js/courses.js', 'js/router.js', 'js/router.worker.js', 'js/grib.worker.js', 'js/bathy.js', 'js/grib.js', 'js/intro.js', 'js/direct.js', 'js/ensemble.js', 'js/boatdata.js', 'js/gps.js', 'js/region.js', 'js/names.js', 'js/debrief.js', 'js/debrieftab.js', 'js/decision.js', 'js/decisiontab.js', 'js/filling.js', 'js/fillingtab.js', 'js/rsh.js', 'img/clockwork-logo.png',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'data/landmask.bin', 'data/coast.json', 'data/names.json', 'data/world.json', 'data/depth.bin.gz', 'data/polar_melges40.csv',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png',
];
// relief pictures (the finest level r10 is kept as it is seen): kept apart from the shell, so a new version does not download them again; the app works without them
const RELIEF = 'ctw-relief-v2', RELIEF_IDX = 'data/relief/index.json';
const fetchRelief = async () => {
  const c = await caches.open(RELIEF), have = new Set((await c.keys()).map(r => new URL(r.url).pathname.split('/data/relief/').pop())), get = async u => { const r = await fetch('data/relief/' + u, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; };
  if (!have.has('index.json')) await c.put(RELIEF_IDX, await get('index.json'));
  for (const [file, L] of await (await get('paket.json')).json()) {   // a few bundles instead of 145 files: GitHub limits the requests from one network
    if (L.every(([n]) => have.has(n + '.webp'))) continue;
    const b = await (await get(file)).blob(); let at = 0;
    for (const [n, size] of L) { if (!have.has(n + '.webp')) await c.put(`data/relief/${n}.webp`, new Response(b.slice(at, at + size, 'image/webp'), { headers: { 'Content-Type': 'image/webp' } })); at += size; }
  }
};
self.addEventListener('message', e => { if (e.data === 'relief') e.waitUntil(fetchRelief().catch(() => {})); });
// The app's own files are taken once per version and then opened from the device: at once, without signal, and without ~40 questions
// to the server at every start (GitHub Pages answers "Rate limit exceeded" to a network that asks too much).
// EVERY change of any of these files needs a new number in SHELL – that is what brings it to the devices.
// './?v=…' goes past copies kept on the way; a half-finished download continues where it stopped.
const OWN = new Set(ASSETS.map(a => new URL(a, self.location).pathname)), FRESH = /\/data\/(fleet|record)\.json$/;
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('predugo čekanje')), ms))]);
const sorry = () => new Response('<!DOCTYPE html><html lang="hr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nema veze</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0b1220;color:#e8eef7;font:17px/1.5 -apple-system,system-ui,sans-serif;text-align:center"><div style="padding:24px;max-width:420px"><b style="font-size:21px">Poslužitelj ne odgovara</b><p>Aplikacija još nije spremljena na ovom uređaju, a mreža trenutačno ne daje odgovor. Pokušaj ponovno ili prijeđi na drugu mrežu.</p><button onclick="location.reload()" style="font:600 17px system-ui;padding:12px 22px;border:0;border-radius:12px;background:#3ec1ff;color:#06101f">Pokušaj ponovno</button></div>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const plain = async r => new Response(await r.blob(), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } });
// first everything in one file (tools/pack_shell.cjs), then what is still missing file by file; every wait has an end and is repeated
const bundle = async c => {
  const r = await within(fetch('ljuska.bin?v=' + SHELL, { cache: 'no-store' }), 20000); if (!r.ok) throw new Error('HTTP ' + r.status);
  const buf = await within(new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), 90000), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  if (h.shell !== SHELL) throw new Error('druga verzija'); let at = 4 + n;
  for (const [a, type, size] of h.files) { await c.put(a, new Response(buf.slice(at, at + size), { headers: { 'Content-Type': type } })); at += size; }
};
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(async c => {
    const missing = async () => { const left = []; for (const a of ASSETS) if (!(await c.match(a))) left.push(a); return left; };
    if ((await missing()).length > 5) for (let i = 0; i < 2; i++) try { await bundle(c); break; } catch { /* again, then one by one */ }
    const left = await missing();
    const one = async a => { const r = await within(fetch(a + '?v=' + SHELL, { cache: 'no-store' }), 20000); if (!r.ok) throw new Error(a + ' HTTP ' + r.status); await c.put(a, await within(plain(r), 60000)); };
    const next = async () => { while (left.length) { const a = left.shift(); try { await one(a); } catch { await one(a); } } };
    await Promise.all([next(), next(), next(), next(), next(), next()]);
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => (k.startsWith('ctw-shell') && k !== SHELL) || (k.startsWith('ctw-tiles') && k !== TILES)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// tiles saved for offline: in one database (js/db.js); thousands of separate files in the cache made every start of the app slower. What an
// earlier version saved in the cache stays there and is read from there
let tdb;
const savedTile = async url => {
  const d = await (tdb || (tdb = new Promise((res, rej) => { const r = indexedDB.open(TILES + '-db', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => res(r.result); r.onerror = () => { tdb = null; rej(r.error); }; })));
  const x = await new Promise((res, rej) => { const q = d.transaction('t').objectStore('t').get(url); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  if (x) return new Response(x.b, { headers: { 'Content-Type': x.type } });
  return await caches.has(TILES) ? (await caches.open(TILES)).match(url) : undefined;
};
const isTile = u => /basemaps\.cartocdn\.com|arcgisonline\.com|openseamap\.org|emodnet-bathymetry\.eu\/wms/.test(u);
const isApi = u => /open-meteo\.com|meteomatics\.com|rainviewer\.com|view\.eumetsat\.int|raw\.githubusercontent\.com/.test(u);   // live radar / lightning: always fresh, never cached
self.addEventListener('fetch', e => {
  const url = e.request.url;
  // forecasts are kept in IndexedDB by the app – never in the cache (each cloud package is ~11 MB; caching every
  // download under its own ?t= address filled the phone's storage and then new forecasts could not be saved)
  if (e.request.method !== 'GET' || isApi(url) || url.includes('/proxy') || /\.ctw(\?|$)|\.grib2?(\?|$)|[?&]t=\d/.test(url)) return;
  if (new URL(url).pathname.includes('/rsh/')) return;   // Clock the RSH is an app of its own, with its own worker
  if (isTile(url)) {
    e.respondWith((async () => {   // slow storage: the network may be quicker; without the network the saved tile is waited for
      const look = savedTile(url).catch(() => undefined), hit = await within(look, 2500).catch(() => undefined); if (hit) return hit;
      try { return await fetch(e.request); } catch (x) { const late = await within(look, 20000).catch(() => undefined); if (late) return late; throw x; }
    })());
    return;
  }
  if (url.includes('/data/relief/')) {
    e.respondWith(caches.open(RELIEF).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // app shell: from the device; anything else of ours: network first. An error of the server (too many requests, outage) never
  // replaces a copy we have – the app must open on the water and in the middle of a race
  // Nothing may wait without end: a silent network (or storage of the device that does not answer) used to leave a black screen
  e.respondWith((async () => {
    const u = new URL(url), own = u.origin === location.origin, nav = e.request.mode === 'navigate' && own;
    let late = false; const mine = own && OWN.has(u.pathname) && !FRESH.test(u.pathname), look = caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true }));
    const hit = await within(look, 3000).catch(() => { late = true; });
    if (hit && mine) return hit;
    // slow storage (just after the device woke the app up): the file is most likely here, so whichever comes first – never only the network
    if (late && mine) try { return await Promise.any([within(look, 45000).then(h => h || Promise.reject()), within(fetch(e.request, { cache: 'no-cache' }), 45000).then(r => r.ok ? r : Promise.reject())]); } catch (x) { return nav ? sorry() : Response.error(); }
    const kept = async () => hit || await within(caches.match(e.request, { ignoreSearch: true }).then(k => k || (nav ? caches.open(SHELL).then(c => c.match('./')) : undefined)), 3000).catch(() => undefined);
    let r; try { r = await within(fetch(e.request, { cache: 'no-cache' }), hit ? 6000 : nav ? 12000 : 60000); } catch (x) { const k = await kept(); if (k) return k; if (nav) return sorry(); throw x; }
    if (r.ok) { if (own) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)).catch(() => {}); } return r; }
    return r.status === 429 || r.status >= 500 ? await kept() || (nav ? sorry() : r) : r;
  })());
});
