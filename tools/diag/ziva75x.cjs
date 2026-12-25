// cold start as on the iPad: the browser is killed (also while it is saving the forecast) and started again with everything it had stored
const V99 = 'e54c35a8604d80e638f8c30eacdd7597cc477f6a';
const pw = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
setTimeout(() => { console.log('STR VRIJEME ISTEKLO'); process.exit(1); }, 235000);
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp' };
const OPT = { viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'Europe/Zagreb' };
const killAll = dir => { const l = execSync('ps -eo pid,args').toString().split('\n').filter(x => x.includes(dir) && !x.includes('ps -eo')); for (const x of l) try { process.kill(+x.trim().split(/\s+/)[0], 'SIGKILL'); } catch (e) {} return l.length; };
const tree = pid => { const all = execSync('ps -eo pid,ppid').toString().trim().split('\n').slice(1).map(l => l.trim().split(/\s+/)); const s = new Set([String(pid)]); for (let i = 0; i < 6; i++) for (const [p, q] of all) if (s.has(q)) s.add(p); return [...s]; };
(async () => {
  execSync('git fetch -q --depth 1 origin ' + V99); execSync(`git worktree add -q --detach /tmp/v99 ${V99}`); let port = 8300;
  const flow = async (name, plan) => { const P = port++, dir = `/tmp/prof_${P}`; let root = '/tmp/v99';
    http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, path.normalize(p)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(P);
    for (const [label, r, stay, save] of plan) { root = r; const before = new Set(execSync('ps -eo pid').toString().split('\n').map(x => x.trim())); const c = await pw.webkit.launchPersistentContext(dir, OPT); const g = c.pages()[0] || await c.newPage(), e = [], t = Date.now(); g.on('pageerror', x => e.push(x.message.slice(0, 80))); g.on('crash', () => e.push('SRUŠILO SE')); const at = {};
      try { await g.goto(`http://localhost:${P}/`, { waitUntil: 'commit', timeout: 45000 }); at.stranica = Date.now() - t; await g.waitForFunction(() => window.ctw, null, { timeout: 45000 }); at.program = Date.now() - t; await g.waitForFunction(() => ctw.state.set, null, { timeout: 45000 }); at.prognoza = Date.now() - t; at.slika = await g.evaluate(() => Math.round((performance.getEntriesByType('paint')[0] || {}).startTime || -1)); } catch (x) { at.PAD = x.message.slice(0, 60); }
      await g.waitForTimeout(stay); if (save) { g.evaluate(() => { ctw.fn.loadCloud(null, null, true); }).catch(() => {}); await new Promise(z => setTimeout(z, save)); }
      const du = execSync(`du -sm ${dir} | cut -f1`).toString().trim(); console.log('STR', name, '|', label, '|', JSON.stringify(at), '| pohrana', du, 'MB', JSON.stringify([...new Set(e)].slice(0, 3)));
      // killed like by the system: every process this start brought
      const mine = execSync('ps -eo pid,args').toString().split('\n').filter(x => /[Ww]eb[Kk]it|MiniBrowser|pw_run/.test(x) && x.includes(dir)).map(x => +x.trim().split(/\s+/)[0]); for (const p of mine) for (const q of tree(p)) try { process.kill(+q, 'SIGKILL'); } catch (e) {} await c.close().catch(() => {}); await new Promise(z => setTimeout(z, 500)); } };
  await Promise.all([flow('A', [['v99 prvo', '/tmp/v99', 25000], ['v99 nakon gašenja', '/tmp/v99', 1000, 5000], ['v99 nakon gašenja usred spremanja', '/tmp/v99', 6000], ['v103 stiže', '.', 15000], ['v103 2.', '.', 1000, 5000], ['v103 nakon gašenja usred spremanja', '.', 3000], ['v103 4.', '.', 3000]]),
    flow('B', [['v103 prvo', '.', 25000], ['v103 2.', '.', 500, 3500], ['v103 3.', '.', 500, 6000], ['v103 4.', '.', 500, 8000], ['v103 5.', '.', 1000], ['v103 6.', '.', 1000]])].map(p => p.catch(e => console.log('STR PAD', e.message.slice(0, 200)))));
  process.exit(0);
})();
