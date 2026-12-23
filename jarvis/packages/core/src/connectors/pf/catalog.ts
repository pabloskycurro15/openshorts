/**
 * Los agentes PF son servicios independientes (carpetas `pf-*` del repositorio) y JARVIS no los modifica:
 * los arranca, los conecta entre sí y les encarga trabajo por su propia API. Aquí está lo único que JARVIS
 * necesita saber de cada uno: con quién habla y qué puede pedirle la IA.
 */
export const PF_IDS = ['contact-researcher', 'commerce', 'email-writer', 'email-sender', 'project-manager', 'quality', 'research', 'analysis', 'design', 'dev', 'marketing', 'client-support', 'finance', 'reports'] as const;
export type PfId = (typeof PF_IDS)[number];

/**
 * Agentes que pueden apoyarse en IA y para qué tipos de trabajo (los nombres son los suyos, de su `modelos.json`).
 * Los que tienen la lista vacía usan un punto de acceso genérico. PF FINANCE, REPORTS y EMAIL SENDER no usan IA, y
 * PF DESIGN y DEV no la llaman nunca (trabajan con plantillas), así que no se les ofrece un modelo que no usarían.
 * PF QUALITY pediría una «segunda opinión» a otro modelo: aquí sería el mismo, pagado dos veces, y no se le ofrece.
 */
export const PF_AI: Partial<Record<PfId, string[]>> = {
  'contact-researcher': [], 'email-writer': [], commerce: ['planificacion', 'analisis', 'propuestas', 'clasificacion', 'complementario', 'economico'],
  'project-manager': ['planificacion_compleja', 'planificacion_general', 'economica'], quality: ['revision_compleja', 'revision_general', 'comprobacion_sencilla', 'economica'],
  research: ['resumen'], analysis: ['resumen'], marketing: ['estrategia', 'redaccion', 'economica'], 'client-support': ['respuesta'],
};

/**
 * Reparto recomendado: el modelo caro donde un fallo cuesta dinero o tiempo, el medio para escribir a clientes y los
 * baratos para trabajos cortos. A PF QUALITY le toca otra marca que a quienes redactan, para que no se corrija a sí misma.
 */
export const PF_BEST: Partial<Record<PfId, string>> = {
  commerce: 'claude-opus-5-5', 'project-manager': 'claude-opus-5-5',
  'email-writer': 'claude-sonnet-5-5', marketing: 'claude-sonnet-5-5', 'client-support': 'claude-sonnet-5-5',
  quality: 'gpt-6.1-terra', 'contact-researcher': 'claude-haiku-5-5',
  analysis: 'gemini-3.8-flash', research: 'gemini-3.5-flash-lite',
};

export interface PfSpec {
  name: string;
  /** Qué hace, para la IA y para la interfaz. */
  role: string;
  /** Identificador con el que se presenta en su manifiesto. */
  manifestId: string;
  /** Otros agentes a los que llama → prefijo de sus variables de entorno (`<PREFIJO>_URL` y `<PREFIJO>_TOKEN`). */
  peers: Partial<Record<PfId | 'jarvis', string>>;
  /** Consola con la que una persona fija su clave. */
  keyCommand?: 'autorizador' | 'aprobadores';
  /** Cambios internos que la IA puede pedir (`*` = un identificador). Lo que no esté aquí ni en `sensitive` es solo para personas. */
  work: string[];
  /** Borrados y envíos: siempre se confirman. */
  sensitive?: string[];
}

/** PF RESEARCH, ANALYSIS, DESIGN y DEV comparten la misma API (pf-core). */
const CORE_WORK = ['POST /v1/tasks', 'POST /v1/tasks/*/retry', 'POST /v1/works/*/quality', 'POST /v1/works/*/quality/refresh', 'POST /v1/works/*/actions/*'];
const CORE = { keyCommand: 'autorizador' as const, work: CORE_WORK, sensitive: ['DELETE /v1/works/*'] };
const under = (base: string, names: string) => names.split(' ').map((n) => `POST ${base}/${n}`);

