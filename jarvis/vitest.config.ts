import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// SQLite integrado de Node 22 avisa de que es experimental; en Node 24/Electron ya es estable.
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --disable-warning=ExperimentalWarning`.trim();

// Las copias cifradas y PowerShell en frío superan los 5 s por defecto en equipos lentos.
const testTimeout = 20_000;

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'core', testTimeout, include: ['packages/*/test/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'desktop', testTimeout, include: ['apps/desktop/test/**/*.test.ts'], environment: 'node' } },
      {
        plugins: [react()],
        test: { name: 'web', testTimeout, include: ['apps/web/test/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['apps/web/test/setup.ts'] },
      },
    ],
  },
});
