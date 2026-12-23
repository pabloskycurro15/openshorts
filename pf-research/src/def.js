// PF RESEARCH: definición del agente (identidad, tipos de encargo, conexiones y entregas).
import { int } from './core/config.js'
import { TaskError } from './core/util.js'
import { parseCompetitors, parseResearch, runCompetitors, runResearch } from './research.js'

const marketingHandoffs = async (integrations) => (await integrations.req('pf-marketing', '/v1/handoffs?agent=research-agent&status=pendiente'))?.items ?? []

export const def = {
  id: 'research-agent', folder: 'pf-research', name: 'PF RESEARCH', version: '0.1.0', port: 8800,
  tagline: 'Investiga con fuentes: cita lo que dice cada una y avisa de lo que falta',
  role: 'Agente de Investigación de PF Digital: lee las fuentes autorizadas que se le indican, extrae citas con su fuente y fecha, separa hechos, estimaciones e hipótesis, contrasta fuentes y dice qué no ha encontrado.',
  capabilities: ['investigacion', 'competidores'],
  doesNot: ['No inventa datos: cada hallazgo es una cita literal con su fuente', 'No busca en internet si no hay un buscador configurado, y lo dice', 'No rastrea webs enteras: una página por dirección, respetando robots.txt', 'No recoge datos personales (los oculta)'],
  config: (env) => ({ search: { provider: env.SEARCH_PROVIDER === 'brave' && env.SEARCH_API_KEY ? 'brave' : null, key: env.SEARCH_API_KEY || '', dailyLimit: int(env.SEARCH_DAILY_LIMIT, 20, 0, 10000), results: int(env.SEARCH_RESULTS, 5, 1, 10) } }),
  notes: (c) => [c.search.provider ? `Buscador: ${c.search.provider}, máximo ${c.search.dailyLimit} consultas al día` : 'Sin buscador: solo lee las direcciones y textos que se le dan'],
  integrations: {
    'pf-quality': { name: 'PF QUALITY', env: 'QUALITY', role: 'Revisa las investigaciones' },
    'pf-marketing': { name: 'PF MARKETING', env: 'MARKETING', role: 'Pide investigaciones de competidores y recibe el resultado' },
    citypulse: { name: 'CITYPULSE', env: 'CITYPULSE_API', role: 'Negocios por municipio y sector (solo lectura)', probe: '/v1/prospects?limit=1' },
    jarvis: { name: 'JARVIS', env: 'JARVIS', role: 'Coordinador (todavía sin conectar)' },
  },
  types: {
    investigacion: {
      label: 'Investigar una pregunta', help: 'Lee las fuentes que indiques y saca las frases que responden, con su cita. Si algo no aparece, lo dice.',
      input: '{question, points?: [qué hay que saber], sources?: [url | {url} | {title, text, reference?, date?}], document?, documentTitle?, search?: true}',
      fields: [
        { path: 'question', label: 'Pregunta', required: true, wide: true, placeholder: '¿Qué ayudas hay para digitalizar un comercio pequeño?' },
        { path: 'points', label: 'Qué hay que saber (uno por línea)', type: 'lines', help: 'Opcional. Cada punto se responde por separado.' },
        { path: 'sources', label: 'Direcciones de las páginas (una por línea)', type: 'lines' },
        { path: 'documentTitle', label: 'Título del documento' },
        { path: 'document', label: 'O pega aquí un documento', type: 'textarea' },
        { path: 'search', label: 'Usar también el buscador (si está configurado)', type: 'check' },
      ],
      sample: { question: '¿Cuánto cuesta y cuánto dura el curso de panadería?', points: ['Precio del curso de panadería', 'Duración del curso', 'Número de plazas'], documentTitle: 'Folleto FICTICIO de una escuela', document: 'La Escuela Ficticia ofrece un curso de panadería artesana. El precio del curso de panadería es de 480 €. La duración del curso es de aproximadamente 12 semanas. El curso podría repetirse en otoño si hay demanda suficiente.' },
      parse: parseResearch, run: runResearch,
      quality: (input, out) => ({ workType: 'investigacion', request: { text: `Investigar: ${input.question}`, requirements: input.points.map((p) => ({ text: p, essential: false })) }, result: { resumen: out.data.resumen, items: out.data.items, contradicciones: out.data.contradictions, sinRespuesta: out.data.gaps, fuentes: out.data.sources } }),
    },
    competidores: {
      label: 'Revisar competidores', help: 'Lee la página pública de cada competidor y resume lo que se ve en ella.',
      input: '{business: {name, sector?, city?, website?}, competitors?: [{name, website?}], useCitypulse?: true, limit?: 5, handoffId?}',
      fields: [
        { path: 'business.name', label: 'Negocio del cliente', required: true }, { path: 'business.sector', label: 'Sector', help: 'P. ej. peluquería o restaurante. Hace falta para buscar en CITYPULSE.' }, { path: 'business.city', label: 'Municipio' },
        { path: 'competitors', label: 'Competidores (nombre | web), uno por línea', type: 'rows', cols: ['name', 'website'] },
        { path: 'useCitypulse', label: 'Completar con negocios de CITYPULSE del mismo municipio', type: 'check' },
        { path: 'handoffId', label: 'Encargo de PF MARKETING', help: 'Se rellena solo al preparar un encargo pendiente.' },
      ],
      parse: parseCompetitors, run: runCompetitors,
      quality: (input, out) => ({ workType: 'investigacion', request: { text: `Investigar competidores de ${input.business.name}${input.business.city ? ` en ${input.business.city}` : ''}, con la fuente de cada dato` }, result: { resumen: out.data.resumen, items: out.data.items, notas: out.data.notes } }),
    },
  },
  inbox: async (integrations) => {
    if (!integrations.configured('pf-marketing')) return []
    return (await marketingHandoffs(integrations)).filter((h) => h.kind === 'investigacion_competidores').map((h) => ({ id: h.id, from: 'pf-marketing', type: 'competidores', title: `Competidores para «${h.campaignTitle}»`, detail: h.payload?.request ?? '', example: h.example, input: { business: h.payload?.business ?? {}, handoffId: h.id } }))
  },
  actions: {
    'entregar-marketing': {
      label: 'Entregar a PF MARKETING', types: ['competidores'],
      run: async ({ version, work, integrations }) => {
        const id = version.input.handoffId
        if (!id) throw new TaskError(409, 'Este trabajo no viene de un encargo de PF MARKETING (handoffId)')
        const h = (await marketingHandoffs(integrations)).find((x) => x.id === id)
        if (!h) throw new TaskError(409, 'Ese encargo ya no está pendiente en PF MARKETING')
        if (Boolean(h.example) !== work.example) throw new TaskError(409, 'No se mezclan datos ficticios con una campaña real (ni al revés)')
        const competitors = version.output.data.items.filter((c) => c.findings.length).map((c) => ({ name: c.name, website: c.web, findings: c.findings }))
        if (!competitors.length) throw new TaskError(409, 'No hay ningún competidor con datos')
        await integrations.req('pf-marketing', `/v1/handoffs/${encodeURIComponent(id)}/complete`, { method: 'POST', body: { result: { competitors, version: work.version, workId: work.id } } })
        return `Entregado a PF MARKETING: ${competitors.length} competidor(es)`
      },
    },
  },
}
