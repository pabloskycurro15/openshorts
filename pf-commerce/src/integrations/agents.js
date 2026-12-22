// Conexiones con el resto del ecosistema. Los agentes que aún no existen tienen un adaptador genérico
// que sigue el mismo contrato que los ya construidos: GET /agent y POST /v1/tasks con Bearer token.
// Mientras no tengan URL configurada, aparecen como «no conectado» y no se les envía nada.
import { IntegrationError, agentRequest } from './http.js'

export const INTEGRATIONS = {
  contactResearcher: { name: 'PF CONTACT RESEARCHER', role: 'Obtiene datos públicos de contacto empresarial', env: 'CR_URL / CR_TOKEN', implemented: true },
  writer: { name: 'PF EMAIL WRITER', role: 'Redacta correos comerciales (borradores que aprueba una persona)', env: 'WRITER_URL / WRITER_TOKEN', implemented: true },
  prompt: { name: 'PF PROMPT', role: 'Prepara instrucciones para otros agentes', env: 'PF_PROMPT_URL / PF_PROMPT_TOKEN', implemented: false },
  research: { name: 'Agente de Investigación', role: 'Recopila información', env: 'RESEARCH_AGENT_URL / RESEARCH_AGENT_TOKEN', implemented: false },
  analysis: { name: 'Agente de Análisis', role: 'Analiza oportunidades', env: 'ANALYSIS_AGENT_URL / ANALYSIS_AGENT_TOKEN', implemented: false },
  automation: { name: 'Agente de Automatización', role: 'Ejecuta tareas autorizadas', env: 'AUTOMATION_AGENT_URL / AUTOMATION_AGENT_TOKEN', implemented: false },
  quality: { name: 'PF QUALITY', role: 'Revisa las propuestas formales (PF PROPOSALS) antes de la aprobación humana', env: 'QUALITY_URL / QUALITY_TOKEN', implemented: true },
  projectManager: { name: 'PF PROJECT MANAGER', role: 'Recibe el proyecto cuando el cliente acepta una propuesta (con autorización)', env: 'PM_URL / PM_TOKEN', implemented: true },
  jarvis: { name: 'JARVIS', role: 'Coordina los encargos y recibe los resultados (también puede leer /v1/status/events)', env: 'JARVIS_URL / JARVIS_TOKEN', implemented: false },
}

export class AgentAdapter {
  constructor(key, cfg, { fetchImpl, retries = 2 } = {}) {
    Object.assign(this, { key, cfg, fetchImpl, retries, info: INTEGRATIONS[key] })
  }
  configured() {
    return Boolean(this.cfg?.url)
  }
  req(path, opts = {}) {
    return agentRequest(this.cfg, path, { fetchImpl: this.fetchImpl, retries: this.retries, label: this.info.name, ...opts })
  }
  async manifest() {
    return this.req('/agent', { retries: 0, timeoutMs: 8000 })
  }
  // Envía un encargo con el contrato común. El contenido depende del agente destino.
  async submitTask(payload) {
    if (!this.configured()) throw new IntegrationError(`${this.info.name} no está conectado (${this.info.env})`)
    return this.req('/v1/tasks', { method: 'POST', body: { ...payload, requestedBy: 'pf-commerce' } })
  }
  async getTask(id) {
    return this.req(`/v1/tasks/${encodeURIComponent(id)}`)
  }
}

// PF EMAIL WRITER: le pasamos las fichas para que REDACTE borradores. No envía nada: los borradores
// necesitan aprobación humana en el Writer y, para salir, la doble aprobación de PF EMAIL SENDER.
export class WriterAdapter extends AgentAdapter {
  constructor(cfg, opts) {
    super('writer', cfg, opts)
  }
  async requestDrafts({ fichas, serviceId }) {
    return this.submitTask({ businesses: fichas, serviceId })
  }
}

export function createIntegrations(config, { fetchImpl } = {}) {
  const out = {}
  for (const key of Object.keys(INTEGRATIONS)) out[key] = key === 'writer' ? new WriterAdapter(config.integrations.writer, { fetchImpl, retries: config.retries }) : new AgentAdapter(key, config.integrations[key], { fetchImpl, retries: config.retries })
  return out
}

export async function integrationsStatus(integrations, { probe = false } = {}) {
  const out = []
  for (const [key, a] of Object.entries(integrations)) {
    const row = { key, name: a.info.name, role: a.info.role, env: a.info.env, implemented: a.info.implemented, configured: a.configured(), reachable: null, detail: null }
    if (probe && row.configured) {
      try {
        const m = await a.manifest()
        row.reachable = true
        row.detail = m?.id ? `${m.id} v${m.version ?? '?'}` : 'responde'
      } catch (e) {
        row.reachable = false
        row.detail = e.message
      }
    }
    out.push(row)
  }
  return out
}
