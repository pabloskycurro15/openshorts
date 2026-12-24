import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { Platform } from '../control/platform';

/** Carpeta de ensayos, dentro de la propia carpeta autorizada (así las herramientas de archivos llegan a ella). */
export const SANDBOX = '.jarvis-ensayos';
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.venv', 'coverage', SANDBOX]);
const SECRET = /^\.env(\..+)?$|\.(pem|key|p12)$|^id_(rsa|ed25519)/;
const MAX_FILES = 4000;
const MAX_BYTES = 60_000_000;

function files(dir: string, base = dir): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || SECRET.test(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) for (const [k, v] of files(full, base)) out.set(k, v);
    else if (e.isFile()) out.set(path.relative(base, full), createHash('sha1').update(fs.readFileSync(full)).digest('hex'));
    if (out.size > MAX_FILES) throw new Error(`El proyecto tiene más de ${MAX_FILES} archivos`);
  }
  return out;
}
/** Diferencia por líneas, sin librerías: quita el principio y el final iguales y enseña lo del medio. */
function patch(name: string, before: string, after: string): string {
  const a = before.split('\n'); const b = after.split('\n');
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const cut = (l: string[], sign: string) => [...l.slice(0, 60).map((x) => `${sign}${x}`), ...(l.length > 60 ? [`${sign}… y ${l.length - 60} líneas más`] : [])];
  return [`--- ${name} (línea ${s + 1})`, ...cut(a.slice(s, a.length - e), '-'), ...cut(b.slice(s, b.length - e), '+')].join('\n');
}

/**
 * Banco de pruebas del Agente Constructor: trabaja sobre una copia del proyecto, sin dependencias ni
 * archivos de claves. Lo cambiado se revisa como diferencias y solo pasa al original si el usuario lo aprueba.
 */
export function createBuilderTools(d: { resolveWritable: (p: string) => string; platform: Platform }): ToolDefinition[] {
  /** Carpeta de ensayo → [copia, proyecto original], comprobando que de verdad es un ensayo. */
  const open = (p: string): [string, string] => {
    const copy = d.resolveWritable(p);
    const parent = path.dirname(copy);
    if (path.basename(parent) !== SANDBOX) throw new Error('Esa carpeta no es un ensayo creado con builder.copy');
    return [copy, path.dirname(parent)];
  };
  const changes = (copy: string, original: string) => {
    const a = files(original); const b = files(copy);
    return { added: [...b.keys()].filter((k) => !a.has(k)), changed: [...b].filter(([k, h]) => a.has(k) && a.get(k) !== h).map(([k]) => k), removed: [...a.keys()].filter((k) => !b.has(k)) };
  };
  return [
    defineTool({
      name: 'builder.copy', description: 'Crea una copia de ensayo de un proyecto de una carpeta autorizada (sin node_modules, .git ni archivos .env). Trabaja siempre en la copia.',
      parameters: z.object({ path: z.string().min(1).max(1000) }).strict(), permissions: (a) => [`fs.write:${path.join(d.resolveWritable(a.path), SANDBOX)}`], risk: 'medium', sideEffects: true, risks: ['Crea una copia del proyecto en tu disco'], returns: 'Ruta de la copia y número de archivos.',
      execute: ({ path: p }) => {
        const src = d.resolveWritable(p);
        if (!fs.statSync(src).isDirectory()) throw new Error('Indica la carpeta del proyecto');
        const l = [...files(src).keys()];
        if (l.reduce((n, f) => n + fs.statSync(path.join(src, f)).size, 0) > MAX_BYTES) throw new Error('El proyecto es demasiado grande para copiarlo (60 MB)');
        const copy = path.join(src, SANDBOX, `${new Date().toISOString().slice(0, 10)}-${randomBytes(3).toString('hex')}`);
        for (const f of l) { fs.mkdirSync(path.dirname(path.join(copy, f)), { recursive: true }); fs.copyFileSync(path.join(src, f), path.join(copy, f)); }
        return { workspace: copy, files: l.length, note: 'Haz los cambios aquí con fs.* y enséñalos con builder.diff' };
      },
    }),
    defineTool({
      name: 'builder.diff', external: true, description: 'Enseña qué ha cambiado en un ensayo respecto al proyecto original.',
      parameters: z.object({ workspace: z.string().min(1).max(1000) }).strict(), permissions: (a) => [`fs.read:${d.resolveWritable(a.workspace)}`], risk: 'low', sideEffects: false, risks: [], returns: 'Archivos nuevos, cambiados y borrados, con sus diferencias.',
      execute: ({ workspace }) => {
        const [copy, original] = open(workspace);
        const c = changes(copy, original);
        const text = (f: string) => { const b = fs.readFileSync(f); return b.includes(0) || b.length > 300_000 ? null : b.toString('utf8'); };
        return { ...c, patches: [...c.changed, ...c.added].slice(0, 20).map((f) => { const after = text(path.join(copy, f)); const before = c.added.includes(f) ? '' : text(path.join(original, f)); return after === null || before === null ? `--- ${f} (binario o muy grande)` : patch(f, before, after); }) };
      },
    }),
    defineTool({
      name: 'builder.test', external: true, description: 'Ejecuta un script de npm (test, lint, typecheck o build) dentro de un ensayo. Siempre pide confirmación. Usa las dependencias ya instaladas en el proyecto; no instala nada.',
      parameters: z.object({ workspace: z.string().min(1).max(1000), script: z.enum(['test', 'lint', 'typecheck', 'build']) }).strict(), permissions: ['builder.run'], risk: 'high', sideEffects: true, risks: ['Ejecuta el código del proyecto en tu equipo'], returns: 'Código de salida y salida recortada.',
      execute: async ({ workspace, script }) => {
        const [copy, original] = open(workspace);
        const mods = path.join(original, 'node_modules'); const link = path.join(copy, 'node_modules');
        if (fs.existsSync(mods) && !fs.existsSync(link)) fs.symlinkSync(mods, link, 'junction');
        const r = await d.platform.run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', '--silent', script], { cwd: copy, timeoutMs: 180_000, maxBytes: 60_000 });
        return r;
      },
    }),
    defineTool({
      name: 'builder.apply', description: 'Pasa al proyecto original los cambios de un ensayo. Siempre pide confirmación; antes guarda una copia de lo que va a tocar. No borra archivos ni despliega nada.',
      parameters: z.object({ workspace: z.string().min(1).max(1000) }).strict(), permissions: (a) => [`fs.write:${open(a.workspace)[1]}`], risk: 'high', sideEffects: true, risks: ['Cambia los archivos de tu proyecto'], returns: 'Archivos aplicados y dónde está la copia anterior.',
      execute: ({ workspace }) => {
        const [copy, original] = open(workspace);
        const c = changes(copy, original);
        const backup = path.join(original, SANDBOX, `antes-${path.basename(copy)}`);
        for (const f of c.changed) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(path.join(original, f), path.join(backup, f)); }
        for (const f of [...c.changed, ...c.added]) { fs.mkdirSync(path.dirname(path.join(original, f)), { recursive: true }); fs.copyFileSync(path.join(copy, f), path.join(original, f)); }
        return { applied: [...c.changed, ...c.added], notDeleted: c.removed, backup: c.changed.length ? backup : null };
      },
    }),
  ] as ToolDefinition[];
}
