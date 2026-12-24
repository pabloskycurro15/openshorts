/**
 * Prueba de humo de la app de escritorio ya fabricada: la abre, recorre todas las pantallas, encarga un trabajo a un
 * agente desde la Casa 3D y la vuelve a abrir para ver que lo recuerda.
 *   node humo.cjs <ejecutable> <carpeta de capturas> [argumentos…]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

const [exe, shots, ...extra] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-humo-'));
let bad = 0;
// Un equipo sin tarjeta gráfica enseña la lista en lugar de la casa: el navegador lo anota como error.
const sin3D = (e) => /WebGL/.test(e);
const ok = (name, pass, detail = '') => { console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`); if (!pass) bad++; };

async function open() {
  const app = await _electron.launch({ executablePath: exe, args: [...extra, `--user-data-dir=${data}`], timeout: 60_000, env: { ...process.env, JARVIS_PORT: '0' } });
  const errors = [];
  app.process().stderr?.on('data', (d) => { if (/Uncaught|Unhandled|"level":(50|60)/.test(String(d))) errors.push(String(d).slice(0, 300)); });
  const page = await app.firstWindow({ timeout: 60_000 });
  page.on('pageerror', (e) => errors.push(e.message));
  // Sin Ollama en el equipo, /api/ai/local/models responde 502 y la pantalla lo explica.
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/ai/local/models')) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 502/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.getByText('Núcleo en línea').first().waitFor({ timeout: 60_000 });
  return { app, page, errors };
}

(async () => {
  let t = Date.now();
  const a = await open();
  ok('arranca y conecta con el núcleo', true, `${Date.now() - t} ms, ${process.platform} ${process.arch}`);
  const nav = a.page.getByRole('navigation', { name: 'Secciones' }).first().getByRole('button');
  const n = await nav.count();
  ok('están las 19 pantallas', n === 19, String(n));
  for (let i = 0; i < n; i++) {
    const before = a.errors.length;
    const label = (await nav.nth(i).innerText()).trim();
    await nav.nth(i).click();
    await a.page.waitForTimeout(label === 'Casa 3D' ? 3000 : 500);
    const text = await a.page.locator('main').innerText();
    ok(label, a.errors.slice(before).every(sin3D) && text.length > 40 && !/Algo ha fallado|undefined|\[object/.test(text), a.errors.slice(before).join(' | '));
  }
  await a.page.getByRole('button', { name: 'Casa 3D' }).first().click();
  const casa = a.page.locator('#casa');
  const sala = a.page.locator('main').getByRole('button', { name: /PF DESIGN/ }).last();
  await sala.waitFor({ timeout: 30_000 }).catch(async (e) => { await a.page.screenshot({ path: path.join(shots, 'fallo.png') }); throw e; });
  await a.page.waitForTimeout(2500);
  console.log(`  3D: ${await a.page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const x = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'no hay'; })}, casa ${await casa.locator('canvas').count() ? 'dibujada' : 'en lista'}`);
  await a.page.screenshot({ path: path.join(shots, 'casa.png') });
  await sala.click();
  await a.page.getByLabel('Negocio', { exact: true }).fill('Bar de Prueba');
  t = Date.now();
  await a.page.getByRole('button', { name: 'Encargar', exact: true }).click();
  await a.page.getByText(/Hecho\. El resultado/).waitFor({ timeout: 40_000 });
  ok('PF DESIGN hace un encargo real', true, `${Date.now() - t} ms`);
  await a.page.screenshot({ path: path.join(shots, 'encargo.png') });
  await a.app.evaluate(({ app }) => app.quit()).catch(() => undefined);
  await a.app.close().catch(() => undefined);
  ok('sin errores en toda la sesión', a.errors.every(sin3D), a.errors.slice(0, 3).join(' | '));

  const b = await open();
  await b.page.getByRole('button', { name: 'Agentes', exact: true }).first().click();
  await b.page.getByRole('button', { name: 'Agentes PF', exact: true }).or(b.page.getByRole('tab', { name: 'Agentes PF', exact: true })).first().click();
  await b.page.waitForTimeout(1500);
  await b.page.screenshot({ path: path.join(shots, 'reabrir.png') });
  ok('al volver a abrir recuerda lo que pasó', /Bar de Prueba/.test(await b.page.locator('main').innerText()));
  await b.app.evaluate(({ app }) => app.quit()).catch(() => undefined);
  await b.app.close().catch(() => undefined);
  fs.rmSync(data, { recursive: true, force: true });
  console.log(bad ? `${bad} FALLOS` : 'TODO BIEN');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('✗ se ha parado:', e.message); process.exit(1); });
