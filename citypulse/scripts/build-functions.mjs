// Empaqueta cada Edge Function (main.ts → index.ts) en un único módulo ESM sin
// imports relativos fuera de supabase/functions, para desplegar con la CLI o la API.
import { rolldown } from 'rolldown';
import { readFileSync, writeFileSync } from 'node:fs';

const FUNCTIONS = ['ingest', 'scoring'];
// zod no se empaqueta: Deno lo importa de npm con la misma versión que el monorepo.
const zodVersion = JSON.parse(readFileSync('node_modules/zod/package.json', 'utf8')).version;
for (const name of FUNCTIONS) {
  const bundle = await rolldown({ input: `supabase/functions/${name}/main.ts`, platform: 'neutral', logLevel: 'warn', treeshake: { moduleSideEffects: false }, external: ['zod'] });
  const { output } = await bundle.generate({ format: 'esm', minify: false });
  const code = output[0].code.replace(/from "zod"/g, `from "npm:zod@${zodVersion}"`);
  const header = `// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.\n// deno-lint-ignore-file\n// @ts-nocheck\n`;
  writeFileSync(`supabase/functions/${name}/index.ts`, header + code);
  console.log(`✓ ${name}: ${(code.length / 1024).toFixed(1)} KB`);
}
