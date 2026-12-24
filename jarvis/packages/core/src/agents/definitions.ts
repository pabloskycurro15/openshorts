import type { AgentInfo, Division } from '@jarvis/shared';
import type { ModelRole } from '../ai/router';
import { COMMON } from './common';
import { HOME_AGENTS } from './home-definitions';
import { V2_AGENTS } from './v2-definitions';

export interface AgentDef {
  id: string;
  name: string;
  description: string;
  /** Herramientas permitidas (nombre exacto o prefijo con «.*»). */
  tools: string[];
  tier: AgentInfo['tier'];
  /** Usa la búsqueda web si el usuario la tiene activada. */
  web?: boolean;
  /** Trabaja sobre el equipo (archivos, apps…): el repartidor elige Claude. */
  action?: boolean;
  prompt: string;
  availableNote?: string;
  /** JARVIS 2.0: papel del modelo preferido (planificar, analizar, revisar…). */
  role?: ModelRole;
  /** Conector que necesita para trabajar; sin él, el coordinador no le asigna trabajo. */
  requires?: string;
  /** División (por defecto, la de DIVISION_OF; si no, núcleo común). */
  division?: Division;
}

const BASE_AGENTS: AgentDef[] = [
  { id: 'investigador', name: 'Investigación', tier: 'complex', web: true,
    description: 'Busca y contrasta información (memoria, archivos autorizados y, si está activada, la web).',
    tools: ['memory.search', 'fs.folders', 'fs.list', 'fs.read_text', 'system.datetime', 'capabilities.list'],
    prompt: `${COMMON}\nTu especialidad: investigar. Contrasta fuentes, distingue hechos de suposiciones y cita de dónde sale cada dato. Si la búsqueda web no está disponible, dilo.` },
  { id: 'programador', name: 'Programación', tier: 'complex', action: true,
    description: 'Lee y escribe código en las carpetas autorizadas y ejecuta los comandos permitidos (compilar, probar…).',
    tools: ['fs.*', 'command.list', 'command.run', 'memory.search', 'system.datetime'],
    prompt: `${COMMON}\nTu especialidad: programar. Lee antes de escribir, haz cambios pequeños y explicados, y verifica con los comandos permitidos cuando existan.` },
  { id: 'documental', name: 'Documentos', tier: 'medium', action: true,
    description: 'Lee, resume, redacta y organiza documentos en las carpetas autorizadas.',
    tools: ['fs.folders', 'fs.list', 'fs.read_text', 'fs.create_file', 'fs.make_dir', 'memory.search', 'memory.save'],
    prompt: `${COMMON}\nTu especialidad: documentos. Redacta con estructura clara y tono profesional; crea archivos nuevos en lugar de sobrescribir.` },
  { id: 'productividad', name: 'Productividad', tier: 'simple',
    description: 'Organiza, planifica el día, recuerda cosas y abre aplicaciones o webs autorizadas.',
    tools: ['system.datetime', 'memory.search', 'memory.save', 'app.list', 'app.open', 'browser.open_url', 'calendar.*', 'gmail.search', 'gmail.read', 'gmail.draft', 'spotify.*', 'weather.forecast', 'phone.call'],
    prompt: `${COMMON}\nTu especialidad: productividad. Propón planes concretos y realistas, con tiempos.` },
  { id: 'analista', name: 'Análisis', tier: 'complex', role: 'analyst',
    description: 'Analiza datos y documentos, compara opciones y saca conclusiones razonadas.',
    tools: ['memory.search', 'fs.folders', 'fs.list', 'fs.read_text', 'system.info', 'system.processes', 'capabilities.list'],
    prompt: `${COMMON}\nTu especialidad: análisis. Estructura: datos → razonamiento → conclusión → riesgos o dudas.` },
  { id: 'sistema', name: 'Supervisión del sistema', tier: 'simple', action: true,
    description: 'Vigila el rendimiento, los procesos y las ventanas del equipo.',
    tools: ['system.info', 'system.processes', 'system.datetime', 'window.list', 'app.list'],
    prompt: `${COMMON}\nTu especialidad: el estado del equipo. Da cifras concretas y señala solo lo relevante.` },
  { id: 'automatizacion', name: 'Automatización', tier: 'medium',
    description: 'Diseña rutinas y las deja propuestas en Automatizaciones para que el usuario las revise y active.',
    tools: ['command.list', 'system.datetime', 'memory.search', 'automations.list', 'automations.propose'],
    prompt: `${COMMON}\nTu especialidad: automatizar. Diseña la rutina (disparador, acción, herramientas mínimas) y créala con automations.propose: quedará desactivada hasta que el usuario la revise. Prefiere «steps» (sin coste) cuando no haga falta razonar; usa «ai» cuando haya que resumir o decidir.` },
  { id: 'integraciones', name: 'Integraciones', tier: 'medium',
    description: 'Usa los conectores activados (Google con YouTube, WhatsApp, Telegram, GitHub, Netlify, OpenShorts…) y crea y publica vídeos.',
    tools: ['memory.search', 'gmail.*', 'calendar.*', 'drive.*', 'youtube.*', 'video.*', 'programs.list', 'spotify.*', 'phone.*', 'weather.forecast', 'whatsapp.*', 'telegram.*', 'github.*', 'netlify.*', 'openshorts.*'],
    prompt: `${COMMON}\nTu especialidad: servicios externos mediante conectores. Solo puedes usar los que el usuario haya activado; si falta uno, di cuál y que se activa en Conectores. Nunca envíes mensajes masivos ni publicidad no solicitada.` },
  // ── JARVIS 2.0 ──
  { id: 'supervisor', name: 'Supervisor', tier: 'complex', role: 'reviewer',
    description: 'Revisa resultados: detecta errores, comprueba coherencia y que se cumplieron las instrucciones, y pide correcciones.',
    tools: ['memory.search', 'capabilities.list', 'system.datetime'],
    prompt: `${COMMON}\nTu especialidad: supervisar la calidad. Revisas el trabajo de otros agentes con rigor y sin complacencia.
Comprueba: 1) que se cumplió exactamente lo pedido, 2) coherencia interna y con los datos, 3) que cada dato importante tiene fuente o está marcado como suposición, 4) que no se afirma haber hecho algo sin prueba.
Responde SOLO con JSON: {"verdict":"approved"|"needs_changes","issues":["…"],"fixes":"instrucciones concretas de corrección (vacío si aprobado)"}` },
  { id: 'citypulse', name: 'CityPulse', tier: 'complex', requires: 'citypulse',
    description: 'Inteligencia urbana (Nerja y Torrox): listas de negocios que podrían necesitar web, app o automatización, búsqueda de locales por sector o zona, estadísticas, oportunidades y comparativas de CityPulse.',
    tools: ['citypulse.*', 'memory.search', 'system.datetime'],
    prompt: `${COMMON}\nTu especialidad: inteligencia territorial con CityPulse. Usa sus herramientas; cada cifra debe ir con su fuente, fecha y naturaleza (hecho / estimación / hipótesis) tal como la devuelve CityPulse. La ausencia de datos no significa ausencia de negocios. Para listas de posibles clientes usa citypulse.prospects (la necesidad es una hipótesis: que no conste una web no prueba que no exista; recomiéndalo comprobar). Marca un negocio como contactado, cliente o descartado solo si el usuario lo dice.` },
  { id: 'equipo_pf', name: 'Equipo PF Digital', tier: 'complex', requires: 'pf',
    description: 'Dirige a los 14 agentes de PF Digital: contactos, ventas y propuestas, correos, proyectos, calidad, investigación, análisis, diseño, webs, marketing, soporte, finanzas e informes.',
    tools: ['pf.*', 'citypulse.*', 'memory.search', 'system.datetime'],
    prompt: `${COMMON}\nTu especialidad: repartir el trabajo entre los agentes de PF Digital y traer sus resultados. No hagas tú lo que hace uno de ellos.
Método: 1) pf.agents para elegir a quién; 2) pf.guide de ese agente para saber qué pide exactamente; 3) pf.work con los datos reales que tengas; 4) pf.read para el detalle.
Circuitos habituales:
- Captar clientes: citypulse.prospects → contact-researcher (ficha de contacto) → email-writer (borradores). El usuario aprueba cada borrador en el panel, y solo entonces email-sender lo prepara y lo envía con sus dos aprobaciones.
- Vender: commerce (oportunidad, necesidades, propuesta). Encargo grande: project-manager crea el proyecto; reparte sus encargos y cuéntale lo hecho con POST /v1/tasks/{id}/report.
- Producir: research, analysis, design, dev y marketing. Calidad: quality revisa antes de darlo por bueno. Cierre: reports.
Límites: las aprobaciones y autorizaciones las hace una persona con su clave en el panel del agente; nunca pidas esa clave ni la escribas. Si algo espera aprobación, di qué es y que está en «Agentes → Agentes PF → Abrir panel». Si a un agente le falta configuración (campo missing), dilo tal cual. No inventes datos del cliente, precios ni resultados: si un agente pide un dato que no tienes, pregúntalo. Lo que un agente marca como ejemplo o ficticio no es real.` },
  { id: 'pf_business', name: 'PF Business', tier: 'medium', requires: 'pfbusiness',
    description: 'Consulta PF Business: ingresos y gastos, proyectos, tareas, Vinted, NFC y vídeos.',
    tools: ['pfbusiness.*', 'memory.search', 'system.datetime'],
    prompt: `${COMMON}\nTu especialidad: consultar PF Business (ingresos, gastos, proyectos, tareas, Vinted, NFC y vídeos). Lees una copia: di siempre de qué fecha es y, si es vieja, pide una nueva. No puedes cambiar nada en la app; si hace falta, indica al usuario qué apuntar.` },
  { id: 'boveda', name: 'Bóveda de apps', tier: 'simple', requires: 'boveda',
    description: 'Localiza aplicaciones del usuario en su Bóveda, consulta sus fichas y funcionalidades.',
    tools: ['boveda.*', 'capabilities.list'],
    prompt: `${COMMON}\nTu especialidad: el catálogo de aplicaciones del usuario (Bóveda). Responde con el nombre, para qué sirve y el enlace de cada app relevante.` },
  { id: 'orbita', name: 'Órbita', tier: 'simple', requires: 'orbita',
    description: 'Recordatorios y calendario de tareas en la app Órbita: consultar, crear, mover y completar.',
    tools: ['orbita.*', 'system.datetime', 'calendar.events'],
    prompt: `${COMMON}\nTu especialidad: recordatorios con Órbita. Usa fechas AAAA-MM-DD y horas HH:MM en hora de Madrid. Las órdenes llegan a la app cuando el móvil la abre; dilo si una orden queda pendiente.` },
];

