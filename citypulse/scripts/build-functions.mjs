// Empaqueta cada Edge Function (main.ts → index.ts) en un único módulo ESM sin
// imports relativos fuera de supabase/functions, para desplegar con la CLI o la API.
import { rolldown } from 'rolldown';
import { readFileSync, writeFileSync } from 'node:fs';

const FUNCTIONS = ['ingest', 'scoring', 'assistant', 'reports', 'api-v1'];
// Dependencias npm no empaquetadas: Deno las importa de npm con la misma versión que el monorepo.
const EXTERNAL = ['zod', '@anthropic-ai/sdk', 'pdf-lib'];
const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;
const isExternal = (id) => EXTERNAL.some((p) => id === p || id.startsWith(`${p}/`));
for (const name of FUNCTIONS) {
  const bundle = await rolldown({ input: `supabase/functions/${name}/main.ts`, platform: 'neutral', logLevel: 'warn', treeshake: { moduleSideEffects: false }, external: isExternal });
  const { output } = await bundle.generate({ format: 'esm', minify: false });
  let code = output[0].code;
  for (const p of EXTERNAL) {
    const esc = p.replace(/[/.]/g, '\\$&');
    code = code.replace(new RegExp(`from "${esc}(/[^"]*)?"`, 'g'), (_m, sub = '') => `from "npm:${p}@${version(p)}${sub}"`);
  }
  const header = `// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.\n// deno-lint-ignore-file\n// @ts-nocheck\n`;
  writeFileSync(`supabase/functions/${name}/index.ts`, header + code);
  console.log(`✓ ${name}: ${(code.length / 1024).toFixed(1)} KB`);
}
