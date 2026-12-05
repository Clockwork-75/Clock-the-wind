// Diagnostic: what DWD open data (ICON-EU / ICON-D2) and Météo-France (ARPEGE) publish right now
for (const u of ['https://opendata.dwd.de/weather/nwp/icon-eu/grib/', 'https://opendata.dwd.de/weather/nwp/icon-eu/grib/00/', 'https://opendata.dwd.de/weather/nwp/icon-eu/grib/00/u_10m/', 'https://opendata.dwd.de/weather/nwp/icon-d2/grib/00/u_10m/', 'https://opendata.dwd.de/weather/nwp/']) {
  try {
    const r = await fetch(u); const t = await r.text();
    const names = [...t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(n => n !== '../');
    console.log(`\n== ${u} HTTP ${r.status}, ${names.length} stavki`); console.log(names.slice(0, 6).join('\n')); if (names.length > 6) console.log('…\n' + names.slice(-4).join('\n'));
    const dates = [...t.matchAll(/(\d{2}-\w{3}-\d{4} \d{2}:\d{2})/g)].map(m => m[1]); if (dates.length) console.log('datumi:', dates[0], '…', dates[dates.length - 1]);
  } catch (e) { console.log(u, 'GREŠKA', e.message); }
}
const ymd = d => d.toISOString().slice(0, 10), hh = d => d.toISOString().slice(11, 13);
const now = Date.now(), H = 3600000;
for (let k = 0; k < 4; k++) {
  const run = new Date(Math.floor((now - 3 * H) / (6 * H)) * 6 * H - k * 6 * H);
  const base = `https://files.data.gouv.fr/meteofrance-pnt/pnt/${ymd(run)}T${hh(run)}:00:00Z/arpege/01/SP1/`;
  const res = [];
  for (const p of ['000H012H', '013H024H', '025H036H', '037H048H', '049H060H', '061H072H', '073H084H', '085H096H', '097H102H']) {
    const u = `${base}arpege__01__SP1__${p}__${ymd(run)}T${hh(run)}:00:00Z.grib2`;
    const r = await fetch(u, { method: 'HEAD' }).catch(() => null); res.push(`${p}:${r ? r.status : 'x'}`);
  }
  console.log(`ARPEGE ${ymd(run)} ${hh(run)}z`, res.join(' '));
}
