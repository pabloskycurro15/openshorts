// De un encargo en lenguaje natural a un plan: tipo de proyecto, requisitos, fecha límite, presupuesto
// y tareas con dependencias. Por defecto con plantillas (sin coste); un modelo de IA es opcional y su
// plan se valida antes de usarlo. Todo lo que se deduce del texto se marca como deducido.
import { AGENTS, CAPABILITIES, PERSON, SELF } from './catalog.js'

export class PlanError extends Error {}

export const PROJECT_TYPES = {
  web: 'Página web',
  app: 'Aplicación',
  captacion: 'Captación comercial',
  documento: 'Documento o informe',
  analisis: 'Análisis de datos',
  automatizacion: 'Automatización',
  generico: 'Proyecto general',
}

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const TYPE_RULES = [
  ['captacion', /\b(captacion|captar|prospeccion|clientes potenciales|leads|campana comercial|buscar (negocios|clientes|empresas)|enviar correos|correos comerciales|correos de presentacion)\b|\b(busca|buscar|encuentra|localiza)\b.*\b(contactos|correos|oportunidades)\b/],
  ['automatizacion', /\b(automatiza\w*|flujo de trabajo|workflow|integrar .* con|zapier|n8n)\b/],
  ['app', /\b(app|aplicacion|pwa|movil|android|ios)\b/],
  ['web', /\b(web|pagina|landing|sitio|tienda online|ecommerce)\b/],
  ['analisis', /\b(analisis|analiza\w*|metricas|estadisticas|datos de|dashboard|cuadro de mando)\b/],
  ['documento', /\b(informe|documento|dossier|manual|guia|memoria|presentacion|propuesta)\b/],
]

export function detectType(text) {
  const f = fold(text)
  for (const [type, re] of TYPE_RULES) if (re.test(f)) return type
  return 'generico'
}

const MONTHS = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 }
const iso = (d) => d.toISOString().slice(0, 10)
export const addDays = (isoDate, n) => {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}

// Fecha límite escrita en el encargo. Devuelve { date, text } o null.
// Fecha AAAA-MM-DD que existe de verdad (2026-02-31 no).
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
export function parseDeadline(text, today) {
  const d = findDeadline(text, today)
  return d && isDay(d.date) ? d : null
}
function findDeadline(text, today) {
  const f = fold(text)
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(f)
  if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, text: m[0] }
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(f)
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return { date: `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`, text: m[0] }
  }
  m = /\b(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de (\d{4}))?/.exec(f)
  if (m) {
    let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4))
    let date = `${y}-${String(MONTHS[m[2]]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`
    if (!m[3] && date < today) date = `${++y}${date.slice(4)}`
    return { date, text: m[0] }
  }
  m = /\ben (\d{1,3}|una|un|dos|tres|cuatro) (dia|dias|semana|semanas|mes|meses)\b/.exec(f)
  if (m) {
    const n = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4 }[m[1]] ?? Number(m[1])
    const days = m[2].startsWith('dia') ? n : m[2].startsWith('semana') ? n * 7 : n * 30
    return { date: addDays(today, days), text: m[0] }
  }
  return null
}

// Presupuesto escrito en el encargo («presupuesto de 500 €», «máximo 300 euros»).
export function parseBudget(text) {
  const f = fold(text).replace(/(\d)\.(\d{3})\b/g, '$1$2')
  const m = /(?:presupuesto|maximo|como mucho|hasta|no mas de|limite)[^\d€]{0,20}(\d+(?:[.,]\d+)?)\s*(?:€|eur\b|euros)/.exec(f) ?? /(\d+(?:[.,]\d+)?)\s*(?:€|eur\b|euros)\s*(?:de presupuesto|como maximo|maximo)/.exec(f)
  return m ? Number(m[1].replace(',', '.')) : null
}

