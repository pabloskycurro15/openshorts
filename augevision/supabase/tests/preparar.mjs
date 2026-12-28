import { bd, esperarCorreo } from "../../scripts/lib/local.mjs";
export default async () => { await esperarCorreo(); await bd.end(); };
