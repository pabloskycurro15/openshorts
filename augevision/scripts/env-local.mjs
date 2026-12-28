// Escribe los .env.local de las dos apps a partir del Supabase local en marcha.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const e = JSON.parse(execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
writeFileSync("apps/profesionales/.env.local", `SUPABASE_URL=${e.API_URL}\nSUPABASE_PUBLISHABLE_KEY=${e.PUBLISHABLE_KEY}\nURL_PUBLICA=http://localhost:3000\n`);
writeFileSync("apps/pacientes/.env.local", `EXPO_PUBLIC_SUPABASE_URL=${e.API_URL}\nEXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${e.PUBLISHABLE_KEY}\n`);
console.log("Listo: apps/profesionales/.env.local y apps/pacientes/.env.local");
