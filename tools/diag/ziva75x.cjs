// GitHub Pages answering "Rate limit exceeded" (429) to everything: does the installed app still open? WebKit = iPhone and iPad
const pw = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
setTimeout(() => { console.log('VRIJEME ISTEKLO'); process.exit(1); }, 100000);
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp' }, st = {};
const serve = port => http.createServer((q, r) => { const s = st[port]; s.n++; if (s.no) { r.writeHead(429, { 'Content-Type': 'text/html' }); return r.end('<h1>Rate limit exceeded</h1>'); }
  let p = q.url.split('?')[0].replace('/Clock-the-wind/', '/'); if (p.endsWith('/')) p += 'index.html'; const f = path.join('.', path.normalize(p)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': T[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); fs.createReadStream(f).pipe(r); }).listen(port);
(async () => {
  let port = 8200; await Promise.all([['webkit', '', 'Jadran'], ['webkit', 'rsh/', 'RSH'], ['chromium', '', 'Jadran'], ['chromium', 'rsh/', 'RSH']].map(async ([e, p, name]) => {
    const P = port++, L = `http://localhost:${P}/Clock-the-wind/${p}`, id = e + ' ' + name; st[P] = { n: 0 }; serve(P);
    try { const b = await pw[e].launch(process.env.CHROME && e === 'chromium' ? { executablePath: process.env.CHROME } : {}), c = await b.newContext({ viewport: { width: 1180, height: 820 } });
      const look = async (what, w) => { st[P].n = 0; const g = await c.newPage(); const r = await g.goto(L); await g.waitForTimeout(w); console.log(id, '|', what, '| odgovor', r && r.status(), '| zahtjeva', st[P].n, JSON.stringify(await g.evaluate(async () => ({ aplikacija: !!(window.ctw && document.querySelector('.leaflet-container')), odbijeno: /Rate limit/.test(document.body.innerText), radnik: !!navigator.serviceWorker.controller })))); await g.close(); };
      await look('prvo', 12000); await look('drugo', 5000); st[P].no = true; await look('GitHub odbija 429', 5000); await look('GitHub odbija 429, još jednom', 5000); await b.close();
    } catch (x) { console.log(id, 'PAD', x.message.slice(0, 200)); }
  })); process.exit(0);
})();
