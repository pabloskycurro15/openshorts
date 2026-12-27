// node tools/preview/shoot.mjs vistas.json  -> PNG en tools/preview/out
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const root = path.dirname(new URL(import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(d) }) }).listen(0);
const views = JSON.parse(fs.readFileSync(process.argv[2])); const [w, h] = (process.argv[3] || '1280x720').split('x').map(Number);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
for (const night of [0, 1]) { const list = views.filter(v => (v.night ? 1 : 0) === night); if (!list.length) continue;
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => { console.log('ERR', e.message); process.exit(1) }); p.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 900)) });
  await p.goto(`http://localhost:${srv.address().port}/viewer.html?night=${night}&studio=${process.argv[5] || 0}&scene=${process.argv[4] || './out/scene.json'}`); await p.waitForFunction('window.ready', null, { timeout: 60000 });
  for (const v of list) { await p.evaluate(v => shot(v.eye, v.at, v.fov), v); await p.screenshot({ path: path.join(root, 'out', v.name + '.png'), timeout: 180000 }); console.log(v.name) } await p.close() }
await b.close(); srv.close();
