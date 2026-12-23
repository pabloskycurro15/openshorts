// Conexión con los agentes de PF Digital / JARVIS: estado y obtención de resultados para revisar.
// Solo LEE resultados de otros agentes; nunca modifica su trabajo ni les envía órdenes.
import { AGENT_ENV } from '../config.js'
import { IntegrationError, agentRequest } from './http.js'

export const AGENTS = {
  jarvis: { name: 'JARVIS', role: 'Coordinador: envía trabajos a revisar y recibe los informes', implemented: false },
  'research-agent': { name: 'PF RESEARCH', role: 'Investigaciones', implemented: true },
  'programming-agent': { name: 'PF DEV', role: 'Webs y revisiones de webs', implemented: true },
  'pf-design': { name: 'PF DESIGN', role: 'Guías de estilo, maquetas y piezas para redes', implemented: true },
  'documents-agent': { name: 'Agente de Documentos', role: 'Documentos e informes', implemented: false },
  'productivity-agent': { name: 'Agente de Productividad', role: 'Tareas y organización', implemented: false },
  'analysis-agent': { name: 'PF ANALYSIS', role: 'Análisis de datos', implemented: true },
  'system-agent': { name: 'Agente de Sistema', role: 'Sistema y mantenimiento', implemented: false },
  'automation-agent': { name: 'Agente de Automatización', role: 'Automatizaciones y flujos', implemented: false },
  'integrations-agent': { name: 'Agente de Integraciones', role: 'Conexiones con servicios', implemented: false },
  'pf-commerce': { name: 'PF COMMERCE', role: 'Oportunidades, propuestas e informes comerciales', implemented: true },
  'pf-contact-researcher': { name: 'PF CONTACT RESEARCHER', role: 'Fichas de contacto de negocios', implemented: true },
  'pf-email-writer': { name: 'PF EMAIL WRITER', role: 'Borradores de correo comercial', implemented: true },
  'pf-prompt': { name: 'PF PROMPT', role: 'Instrucciones para otros agentes', implemented: false },
}

// Cómo obtener el resultado de cada agente ya existente. Para los demás, contrato común: GET /v1/tasks/{id}/results.
const FETCHERS = {
  'pf-commerce': async (req, id) => {
    const report = await req(`/v1/tasks/${encodeURIComponent(id)}/report`)
    // El informe resume; las fuentes y motivos de cada oportunidad están en la exportación.
    let rows = []
    try {
      rows = (await req('/v1/export/opportunities.json')).items ?? []
    } catch {
      rows = []
    }
    const byId = new Map(rows.map((r) => [r.id, r]))
    const opportunities = (report.opportunities ?? []).map((o) => {
      const r = byId.get(o.id)
      return r ? { ...o, source: r.source, scoreReasons: r.scoreReasons, web: r.web, phone: r.phone, email: r.email } : o
    })
    const req0 = report.request
    return {
      result: { ...report, opportunities },
      workType: 'investigacion',
      requestText: typeof req0 === 'string' ? req0 : req0 && req0.category ? `Busca ${req0.count ?? ''} ${req0.category} de ${req0.municipality ?? ''}`.replace(/\s+/g, ' ').trim() : null,
      example: Boolean(report.example),
    }
  },
  'pf-contact-researcher': async (req, id) => {
    const r = await req(`/v1/tasks/${encodeURIComponent(id)}/results`)
    return { result: { fichas: r.fichas ?? [] }, workType: 'investigacion', example: (r.fichas ?? []).some((f) => f.example) }
  },
  'pf-email-writer': async (req, id) => {
    const d = await req(`/v1/drafts/${encodeURIComponent(id)}`)
    return { result: { subject: d.subject, body: d.body, recipient: d.recipient, businessName: d.businessName, example: d.example }, workType: 'email', meta: { businessName: d.businessName }, example: Boolean(d.example) }
  },
}

export class Integrations {
  constructor(config, { fetchImpl, sleep } = {}) {
    Object.assign(this, { config, fetchImpl, sleep })
  }

  cfg(id) {
    return this.config.integrations[id] ?? { url: '' }
  }

  configured(id) {
    return Boolean(this.cfg(id).url)
  }

  async fetchResult(agentId, taskId) {
    if (!this.configured(agentId)) throw new IntegrationError(`${AGENTS[agentId]?.name ?? agentId} no está configurado (${AGENT_ENV[agentId] ?? 'URL'}_URL): envía el resultado en la petición`)
    const req = (path) => agentRequest(this.cfg(agentId), path, { fetchImpl: this.fetchImpl, sleep: this.sleep, retries: this.config.retries, label: AGENTS[agentId]?.name ?? agentId })
    const f = FETCHERS[agentId] ?? (async (r, id) => ({ result: await r(`/v1/tasks/${encodeURIComponent(id)}/results`) }))
    return f(req, taskId)
  }

  async notifyJarvis(body) {
    if (!this.configured('jarvis')) return false
    await agentRequest(this.cfg('jarvis'), '/v1/agent-results', { method: 'POST', body, fetchImpl: this.fetchImpl, sleep: this.sleep, retries: this.config.retries, label: 'JARVIS' })
    return true
  }

  async status({ probe = false } = {}) {
    return Promise.all(Object.entries(AGENTS).map(async ([id, a]) => {
      const row = { id, ...a, env: `${AGENT_ENV[id]}_URL / ${AGENT_ENV[id]}_TOKEN`, configured: this.configured(id), reachable: null, detail: null }
      if (probe && row.configured) {
        try {
          const m = await agentRequest(this.cfg(id), '/agent', { fetchImpl: this.fetchImpl, retries: 0, timeoutMs: 5000, label: a.name })
          Object.assign(row, { reachable: true, detail: `${m?.name ?? id} ${m?.version ?? ''}`.trim() })
        } catch (e) {
          Object.assign(row, { reachable: false, detail: e.message })
        }
      }
      return row
    }))
  }
}
