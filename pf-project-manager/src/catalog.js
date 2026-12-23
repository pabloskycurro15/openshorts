// Catálogo de agentes y sus capacidades. PF PROJECT MANAGER asigna cada tarea a un agente que tenga la
// capacidad necesaria; no ejecuta el trabajo. «implemented» indica si el agente ya existe en el ecosistema.
export const SELF = 'pf-project-manager'
export const PERSON = 'persona'

export const CAPABILITIES = {
  gestion: 'Gestión del proyecto',
  decision: 'Decisión o dato del cliente',
  investigacion: 'Investigación y búsqueda de información',
  diseno_web: 'Diseño de webs y aplicaciones',
  desarrollo_web: 'Desarrollo web',
  desarrollo_app: 'Desarrollo de aplicaciones',
  pruebas: 'Pruebas de software',
  correcciones: 'Corrección de trabajo revisado',
  redaccion: 'Redacción de textos y documentos',
  analisis_datos: 'Análisis de datos',
  automatizacion: 'Automatizaciones y flujos',
  integraciones: 'Integraciones con servicios externos',
  publicacion: 'Publicación y despliegue',
  organizacion: 'Calendario, recordatorios y organización',
  sistema: 'Sistema y mantenimiento',
  oportunidades: 'Oportunidades comerciales y propuestas',
  presupuestos: 'Presupuestos',
  contactos: 'Investigación de contactos públicos',
  redaccion_correos: 'Redacción de correos comerciales',
  envio_correos: 'Envío de correos aprobados',
  revision_calidad: 'Revisión de calidad',
  prompts: 'Preparación de prompts',
  informacion_municipal: 'Información municipal y de barrios',
}

export const AGENTS = {
  [SELF]: { name: 'PF PROJECT MANAGER', implemented: true, capabilities: ['gestion'], note: 'Este agente: requisitos, entrega e informes' },
  [PERSON]: { name: 'Persona (tú o el cliente)', implemented: true, capabilities: ['decision'], note: 'Decisiones y datos que solo puede dar una persona' },
  'research-agent': { name: 'PF RESEARCH (Investigación)', implemented: true, capabilities: ['investigacion'] },
  'pf-design': { name: 'PF DESIGN', implemented: true, capabilities: ['diseno_web'] },
  // PF DEV hace webs estáticas. Las aplicaciones (servidor, cuentas, pagos) no las hace ningún agente: van a una persona.
  'programming-agent': { name: 'PF DEV (Desarrollo web)', implemented: true, capabilities: ['desarrollo_web', 'pruebas', 'correcciones'] },
  'documents-agent': { name: 'Agente de Documentos', implemented: false, capabilities: ['redaccion', 'correcciones'] },
  'productivity-agent': { name: 'Agente de Productividad', implemented: false, capabilities: ['organizacion'] },
  'analysis-agent': { name: 'PF ANALYSIS (Análisis)', implemented: true, capabilities: ['analisis_datos'] },
  'system-agent': { name: 'Agente de Sistema', implemented: false, capabilities: ['sistema'] },
  'automation-agent': { name: 'Agente de Automatización', implemented: false, capabilities: ['automatizacion', 'correcciones'] },
  'integrations-agent': { name: 'Agente de Integraciones', implemented: false, capabilities: ['integraciones', 'publicacion'] },
  'pf-commerce': { name: 'PF COMMERCE', implemented: true, capabilities: ['oportunidades', 'presupuestos'] },
  'pf-contact-researcher': { name: 'PF CONTACT RESEARCHER', implemented: true, capabilities: ['contactos'] },
  'pf-email-writer': { name: 'PF EMAIL WRITER', implemented: true, capabilities: ['redaccion_correos'] },
  'pf-email-sender': { name: 'PF EMAIL SENDER', implemented: true, capabilities: ['envio_correos'] },
  'pf-quality': { name: 'PF QUALITY', implemented: true, capabilities: ['revision_calidad'] },
  'pf-prompt': { name: 'PF PROMPT', implemented: false, capabilities: ['prompts'] },
  citypulse: { name: 'CITYPULSE', implemented: true, capabilities: ['informacion_municipal'] },
}

export const agentName = (id) => AGENTS[id]?.name ?? id

// Elige el agente para una capacidad. Prefiere el que ya existe, está conectado y tiene menos carga.
// Devuelve también el motivo, para que la asignación sea explicable.
export function chooseAgent(capability, { configured = () => false, load = () => 0, maxActive = 3, preferred = null } = {}) {
  const candidates = Object.entries(AGENTS).filter(([, a]) => a.capabilities.includes(capability)).map(([id, a]) => ({ id, ...a, configured: id === SELF || id === PERSON || configured(id), load: load(id) }))
  if (!candidates.length) return { agent: PERSON, reason: `Ningún agente tiene la capacidad «${CAPABILITIES[capability] ?? capability}»: la hace una persona`, warning: 'sin_agente' }
  if (preferred) {
    const p = candidates.find((c) => c.id === preferred)
    if (p) return { agent: p.id, reason: `Asignado a ${p.name} (indicado en el plan)`, warning: warningFor(p, maxActive) }
  }
  candidates.sort((a, b) => (b.implemented - a.implemented) || (b.configured - a.configured) || (a.load - b.load) || (a.capabilities.length - b.capabilities.length))
  const c = candidates[0]
  const why = [`capacidad «${CAPABILITIES[capability] ?? capability}»`]
  if (candidates.length > 1) why.push(`${candidates.length} candidatos; elegido por ${c.implemented ? 'existir ya' : 'disponibilidad'}${c.configured ? ' y estar conectado' : ''}, carga ${c.load}`)
  return { agent: c.id, reason: `${c.name}: ${why.join('; ')}`, warning: warningFor(c, maxActive) }
}

function warningFor(c, maxActive) {
  if (!c.implemented) return 'agente_no_existe'
  if (!c.configured) return 'agente_no_conectado'
  if (c.load >= maxActive) return 'agente_sobrecargado'
  return null
}
