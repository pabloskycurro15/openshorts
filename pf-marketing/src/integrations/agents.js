// Conexiones reales de v0.1 (APIs conocidas):
//  · PF QUALITY: revisión de borradores, estrategias e informes (POST /v1/reviews, GET /v1/reviews/{id}).
//  · PF PROJECT MANAGER: crear el proyecto de producción de una campaña (POST /v1/projects).
//  · PF COMMERCE: importar un cliente desde una oportunidad (GET /v1/opportunities?q=).
//  · JARVIS: avisos (POST /v1/agent-results). SUPOSICIÓN hasta conocer su API.
// PF DESIGN y PF RESEARCH recogen sus encargos en GET /v1/handoffs y los devuelven en /v1/handoffs/{id}/complete.
import { IntegrationError, agentRequest } from './http.js'

export const AGENT_NAMES = { 'pf-quality': 'PF QUALITY', 'pf-project-manager': 'PF PROJECT MANAGER', 'pf-commerce': 'PF COMMERCE', 'pf-design': 'PF DESIGN', 'research-agent': 'PF RESEARCH (Investigación)', jarvis: 'JARVIS' }
export const EXISTS = { 'pf-quality': true, 'pf-project-manager': true, 'pf-commerce': true, 'pf-design': true, 'research-agent': true, jarvis: true }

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

  submitReview(body) {
    return this.req('pf-quality', '/v1/reviews', { method: 'POST', body })
  }

  async reviewState(id) {
    const r = await this.req('pf-quality', `/v1/reviews/${encodeURIComponent(id)}`)
    if (r.status !== 'completada') return { done: false, status: r.status, error: r.error ?? null }
    return { done: true, decision: r.review?.decision ?? r.decision, score: r.review?.score ?? r.score ?? null, issues: (r.review?.issues ?? []).map((i) => ({ severity: i.severity, description: i.description, fix: i.fix ?? null })), chainId: r.chainId }
  }

  createProject(body) {
    return this.req('pf-project-manager', '/v1/projects', { method: 'POST', body })
  }

  async findOpportunity(id, name) {
    const r = await this.req('pf-commerce', `/v1/opportunities?q=${encodeURIComponent(String(name ?? '').slice(0, 60))}`)
    return (r.items ?? []).find((o) => o.id === id) ?? null
  }

  async notifyJarvis(body) {
    if (!this.configured('jarvis')) return false
    await this.req('jarvis', '/v1/agent-results', { method: 'POST', body })
    return true
  }

  async status({ probe = false } = {}) {
    const out = []
    for (const id of Object.keys(AGENT_NAMES)) {
      const row = { id, name: AGENT_NAMES[id], exists: EXISTS[id], configured: this.configured(id), reachable: null, detail: null }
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