export const PF_AGENTS: Record<PfId, PfSpec> = {
  'contact-researcher': {
    name: 'PF CONTACT RESEARCHER', manifestId: 'pf-contact-researcher', peers: {},
    role: 'Busca los datos de contacto comerciales y públicos de negocios (teléfono, correo, web, redes) con su fuente. Los recibe de CityPulse o a mano.',
    work: ['POST /v1/businesses/import', 'POST /v1/tasks', ...under('/v1/tasks/*', 'pause resume retry')], sensitive: ['DELETE /v1/businesses/*'],
  },
  commerce: {
    name: 'PF COMMERCE', manifestId: 'pf-commerce', keyCommand: 'autorizador',
    role: 'Departamento comercial: busca y puntúa oportunidades, prepara propuestas y presupuestos y lleva el seguimiento.',
    peers: { 'contact-researcher': 'CR', 'email-writer': 'WRITER', research: 'RESEARCH_AGENT', analysis: 'ANALYSIS_AGENT', quality: 'QUALITY', 'project-manager': 'PM', jarvis: 'JARVIS' },
    work: ['POST /v1/tasks', 'POST /v1/tasks/*/retry', 'POST /v1/opportunities/import', 'PUT /v1/opportunities/*/next-step',
      ...under('/v1/opportunities/*', 'status notes rescore proposals actions needs proposal proposal/quality proposal/quality/refresh proposal/request-approval proposal/back-to-draft proposal/withdraw')],
    sensitive: ['DELETE /v1/opportunities/*', 'DELETE /v1/needs/*'],
  },
  'email-writer': {
    name: 'PF EMAIL WRITER', manifestId: 'pf-email-writer', peers: { 'contact-researcher': 'CONTACT_RESEARCHER' },
    role: 'Redacta correos comerciales personalizados a partir de las fichas de contacto, y da forma de correo a las respuestas de soporte. No envía.',
    work: ['POST /v1/businesses/import', 'PUT /v1/businesses/*/evidences', 'POST /v1/tasks', 'PATCH /v1/drafts/*', ...under('/v1/drafts/*', 'submit discard reopen'), 'POST /v1/support/emails'],
    sensitive: ['DELETE /v1/businesses/*'],
  },
  'email-sender': {
    name: 'PF EMAIL SENDER', manifestId: 'pf-email-sender', peers: { 'email-writer': 'WRITER' }, keyCommand: 'aprobadores',
    role: 'Envía los correos ya aprobados por el usuario y por un adulto responsable, comprobando permiso, bajas y duplicados.',
    work: ['POST /v1/tasks', 'POST /v1/sends', 'POST /v1/sends/import', ...under('/v1/sends/*', 'verify retry refresh'), 'POST /v1/suppressions'],
    sensitive: ['POST /v1/sends/*/send'],
  },
  'project-manager': {
    name: 'PF PROJECT MANAGER', manifestId: 'pf-project-manager', keyCommand: 'autorizador',
    role: 'Convierte un encargo grande en un proyecto con tareas, responsables, fechas y costes, y sigue su avance.',
    peers: { quality: 'QUALITY', commerce: 'COMMERCE', 'contact-researcher': 'CR', 'email-writer': 'WRITER', 'email-sender': 'SENDER', research: 'RESEARCH_AGENT', dev: 'PROGRAMMING_AGENT', analysis: 'ANALYSIS_AGENT', jarvis: 'JARVIS' },
    work: ['POST /v1/projects', ...under('/v1/projects/*', 'decisions scope'), ...under('/v1/tasks/*', 'report retry reassign update')],
  },
  quality: {
    name: 'PF QUALITY', manifestId: 'pf-quality', keyCommand: 'autorizador',
    role: 'Control de calidad: revisa el trabajo de los demás agentes, señala problemas con pruebas y pide correcciones.',
    peers: { commerce: 'COMMERCE', 'contact-researcher': 'CR', 'email-writer': 'WRITER', research: 'RESEARCH_AGENT', dev: 'PROGRAMMING_AGENT', analysis: 'ANALYSIS_AGENT', jarvis: 'JARVIS' },
    work: ['POST /v1/reviews', 'POST /v1/reviews/*/retry'],
  },
  research: { ...CORE, name: 'PF RESEARCH', manifestId: 'research-agent', peers: { quality: 'QUALITY', marketing: 'MARKETING', jarvis: 'JARVIS' },
    role: 'Investiga una pregunta en las páginas o documentos que se le indican y contesta citando la fuente de cada dato.' },
  analysis: { ...CORE, name: 'PF ANALYSIS', manifestId: 'analysis-agent',
    peers: { quality: 'QUALITY', reports: 'REPORTS', finance: 'FINANCE', commerce: 'COMMERCE', marketing: 'MARKETING', 'client-support': 'SUPPORT', jarvis: 'JARVIS' },
    role: 'Analiza tablas (CSV o datos de otros agentes): totales, medias, evolución y valores raros, sin inventar cifras.' },
  design: { ...CORE, name: 'PF DESIGN', manifestId: 'pf-design', peers: { quality: 'QUALITY', marketing: 'MARKETING', jarvis: 'JARVIS' },
    role: 'Diseño: guía de estilo, maquetas de webs y piezas para redes en SVG.' },
  dev: { ...CORE, name: 'PF DEV', manifestId: 'programming-agent', peers: { quality: 'QUALITY', design: 'DESIGN', jarvis: 'JARVIS' },
    role: 'Construye webs estáticas completas y revisa webs ya hechas. Entrega un ZIP; no publica.' },
  marketing: {
    name: 'PF MARKETING', manifestId: 'pf-marketing', keyCommand: 'autorizador',
    role: 'Prepara campañas desde un briefing: estrategia, SEO, calendario, textos y anuncios, e informes con métricas reales. No publica ni gasta.',
    peers: { quality: 'QUALITY', 'project-manager': 'PM', commerce: 'COMMERCE', design: 'DESIGN', research: 'RESEARCH_AGENT', jarvis: 'JARVIS' },
    work: ['POST /v1/clients', 'POST /v1/clients/import-commerce', 'POST /v1/campaigns', ...under('/v1/campaigns/*', 'kpis metrics competitors competitors/web ads request-approval status pm-project'),
      'POST /v1/calendar/*/draft', 'PATCH /v1/drafts/*', ...under('/v1/drafts/*', 'review request-approval'), 'POST /v1/handoffs/*/complete'],
  },
  'client-support': {
    name: 'PF CLIENT SUPPORT', manifestId: 'pf-client-support', keyCommand: 'autorizador',
    role: 'Atención al cliente: registra y clasifica consultas, las asigna y prepara respuestas. No las envía.',
    peers: { 'project-manager': 'PM', quality: 'QUALITY', 'email-writer': 'WRITER', jarvis: 'JARVIS' },
    work: ['POST /v1/clients', 'PATCH /v1/clients/*', 'POST /v1/projects', 'POST /v1/projects/import-pm', 'PATCH /v1/projects/*', 'POST /v1/docs', 'PATCH /v1/docs/*', 'POST /v1/tickets', 'PATCH /v1/tickets/*',
      ...under('/v1/tickets/*', 'status assign messages notes updates draft'), 'PATCH /v1/drafts/*', ...under('/v1/drafts/*', 'request-approval writer quality discard')],
  },
  finance: {
    name: 'PF FINANCE', manifestId: 'pf-finance', keyCommand: 'autorizador', peers: { 'project-manager': 'PM', commerce: 'COMMERCE', jarvis: 'JARVIS' },
    role: 'Apunta y analiza ingresos, gastos y márgenes por proyecto. No paga ni mueve dinero.',
    work: ['POST /v1/clients', 'POST /v1/clients/import-commerce', 'POST /v1/projects', 'POST /v1/projects/import-pm', 'PATCH /v1/projects/*', 'POST /v1/movements', 'PATCH /v1/movements/*', ...under('/v1/movements/*', 'void repeat'),
      'POST /v1/duplicates/dismiss', 'POST /v1/ai-usage/sync', 'POST /v1/budgets', 'POST /v1/reports'],
    sensitive: ['DELETE /v1/budgets/*'],
  },
  reports: {
    name: 'PF REPORTS', manifestId: 'pf-reports', keyCommand: 'autorizador', peers: { 'project-manager': 'PM', finance: 'FINANCE', commerce: 'COMMERCE', quality: 'QUALITY', analysis: 'ANALYSIS', jarvis: 'JARVIS' },
    role: 'Reúne los resultados de los demás en un informe para el cliente o para la agencia. No lo envía.',
    work: ['POST /v1/results', 'POST /v1/results/*/project', 'POST /v1/sync', 'PATCH /v1/projects/*', 'POST /v1/projects/*/merge', 'POST /v1/templates', 'PUT /v1/templates/*', 'POST /v1/reports', ...under('/v1/reports/*', 'regenerate request-approval archive'), 'POST /v1/tasks'],
  },
};

