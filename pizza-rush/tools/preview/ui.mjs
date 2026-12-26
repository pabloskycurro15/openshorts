// node tools/preview/ui.mjs pc [pantalla...] -> PNG con la escena 3D y la interfaz encima; avisa de textos cortados
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const root = path.dirname(new URL(import.meta.url).pathname), out = path.join(root, 'out');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(d) }) }).listen(0);
const base = `http://localhost:${srv.address().port}`, device = process.argv[2] || 'pc', only = process.argv.slice(3);
const names = only.length ? only : JSON.parse(fs.readFileSync(path.join(out, `ui_${device}.json`)));
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const F = (n, f, w) => `@font-face{font-family:${n};src:url(/node_modules/@fontsource/${f}.woff2);font-weight:${w}}`;
const css = F('Lucky', 'luckiest-guy/files/luckiest-guy-latin-400-normal', 400) + [500, 700, 900].map(w => F('Mont', `montserrat/files/montserrat-latin-${w}-normal`, w)).join('');
async function one(name) {
  const id = `ui_${device}_${name}`, v = JSON.parse(fs.readFileSync(path.join(out, id + '.json'))).view, [w, h] = v.size;
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`${base}/viewer.html?night=${v.night ? 1 : 0}&scene=./out/${id}.json`); await p.waitForFunction('window.ready', null, { timeout: 120000 });
  await p.evaluate(v => shot(v.eye, v.at, v.fov), v); const bg = (await p.screenshot({ timeout: 120000 })).toString('base64');
  await p.setContent(`<meta charset=utf-8><base href="${base}/"><style>${css}body{margin:0;background:url(data:image/png;base64,${bg})}</style>` + fs.readFileSync(path.join(out, id + '.html'), 'utf8'));
  await p.evaluate(() => document.fonts.ready);
  const cut = await p.evaluate(() => [...document.querySelectorAll('.t')].filter(t => { const s = t.firstChild; return s.offsetHeight > t.offsetHeight * 1.12 + 2 || s.offsetWidth > t.offsetWidth + 2 }).map(t => `${t.parentNode.dataset.n}: «${t.textContent.slice(0, 50)}» ${t.firstChild.offsetHeight}>${t.offsetHeight}`));
  await p.screenshot({ path: path.join(out, id + '.png') }); console.log(name, cut.length ? '\n   CORTADO ' + cut.join('\n   CORTADO ') : 'ok'); await p.close();
}
await Promise.all([0, 1, 2].map(async k => { for (let i = k; i < names.length; i += 3) await one(names[i]) }));
await b.close(); srv.close();
