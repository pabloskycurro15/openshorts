import { configDefaults, defineConfig } from "vitest/config";
// Las pruebas de R2 necesitan el almacén de mentira (`npm run test:r2`) y las del captcha, la clave de prueba (`npm run test:captcha`).
export default defineConfig({ test: { globalSetup: "./preparar.mjs", testTimeout: 30000, hookTimeout: 60000, exclude: [...configDefaults.exclude, ...(process.env.R2_LOCAL ? [] : ["r2.test.mjs"]), ...(process.env.CAPTCHA_LOCAL ? [] : ["captcha.test.mjs"])] } });
