import type { Principal, TaskDivision } from '@jarvis/shared';
import { divisionOf } from './definitions';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const HOME = [
  /\b(lista de la compra|la compra|las compras|supermercado|despensa|nevera|congelador)\b/,
  /\b(receta|recetas|menu|menus|comida|comidas|cena|cenas|cenar|desayuno|desayunos|merienda|cocina|cocinar|ingredientes)\b/,
  /\b(en casa|la casa|de casa|mi casa|hogar|domestic[oa]s?|habitacion|habitaciones|salon|dormitorio|bano|garaje|jardin|terraza)\b/,
  /\b(limpiar|limpieza|barrer|fregar|aspirar|planchar|colada|lavadora|lavavajillas|secadora|frigorifico|caldera|grifo|persiana|aire acondicionado|electrodomestic[oa]s?|averia|averias|fontanero|electricista)\b/,
  /\b(familia|familiar|familiares|mi (hij[oa]|mujer|marido|pareja|madre|padre)|mis (hij[oa]s|padres)|los ninos|cumpleanos|extraescolares|colegio)\b/,
  /\b(luz|luces|lampara|bombilla|termostato|calefaccion|sensor|sensores|home assistant|homekit|cerradura|domotica)\b/,
  /\b(gastos? (de casa|domesticos?|del hogar|familiares)|recibos?|factura (de la luz|del agua|del gas|de internet)|la hipoteca|el alquiler)\b/,
];
const PF = [
  /\b(cliente|clientes|prospectos?|empresa|empresas|empresarial|pf|agencia|negocio|negocios|comercial|ventas|marketing|campana|propuesta comercial|presupuesto para)\b/,
  /\b(codigo|programa(r|me)|script|github|netlify|repositorio|despliegue|bug|pagina web|la web|aplicacion|automatiza(r|cion)?)\b/,
  /\b(citypulse|openshorts|oportunidad(es)?|mercado|competencia|informe de|estudio de|facturacion|proyecto)\b/,
];
const score = (m: string, list: RegExp[]) => list.filter((r) => r.test(m)).length;

/** ¿Para JARVIS PF, para JARVIS HOME o para los dos? Reglas locales: decidirlo no gasta IA. «general» = no está claro. */
export function classifyDivision(message: string): TaskDivision {
  const m = norm(message);
  const explicitHome = /\bjarvis home\b/.test(m);
  const explicitPf = /\b(jarvis pf|pf digital|pf business)\b/.test(m);
  if (explicitHome !== explicitPf) return explicitHome ? 'home' : 'pf';
  const home = score(m, HOME);
  const pf = score(m, PF);
  if (home && pf) return home >= pf * 3 ? 'home' : pf >= home * 3 ? 'pf' : 'both';
  return home ? 'home' : pf ? 'pf' : 'general';
}

/** Herramientas con datos de la empresa: un agente del hogar nunca las usa. */
const PF_TOOLS = ['pfbusiness.', 'pf.', 'citypulse.', 'github.', 'netlify.', 'openshorts.', 'command.', 'whatsapp.', 'telegram.'];
export const toolSpace = (name: string, declared?: 'home'): 'pf' | 'home' | null =>
  declared ?? (PF_TOOLS.some((p) => name.startsWith(p)) ? 'pf' : null);

/**
 * Barrera entre divisiones. Es independiente de los permisos: ni siquiera con una concesión
 * «permitir siempre» puede un agente PF leer datos del hogar, ni uno del hogar los de la empresa.
 */
export function crossDivision(principal: Principal, tool: { name: string; space?: 'home' }): string | null {
  if (principal.kind !== 'agent') return null;
  const own = divisionOf(principal.id);
  const space = toolSpace(tool.name, tool.space);
  if (own === 'core' || !space || own === space) return null;
  return own === 'pf' ? 'Los agentes de JARVIS PF no acceden a los datos del hogar' : 'Los agentes de JARVIS HOME no acceden a los datos de la empresa';
}
