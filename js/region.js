// Two apps from one code base: Clock the Wind (Adriatic) and Clock the RSH (Rolex Sydney Hobart, served from /rsh/).
// The page says which one it is (<html data-app="rsh">); everything stored on the device is kept apart.
export const RSH = typeof document !== 'undefined' && document.documentElement.dataset.app === 'rsh';
const key = k => RSH ? k.replace(/^ctw\./, 'rsh.') : k;
export const store = { getItem: k => localStorage.getItem(key(k)), setItem: (k, v) => localStorage.setItem(key(k), v), removeItem: k => localStorage.removeItem(key(k)) };
export const DB_NAME = RSH ? 'clock-the-rsh' : 'clock-the-wind';
export const TILE_CACHE = RSH ? 'rsh-tiles-v1' : 'ctw-tiles-v2';
