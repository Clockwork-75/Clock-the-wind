// how much memory does the page take on an iPad (WebKit), version by version: first opening, reopening with a stored forecast, a second package while the first is on the map
const VERS = { '7.4.4': '7476f18455002de92c5e3c6a4265c9f46cef5baa', '7.5X prva': 'e54c35a8604d80e638f8c30eacdd7597cc477f6a', '7.5X sada': 'f144384b0feed844c59e001b576a5c6722ac52ce' };
const pw = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
setTimeout(() => { console.log('STR VRIJEME ISTEKLO'); process.exit(1); }, 230000);
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp' };
const kids = pid => { const all = execSync('ps -eo pid,ppid,rss,comm').toString().trim().split('\n').slice(1).map(l => l.trim().split(/\s+/)); const set = new Set([String(pid)]); for (let i = 0; i < 6; i++) for (const p of all) if (set.has(p[1])) set.add(p[0]); return all.filter(p => set.has(p[0])); };
(async () => {
  execSync('git fetch -q --depth 1 origin ' + Object.values(VERS).join(' ')); let port = 8300;
  for (const [n, sha] of Object.entries(VERS)) { execSync(`git worktree add -q --detach /tmp/v_${sha} ${sha}`); }
  await Promise.all(Object.entries(VERS).map(async ([n, sha]) => { try {
    const P = port++; http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join('/tmp/v_' + sha, path.normalize(p)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(P);
    const srv = await pw.webkit.launchServer(), b = await pw.webkit.connect(srv.wsEndpoint()), c = await b.newContext({ viewport: { width: 1376, height: 1032 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'Europe/Zagreb' });
    let peak = 0, now = 0; const iv = setInterval(() => { try { now = Math.max(0, ...kids(srv.process().pid).filter(p => /Web/.test(p[3]) && !/Network|GPU/.test(p[3])).map(p => +p[2] / 1024)); peak = Math.max(peak, now); } catch (e) {} }, 700);
    const rep = async (k, g) => { console.log('STR', n, '|', k, '| najviše', Math.round(peak), 'MB, sada', Math.round(now), 'MB |', JSON.stringify(await g.evaluate(() => ({ modela: window.ctw && ctw.state.set && ctw.state.set.models.length, poljaMB: window.ctw && ctw.state.set ? Math.round(Object.values(ctw.state.set.fields).reduce((s, f) => s + Object.values(f.vars || {}).reduce((a, v) => a + (v && v.byteLength || 0), 0), 0) / 1e6) : 0, platnaMB: Math.round([...document.querySelectorAll('canvas')].reduce((s, x) => s + x.width * x.height * 4, 0) / 1e6) })).catch(e => e.message.slice(0, 100)))); peak = 0; };
    let g = await c.newPage(); g.on('crash', () => console.log('STR', n, 'STRANICA SE SRUŠILA')); await g.goto(`http://localhost:${P}/`); await g.waitForTimeout(48000); await rep('prvo otvaranje', g);
    await g.close(); await new Promise(r => setTimeout(r, 1500)); peak = 0; g = await c.newPage(); g.on('crash', () => console.log('STR', n, 'STRANICA SE SRUŠILA')); await g.goto(`http://localhost:${P}/`); await g.waitForTimeout(16000); await rep('ponovno otvaranje', g);
    await g.evaluate(() => { ctw.map.setView([43.6, 15.9], 8, { animate: false }); }); await g.waitForTimeout(6000); await g.evaluate(() => { ctw.map.setView([43.2, 16.6], 9.5, { animate: false }); }); await g.waitForTimeout(6000); await rep('približavanje karte', g);
    await g.evaluate(() => ctw.fn.loadCloud(null, null, true)).catch(e => console.log('STR', n, 'paket', e.message.slice(0, 120))); await g.waitForTimeout(4000); await rep('novi paket preko starog', g); clearInterval(iv);
  } catch (e) { console.log('STR', n, 'PAD', e.message.slice(0, 200)); } }));
  process.exit(0);
})();
