// Minimal IndexedDB key/value store (forecasts, routes, settings that are too big for localStorage)
import { DB_NAME, TILE_CACHE } from './region.js';
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', mode);
    const req = fn(t.objectStore('kv'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('zapis u memoriju uređaja je prekinut'));   // memory full: only this event comes, without it the app would wait forever
  });
}
export const kv = {
  get: k => tx('readonly', s => s.get(k)),
  set: (k, v) => tx('readwrite', s => s.put(v, k)),
  del: k => tx('readwrite', s => s.delete(k)),
  keys: () => tx('readonly', s => s.getAllKeys()),
};

// Map tiles saved for offline: one database instead of thousands of files (read by sw.js)
let tdb;
const tiles = () => tdb || (tdb = new Promise((res, rej) => { const r = indexedDB.open(TILE_CACHE + '-db', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => res(r.result); r.onerror = () => { tdb = null; rej(r.error); }; }));
export async function putTiles(list) {   // [[url, ArrayBuffer, type]…]; done only when the whole batch is really written
  const d = await tiles(); return new Promise((res, rej) => { const t = d.transaction('t', 'readwrite'), s = t.objectStore('t'); for (const [u, b, type] of list) s.put({ b, type }, u); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error || new Error('memorija uređaja je puna')); });
}
export async function countTiles() { const d = await tiles(), n = await new Promise((res, rej) => { const q = d.transaction('t').objectStore('t').count(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); return { n, old: 'caches' in window && await caches.has(TILE_CACHE) ? (await (await caches.open(TILE_CACHE)).keys()).length : 0 }; }
// tiles saved by an earlier version: moved in small batches, quietly; a tile leaves the old place only when it is in the new one
export async function moveTiles(ok = () => true) {
  if (!('caches' in window) || !(await caches.has(TILE_CACHE))) return 0;
  const c = await caches.open(TILE_CACHE), ks = await c.keys(); let n = 0;
  for (let i = 0; i < ks.length; i += 40) {
    while (!ok()) await new Promise(r => setTimeout(r, 3000));
    const part = ks.slice(i, i + 40), L = (await Promise.all(part.map(async k => { const r = await c.match(k); return r && [k.url, await r.arrayBuffer(), r.headers.get('Content-Type') || 'image/png']; }))).filter(Boolean);
    await putTiles(L); await Promise.all(part.map(k => c.delete(k))); n += L.length; await new Promise(r => setTimeout(r, 60));
  }
  if (!(await c.keys()).length) await caches.delete(TILE_CACHE); return n;
}
