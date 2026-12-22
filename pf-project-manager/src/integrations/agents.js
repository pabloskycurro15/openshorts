// Conexiones reales de v0.1:
//  · PF QUALITY: pedir la revisión de un entregable y leer su decisión y sus correcciones (API conocida).
//  · JARVIS: avisarle de tareas asignadas y del informe final (POST /v1/agent-tasks y /v1/agent-results).
//    La API de JARVIS aún no se conoce: son las mismas suposiciones documentadas en los demás agentes.
// El resto de agentes no se llama directamente: JARVIS reparte las tareas (GET /v1/assignments).
import { AGENTS } from '../catalog.js'
import { IntegrationError, agentRequest } from './http.js'

export class Integrations {
  constructor(config, { fetchImpl, sleep } = {}) {
    Object.assign(this, { config, fetchImpl, sleep })
  }

  cfg(id) {
    return this.config.integrations[id]
  }

  configured(id) {
    return Boolean(this.cfg(id)?.url)
  }

  req(id, path, opts = {}) {
    return agentRequest(this.cfg(id), path, { ...opts, fetchImpl: this.fetchImpl, sleep: this.sleep, retries: this.config.retries, label: AGENTS[id]?.name ?? id })
  }

  // ---- PF QUALITY ----
  async submitReview(body) {
    if (!this.configured('pf-quality')) throw new IntegrationError('PF QUALITY no está configurado (QUALITY_URL)')
    return this.req('pf-quality', '/v1/reviews', { method: 'POST', body })
  }

  async reviewState(reviewId) {
    const r = await this.req('pf-quality', `/v1/reviews/${encodeURIComponent(reviewId)}`)
    if (r.status !== 'completada') return { done: false, status: r.status, error: r.error ?? null, chainStatus: r.chainStatus }
    const corrections = await this.req('pf-quality', `/v1/reviews/${encodeURIComponent(reviewId)}/corrections`)
    return { done: true, decision: r.review?.decision ?? r.decision, score: r.review?.score ?? r.score, chainId: r.chainId, chainStatus: r.chainStatus, requiresHuman: Boolean(r.review?.requiresHuman ?? r.requiresHumanReview), corrections }
  }

  // ---- JARVIS ----
  async notifyJarvis(path, body) {
    if (!this.configured('jarvis')) return false
    await this.req('jarvis', path, { method: 'POST', body })
    return true
  }

  async status({ probe = false } = {}) {
    const rows = []
    for (const [id, a] of Object.entries(AGENTS)) {
      if (id === 'pf-project-manager' || id === 'persona') continue
      const row = { id, name: a.name, implemented: a.implemented, configured: this.configured(id), reachable: null, detail: null, direct: ['pf-quality'].includes(id) }
      if (probe && row.configured) {
        try {
          const m = await agentRequest(this.cfg(id), '/agent', { fetchImpl: this.fetchImpl, retries: 0, timeoutMs: 5000, label: a.name })
          Object.assign(row, { reachable: true, detail: `${m?.name ?? m?.id ?? 'ok'} ${m?.version ?? ''}`.trim() })
        } catch (e) {
          Object.assign(row, { reachable: false, detail: e.message })
        }
      }
      rows.push(row)
    }
    rows.push({ id: 'jarvis', name: 'JARVIS', implemented: true, configured: this.configured('jarvis'), reachable: null, detail: 'Coordinador principal: recibe las asignaciones y el informe final', direct: true })
    return rows
  }
}