// Requisitos del encargo: elementos de listas («con inicio, servicios y contacto») y frases con «debe/tiene que».
export function extractRequirements(text) {
  const out = []
  const sentences = String(text).split(/(?<=[.;!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean)
  for (const s of sentences) {
    const list = /\b(?:con|incluya|incluye|que tenga|que incluya|necesito|quiero)\s*:?\s+(.+)$/i.exec(s)
    if (list && /,|\sy\s/.test(list[1])) {
      for (const it of list[1].split(/,\s*|\s+y\s+/)) {
        const t = it.replace(/[.;]+$/, '').trim()
        if (t.length >= 3 && t.split(/\s+/).length <= 8) out.push({ text: t, source: 'deducido del encargo' })
      }
    } else if (/\b(debe|tiene que|imprescindible|obligatori|necesari|sin )\b/i.test(s) && s.length <= 200) {
      out.push({ text: s.replace(/[.;]+$/, ''), source: 'deducido del encargo' })
    }
  }
  const seen = new Set()
  return out.filter((r) => !seen.has(fold(r.text)) && seen.add(fold(r.text))).slice(0, 20)
}

export function parseRequest(text, today) {
  const t = String(text ?? '').trim()
  if (t.length < 10) throw new PlanError('El encargo es demasiado corto: describe qué hay que hacer')
  if (t.length > 8000) throw new PlanError('El encargo es demasiado largo (máx. 8000 caracteres)')
  const f = fold(t)
  const deadline = parseDeadline(t, today)
  const client = /\bpara (?:la |el |los |las )?((?:peluquer[ií]a|barber[ií]a|bar|restaurante|cl[ií]nica|tienda|academia|gimnasio|empresa|agencia|despacho|cafeter[ií]a|hotel|farmacia)\s+[\p{L}\d[\]«»"' .&-]{2,40}?)(?=[.,;:]|\s+(?:con|que|en|para|antes|de forma)\b|$)/iu.exec(t)
  return {
    type: detectType(t),
    title: t.split(/(?<=[.!?])\s|\n/)[0].replace(/[.!?]+$/, '').slice(0, 90),
    client: client ? client[1].trim() : null,
    deadline,
    budgetEur: parseBudget(t),
    urgent: /\b(urgente|cuanto antes|lo antes posible|asap)\b/.test(f),
    requirements: extractRequirements(t),
  }
}

// ---------- plantillas ----------
// Cada tarea: key, title, capability, hours (estimación de plantilla), deps, kind, y opcionales:
// auto (la hace este agente), workType (para PF QUALITY), requiresAuth, externalCostKey, subtasks.
const T = (key, title, capability, hours, deps = [], extra = {}) => ({ key, title, capability, hours, deps, kind: 'trabajo', ...extra })
const START = [
  T('requisitos', 'Identificar requisitos y alcance', 'gestion', 1, [], { kind: 'gestion', auto: 'requisitos', description: 'Requisitos deducidos del encargo; una persona los confirma.' }),
  T('confirmar', 'Confirmar requisitos con el cliente', 'decision', 1, ['requisitos'], { kind: 'decision', description: 'Revisar la lista de requisitos y completar lo que falte (contenidos, fotos, datos).' }),
]
const qualityAndDelivery = (workType, sourceKey, correctionCap, extraDeliveryDeps = []) => [
  T('revision', 'Revisión de calidad (PF QUALITY)', 'revision_calidad', 1, [sourceKey], { kind: 'revision', workType, sourceKey, description: 'PF QUALITY compara el encargo con el resultado. Sin su aprobación el proyecto no se da por terminado.' }),
  T('correcciones', 'Aplicar las correcciones de PF QUALITY', correctionCap, 4, ['revision'], { kind: 'correccion', sourceKey, description: 'Solo si PF QUALITY pide cambios. Se repite como máximo las rondas configuradas.' }),
  T('entrega', 'Preparar la entrega', 'gestion', 1, ['revision', 'correcciones', ...extraDeliveryDeps], { kind: 'gestion', auto: 'entrega', description: 'Reúne los entregables aprobados y el informe de calidad.' }),
]
const END = (deps) => [T('informar', 'Informar a JARVIS', 'gestion', 0.5, deps, { kind: 'gestion', auto: 'informe', description: 'Envía a JARVIS el informe final del proyecto.' })]

export const TEMPLATES = {
  web: () => [
    ...START,
    T('diseno', 'Preparar el diseño', 'diseno_web', 6, ['confirmar'], { subtasks: [T('estructura', 'Estructura de páginas y navegación', 'diseno_web', 2), T('textos', 'Textos de cada sección', 'redaccion', 2), T('estilo', 'Guía visual (colores, tipografía, imágenes)', 'diseno_web', 2)] }),
    T('desarrollo', 'Desarrollar la web', 'desarrollo_web', 16, ['diseno'], { workType: 'web', subtasks: [T('maquetacion', 'Maquetación adaptable a móviles', 'desarrollo_web', 8), T('funciones', 'Funciones pedidas (formularios, reservas…)', 'desarrollo_web', 5), T('legales', 'Aviso legal, privacidad y cookies', 'redaccion', 3)] }),
    ...qualityAndDelivery('web', 'desarrollo', 'correcciones'),
    T('publicar', 'Publicar la web (dominio y alojamiento)', 'publicacion', 2, ['entrega'], { kind: 'externa', requiresAuth: 'publicacion', externalCostKey: 'dominio_alojamiento', description: 'Acción externa con posible gasto: necesita autorización.' }),
    ...END(['publicar']),
  ],
  app: () => [
    ...START,
    T('diseno', 'Diseñar pantallas y flujos', 'diseno_web', 8, ['confirmar']),
    T('desarrollo', 'Desarrollar la aplicación', 'desarrollo_app', 30, ['diseno'], { workType: 'app', subtasks: [T('base', 'Estructura y navegación', 'desarrollo_app', 10), T('funciones', 'Funciones pedidas', 'desarrollo_app', 14), T('pwa', 'Instalable y sin conexión si se pide', 'desarrollo_app', 6)] }),
    T('pruebas', 'Pruebas automáticas', 'pruebas', 6, ['desarrollo'], { workType: 'app', description: 'El resultado debe incluir cuántas pruebas pasan y cuáles fallan.' }),
    ...qualityAndDelivery('app', 'pruebas', 'correcciones'),
    T('publicar', 'Publicar la aplicación', 'publicacion', 3, ['entrega'], { kind: 'externa', requiresAuth: 'publicacion', externalCostKey: 'publicacion_app' }),
    ...END(['publicar']),
  ],
  captacion: () => [
    ...START,
    T('buscar', 'Buscar negocios candidatos', 'informacion_municipal', 3, ['confirmar'], { description: 'CITYPULSE aporta los negocios del municipio; nunca se inventan.' }),
    T('contactos', 'Verificar contactos públicos', 'contactos', 4, ['buscar']),
    T('oportunidades', 'Puntuar oportunidades y preparar propuestas', 'oportunidades', 4, ['contactos'], { workType: 'investigacion' }),
    T('correos', 'Redactar los correos', 'redaccion_correos', 3, ['oportunidades'], { workType: 'email' }),
    ...qualityAndDelivery('email', 'correos', 'redaccion_correos'),
    T('envio', 'Enviar los correos aprobados', 'envio_correos', 1, ['entrega'], { kind: 'externa', requiresAuth: 'externa', description: 'Envío real: necesita autorización y cumplir la LSSI.' }),
    T('resultados', 'Informe de respuestas', 'analisis_datos', 2, ['envio']),
    ...END(['resultados']),
  ],
  documento: () => [
    ...START,
    T('investigar', 'Recopilar información', 'investigacion', 4, ['confirmar']),
    T('redactar', 'Redactar el documento', 'redaccion', 8, ['investigar'], { workType: 'documento' }),
    ...qualityAndDelivery('documento', 'redactar', 'redaccion'),
    ...END(['entrega']),
  ],
  analisis: () => [
    ...START,
    T('datos', 'Reunir los datos', 'investigacion', 4, ['confirmar']),
    T('analizar', 'Analizar los datos', 'analisis_datos', 8, ['datos'], { workType: 'analisis' }),
    T('informe', 'Redactar el informe de resultados', 'redaccion', 4, ['analizar'], { workType: 'analisis' }),
    ...qualityAndDelivery('analisis', 'informe', 'analisis_datos'),
    ...END(['entrega']),
  ],
  automatizacion: () => [
    ...START,
    T('definir', 'Definir el flujo (disparador, pasos y errores)', 'automatizacion', 3, ['confirmar']),
    T('construir', 'Construir la automatización', 'automatizacion', 8, ['definir'], { workType: 'automatizacion' }),
    T('conectar', 'Conectar los servicios externos', 'integraciones', 4, ['definir'], { kind: 'externa', requiresAuth: 'externa', externalCostKey: 'servicio_externo', description: 'Dar acceso a servicios de terceros: necesita autorización.' }),
    T('probar', 'Probar el flujo con datos de prueba', 'pruebas', 3, ['construir', 'conectar'], { workType: 'automatizacion' }),
    ...qualityAndDelivery('automatizacion', 'probar', 'automatizacion'),
    T('activar', 'Activar la automatización', 'automatizacion', 1, ['entrega'], { kind: 'externa', requiresAuth: 'externa' }),
    ...END(['activar']),
  ],
  generico: () => [
    ...START,
    T('ejecutar', 'Realizar el trabajo', 'investigacion', 8, ['confirmar'], { workType: 'generico' }),
    ...qualityAndDelivery('generico', 'ejecutar', 'correcciones'),
    ...END(['entrega']),
  ],
}

// Valida un plan (de plantilla o de modelo): capacidades conocidas, claves únicas, dependencias que
// existen y sin ciclos, horas razonables, y siempre una revisión de PF QUALITY antes de la entrega.
export function validatePlan(tasks) {
  if (!Array.isArray(tasks) || !tasks.length) throw new PlanError('El plan no tiene tareas')
  if (tasks.length > 40) throw new PlanError('El plan tiene demasiadas tareas (máx. 40)')
  const keys = new Set()
  for (const t of tasks) {
    if (!/^[a-z][a-z0-9_]{1,30}$/.test(t.key ?? '')) throw new PlanError(`Clave de tarea no válida: ${t.key}`)
    if (keys.has(t.key)) throw new PlanError(`Clave repetida: ${t.key}`)
    keys.add(t.key)
    if (!CAPABILITIES[t.capability]) throw new PlanError(`Capacidad desconocida en «${t.title}»: ${t.capability}`)
    if (!(typeof t.title === 'string' && t.title.trim().length >= 3)) throw new PlanError(`Tarea sin título (${t.key})`)
    if (!(Number(t.hours) >= 0.25 && Number(t.hours) <= 400)) throw new PlanError(`Horas fuera de rango en «${t.title}»`)
    if (t.agent && !AGENTS[t.agent]) throw new PlanError(`Agente desconocido en «${t.title}»: ${t.agent}`)
    for (const s of t.subtasks ?? []) {
      if (!CAPABILITIES[s.capability] || !(Number(s.hours) > 0)) throw new PlanError(`Subtarea no válida en «${t.title}»`)
      if (keys.has(s.key)) throw new PlanError(`Clave repetida: ${s.key}`)
      keys.add(s.key)
    }
  }
  const byKey = new Map(tasks.map((t) => [t.key, t]))
  for (const t of tasks) for (const d of t.deps ?? []) if (!byKey.has(d)) throw new PlanError(`«${t.title}» depende de una tarea que no existe: ${d}`)
  topoOrder(tasks)
  if (!tasks.some((t) => t.kind === 'revision')) throw new PlanError('El plan debe incluir una revisión de PF QUALITY')
  return tasks
}

export function topoOrder(tasks) {
  const byKey = new Map(tasks.map((t) => [t.key, t]))
  const state = new Map()
  const out = []
  const visit = (k, path) => {
    if (state.get(k) === 2) return
    if (state.get(k) === 1) throw new PlanError(`Dependencias en ciclo: ${[...path, k].join(' → ')}`)
    state.set(k, 1)
    for (const d of byKey.get(k).deps ?? []) visit(d, [...path, k])
    state.set(k, 2)
    out.push(byKey.get(k))
  }
  for (const t of tasks) visit(t.key, [])
  return out
}

// ---------- planificación con modelo (opcional) ----------
export function buildPlanPrompt(text, parsed) {
  const system = [
    'Eres el director de proyectos de una agencia. Divide el encargo en tareas para agentes especializados.',
    'Responde SOLO con JSON: {"tasks":[{"key":"snake_case","title":"...","capability":"...","hours":4,"deps":["key"],"kind":"trabajo|decision|revision|correccion|externa","workType":"web|app|documento|email|investigacion|analisis|automatizacion|generico","requiresAuth":"gasto|publicacion|externa|null","subtasks":[{"key":"...","title":"...","capability":"...","hours":2}]}]}',
    `Capacidades válidas: ${Object.keys(CAPABILITIES).join(', ')}.`,
    'Incluye una tarea kind "revision" (capability revision_calidad) antes de la entrega y una kind "correccion" que dependa de ella.',
    'Toda publicación, envío, gasto o acceso a servicios externos lleva requiresAuth. No inventes datos del cliente: si falta algo, crea una tarea kind "decision".',
    'Las horas son estimaciones. Máximo 15 tareas.',
  ].join('\n')
  return { system, prompt: `ENCARGO:\n${text}\n\nTIPO DETECTADO: ${parsed.type}\nREQUISITOS DEDUCIDOS:\n${parsed.requirements.map((r) => `- ${r.text}`).join('\n') || '(ninguno)'}` }
}

const KINDS = ['trabajo', 'decision', 'revision', 'correccion', 'externa', 'gestion']
export function parseModelPlan(raw) {
  const m = /\{[\s\S]*\}/.exec(raw ?? '')
  if (!m) throw new PlanError('El modelo no devolvió JSON')
  let data
  try {
    data = JSON.parse(m[0])
  } catch {
    throw new PlanError('JSON del modelo no válido')
  }
  const tasks = (Array.isArray(data.tasks) ? data.tasks : []).slice(0, 15).map((t) => ({
    key: String(t.key ?? '').toLowerCase(), title: String(t.title ?? '').slice(0, 120), capability: t.capability, hours: Number(t.hours),
    deps: Array.isArray(t.deps) ? t.deps.map(String) : [], kind: KINDS.includes(t.kind) ? t.kind : 'trabajo', workType: t.workType ?? null,
    requiresAuth: ['gasto', 'publicacion', 'externa'].includes(t.requiresAuth) ? t.requiresAuth : null,
    subtasks: Array.isArray(t.subtasks) ? t.subtasks.slice(0, 6).map((s) => ({ key: String(s.key ?? '').toLowerCase(), title: String(s.title ?? '').slice(0, 120), capability: s.capability, hours: Number(s.hours), deps: [] })) : [],
  }))
  // La gestión del proyecto (requisitos, entrega, aviso a JARVIS) siempre la añade este agente, no el modelo.
  const filtered = tasks.filter((t) => !['requisitos', 'confirmar', 'entrega', 'informar'].includes(t.key) && t.capability !== 'gestion')
  const review = filtered.find((t) => t.kind === 'revision')
  if (!review) throw new PlanError('El plan del modelo no incluye la revisión de PF QUALITY')
  review.capability = 'revision_calidad'
  for (const t of filtered) if (!t.deps.length && t.key !== review.key) t.deps = ['confirmar']
  if (!review.sourceKey) review.sourceKey = review.deps[0] ?? null
  const corr = filtered.find((t) => t.kind === 'correccion')
  if (corr) {
    corr.sourceKey = review.sourceKey
    corr.deps = [review.key]
  }
  // Las acciones externas finales (publicar, enviar, activar) van después de la entrega aprobada.
  const finals = filtered.filter((t) => t.kind === 'externa' && !filtered.some((o) => o.deps.includes(t.key)))
  for (const t of finals) t.deps = ['entrega']
  const plan = [...START, ...filtered, T('entrega', 'Preparar la entrega', 'gestion', 1, [review.key, ...(corr ? [corr.key] : [])], { kind: 'gestion', auto: 'entrega' })]
  plan.push(...END(finals.length ? finals.map((t) => t.key) : ['entrega']))
  return plan
}

export { SELF, PERSON }
