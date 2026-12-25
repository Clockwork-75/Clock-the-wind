// The whole app in one compressed file (ljuska.bin): one request instead of 40. GitHub limits or stalls a network that asks too much,
// and a new version was then never complete on the device. Written at publishing, not kept in git. Usage: node tools/pack_shell.cjs [folder]
// Content (gzip): length of the header (uint32), header { shell, files: [[path, type, bytes], …] }, the files one after another.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), D = process.argv[2] || '.';
const T = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', csv: 'text/csv' };
const sw = fs.readFileSync(path.join(D, 'sw.js'), 'utf8'), shell = /const SHELL = '([^']+)'/.exec(sw)[1], list = eval(/const ASSETS = (\[[\s\S]*?\]);/.exec(sw)[1]);
const bufs = list.map(a => fs.readFileSync(path.join(D, a === './' ? 'index.html' : a)));
const head = Buffer.from(JSON.stringify({ shell, files: list.map((a, i) => [a, T[(a === './' ? 'x.html' : a).split('.').pop()] || 'application/octet-stream', bufs[i].length]) })), n = Buffer.alloc(4); n.writeUInt32LE(head.length);
const out = zlib.gzipSync(Buffer.concat([n, head, ...bufs]), { level: 9 }); fs.writeFileSync(path.join(D, 'ljuska.bin'), out); console.log(D, shell, list.length, 'datoteka,', (out.length / 1e6).toFixed(2), 'MB');
