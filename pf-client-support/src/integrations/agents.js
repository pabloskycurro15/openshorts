// Conexiones de v0.1 (APIs reales, comprobadas en el código de cada agente):
//  · PF PROJECT MANAGER: importar proyectos (GET /v1/projects). Solo lectura.
//  · PF QUALITY: revisar un borrador de respuesta (POST /v1/reviews, GET /v1/reviews/{id}). Opcional; no sustituye la aprobación humana.
//  · PF EMAIL WRITER: modo soporte (POST /v1/support/emails). Da forma de correo (asunto «Re: …» y firma de la
//    agencia) al borrador. Sin destinatario: el correo del cliente nunca sale de aquí. No aprueba ni envía.
//  · JARVIS: avisos (POST /v1/agent-results). SUPOSICIÓN hasta conocer su API.
// Los agentes responsables de cada proyecto reciben sus asignaciones por GET /v1/assignments (vía JARVIS) y
// devuelven lo que confirmen con POST /v1/tickets/{id}/updates. PF CLIENT SUPPORT no escribe en otros agentes.
import { IntegrationError, agentRequest } from './http.js'

export const AGENT_NAMES = { 'pf-project-manager': 'PF PROJECT MANAGER', 'pf-quality': 'PF QUALITY', 'pf-email-writer': 'PF EMAIL WRITER', jarvis: 'JARVIS' }
export const AGENT_NOTES = {
  'pf-project-manager': 'Importa proyectos y sus agentes (lectura).',
  'pf-quality': 'Revisa borradores antes de la aprobación humana (opcional).',
  'pf-email-writer': 'Modo soporte: da forma de correo (asunto y firma) al borrador. No aprueba ni envía; sin destinatario.',
  jarvis: 'Avisos de borradores pendientes de aprobación (suposición hasta conocer su API).',
}
// Agentes y personas a los que se puede asignar una consulta. Los que no existen todavía se marcan.
export const ASSIGNABLE_AGENTS = {
  'pf-project-manager': { name: 'PF PROJECT MANAGER', exists: true },
  'pf-quality': { name: 'PF QUALITY', exists: true },
  'pf-marketing': { name: 'PF MARKETING', exists: true },
  'pf-commerce': { name: 'PF COMMERCE', exists: true },
  'pf-finance': { name: 'PF FINANCE', exists: true },
  'pf-email-writer': { name: 'PF EMAIL WRITER', exists: true },
  'pf-design': { name: 'PF DESIGN', exists: false },
  'pf-dev': { name: 'Agente de desarrollo web', exists: false },
}

export class Integrations {
  constructor(config, { fetchImpl, sleep } = {}) {
    Object.assign(this, { config, fetchImpl, sleep })
  }

  configured(id) {
    return Boolean(this.config.integrations[id]?.url)
  }

  req(id, path, opts = {}) {
    if (!this.configured(id)) throw new IntegrationError(`${AGENT_NAMES[id]} no está configurado`)
    return agentRequest(this.config.integrations[id], path, { ...opts, fetchImpl: this.fetchImpl, sleep: this.sleep, retries: this.config.retries, label: AGENT_NAMES[id] })
  }

  async pmProjects() {
    const r = await this.req('pf-project-manager', '/v1/projects')
    return Array.isArray(r.items) ? r.items : []
  }

  submitReview(body) {
    return this.req('pf-quality', '/v1/reviews', { method: 'POST', body })
  }

  async reviewState(id) {
    const r = await this.req('pf-quality', `/v1/reviews/${encodeURIComponent(id)}`)
    if (r.status !== 'completada') return { done: false, status: r.status, error: r.error ?? null }
    return { done: true, decision: r.review?.decision ?? r.decision, score: r.review?.score ?? r.score ?? null, issues: (r.review?.issues ?? []).map((i) => ({ severity: i.severity, description: i.description, fix: i.fix ?? null })), chainId: r.chainId }
  }

  writerSupportEmail(body) {
    return this.req('pf-email-writer', '/v1/support/emails', { method: 'POST', body })
  }

  async notifyJarvis(body) {
    if (!this.configured('jarvis')) return false
    await this.req('jarvis', '/v1/agent-results', { method: 'POST', body })
    return true
  }

  async status({ probe = false } = {}) {
    const out = []
    for (const id of Object.keys(AGENT_NAMES)) {
      const row = { id, name: AGENT_NAMES[id], configured: this.configured(id), reachable: undefined, detail: null, note: AGENT_NOTES[id] }
      if (probe && row.configured) {
        try {
          const m = await agentRequest(this.config.integrations[id], id === 'jarvis' ? '/health' : '/agent', { fetchImpl: this.fetchImpl, retries: 0, timeoutMs: 5000, label: row.name })
          Object.assign(row, { reachable: true, detail: `${m?.name ?? 'ok'} ${m?.version ?? ''}`.trim() })
        } catch (e) {
          Object.assign(row, { reachable: false, detail: e.message })
        }
      }
      out.push(row)
    }
    return out
  }
}