/** Acepta «commerce», «pf-commerce» o el identificador de su manifiesto («programming-agent»). */
export function pfId(v: string): PfId | null {
  const s = v.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return PF_IDS.find((id) => s === id || s === `pf-${id}` || s === PF_AGENTS[id].manifestId) ?? null;
}

/**
 * Lo que solo hace una persona en el panel del agente: aprobar, autorizar, registrar permisos, cerrar meses,
 * cargar datos de ejemplo… Casi todo pide además su clave. Tampoco pueden pedirlo unos agentes a otros.
 */
const PERSON = /\/(approve|reject|authorize|decision|sent|published|review-result|close)$|^\/v1\/(account|consents|models|months|demo|exclusions|maintenance)\b|^\/v1\/suppressions\/remove$|\/reports\/[^/]+\/review$|\/projects\/[^/]+\/budget$|\/needs\/[^/]+\/verify$|\/proposal\/pm-project$/;
export const personOnly = (method: string, path: string) => method !== 'GET' && method !== 'HEAD' && PERSON.test(path);

const matches = (list: string[] | undefined, op: string) => (list ?? []).some((p) => new RegExp(`^${p.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]+')}$`).test(op));

/** ¿Qué es esta operación para la IA? Lo desconocido se trata como exclusivo de personas. */
export function classify(id: PfId, method: string, path: string): 'read' | 'work' | 'sensitive' | 'person' {
  if (method === 'GET') return 'read';
  const op = `${method} ${path}`;
  if (personOnly(method, path)) return 'person';
  return matches(PF_AGENTS[id].work, op) ? 'work' : matches(PF_AGENTS[id].sensitive, op) ? 'sensitive' : 'person';
}

/** Las claves de aprobación nunca viajan en una petición de la IA ni de otro agente. */
export function hasPassphrase(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  return Object.entries(v).some(([k, x]) => /^(passphrase|pass(usuario|adulto)|password|clave)$/i.test(k) || hasPassphrase(x));
}
