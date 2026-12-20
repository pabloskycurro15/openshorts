// Empaqueta cada Edge Function (main.ts → index.ts) en un único módulo ESM sin
// imports relativos fuera de supabase/functions, para desplegar con la CLI o la API.
import { rolldown } from 'rolldown';
import { writeFileSync } from 'node:fs';

const FUNCTIONS = ['ingest'];
for (const name of FUNCTIONS) {
  const bundle = await rolldown({ input: `supabase/functions/${name}/main.ts`, platform: 'neutral', logLevel: 'warn', treeshake: { moduleSideEffects: false } });
  const { output } = await bundle.generate({ format: 'esm', minify: false });
  const code = output[0].code;
  const header = `// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.\n// deno-lint-ignore-file\n// @ts-nocheck\n`;
  writeFileSync(`supabase/functions/${name}/index.ts`, header + code);
  console.log(`✓ ${name}: ${(code.length / 1024).toFixed(1)} KB`);
}