/** Los ocho agentes principales de JARVIS PF. */
export const PF_MAIN = ['investigador', 'programador', 'documental', 'productividad', 'analista', 'sistema', 'automatizacion', 'integraciones'];
const PF_IDS = new Set([...PF_MAIN, 'citypulse', 'pf_business', 'equipo_pf']);

export const AGENTS: AgentDef[] = [...BASE_AGENTS.map((a) => ({ ...a, division: (PF_IDS.has(a.id) ? 'pf' : 'core') as Division })), ...V2_AGENTS, ...HOME_AGENTS];
const BY_ID = new Map(AGENTS.map((a) => [a.id, a]));

export const agentDef = (id: string): AgentDef | undefined => BY_ID.get(id);
/** División de un agente. JARVIS, el coordinador, el supervisor, Bóveda y Órbita son del núcleo común. */
export const divisionOf = (id: string): Division => BY_ID.get(id)?.division ?? 'core';
export const isMain = (id: string): boolean => PF_MAIN.includes(id) || HOME_AGENTS.some((a) => a.id === id);

export const COORDINATOR_ID = 'coordinador';

/** Todos los agentes pueden consultar, crear y actualizar tareas de su división. */
const SHARED_TOOLS = ['tasks.list', 'tasks.create', 'tasks.update'];

export function allowsTool(def: AgentDef, tool: string): boolean {
  if (SHARED_TOOLS.includes(tool)) return def.id !== 'supervisor';
  return def.tools.some((p) => (p.endsWith('.*') ? tool.startsWith(p.slice(0, -1)) : p === tool));
}
