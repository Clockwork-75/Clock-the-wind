// Diagnostic: DWD open data new layout – the ICON-EU / ICON-D2 paths in content.log, and one file's GRIB grid
import { execSync } from 'node:child_process'; import fs from 'node:fs';
const log = await fetch('https://opendata.dwd.de/weather/nwp/content.log.bz2').then(r => r.arrayBuffer());
fs.writeFileSync('/tmp/c.bz2', Buffer.from(log));
const sh = c => execSync(c, { maxBuffer: 1e9 }).toString();
for (const m of ['icon-eu', 'icon-d2']) {
  console.log(`\n== ${m}: obrasci putanja (bez datuma/koraka)`);
  console.log(sh(`bzcat /tmp/c.bz2 | grep "^./v1/m/${m}/p/" | cut -d'|' -f1 | sed -E 's#/r/[^/]+/#/r/RUN/#; s#PT[0-9]+H[0-9]+M#PTxxx#' | sort | uniq -c | grep -E "/(U_10M|V_10M|VMAX_10M|PMSL|RELHUM_2M|T_2M|TOT_PREC|CAPE_ML)/" | head -30`));
  console.log(sh(`bzcat /tmp/c.bz2 | grep "^./v1/m/${m}/p/U_10M/" | cut -d'|' -f1 | sed -E 's#.*/r/([^/]+)/.*#\\1#' | sort | uniq -c | tail -6`));
  console.log(sh(`bzcat /tmp/c.bz2 | grep "^./v1/m/${m}/p/U_10M/" | sort | tail -3`));
}
// one file: GRIB2 section 3 grid template
const one = sh(`bzcat /tmp/c.bz2 | grep "^./v1/m/icon-eu/p/U_10M/" | grep PT012H | sort | tail -1`).split('|')[0].replace('./', 'https://opendata.dwd.de/weather/nwp/');
console.log('\nprimjer:', one);
const b = Buffer.from(await fetch(one).then(r => r.arrayBuffer()));
console.log('veličina', b.length, 'početak', b.slice(0, 4).toString('latin1'), 'bz2?', b[0] === 0x42 && b[1] === 0x5a);
if (b.slice(0, 4).toString('latin1') === 'GRIB') {
  let o = 16; while (o < b.length - 4) { const len = b.readUInt32BE(o), sec = b[o + 4]; if (sec === 3) { console.log('sekcija 3: broj točaka', b.readUInt32BE(o + 6), 'predložak mreže 3.' + b.readUInt16BE(o + 12)); if (b.readUInt16BE(o + 12) === 0) { console.log('Ni', b.readUInt32BE(o + 30), 'Nj', b.readUInt32BE(o + 34), 'lat1', b.readInt32BE(o + 46) / 1e6, 'lon1', b.readInt32BE(o + 50) / 1e6, 'lat2', b.readInt32BE(o + 55) / 1e6, 'lon2', b.readInt32BE(o + 59) / 1e6); } }
    if (sec === 5) console.log('sekcija 5: predložak pakiranja 5.' + b.readUInt16BE(o + 9));
    if (sec === 4) console.log('sekcija 4: predložak 4.' + b.readUInt16BE(o + 7), 'param', b[o + 9], b[o + 10]);
    o += len; if (b.slice(o, o + 4).toString('latin1') === '7777') break; }
}
