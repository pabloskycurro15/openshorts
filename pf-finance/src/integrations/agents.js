// Adaptadores con el resto del ecosistema. Todos son de LECTURA salvo el aviso a JARVIS. Ninguno mueve dinero.
//  · PF PROJECT MANAGER: GET /v1/projects (nombre, cliente, presupuesto de coste y costes de referencia).
//  · PF COMMERCE: GET /v1/opportunities?status=ganado (clientes ganados: nombre, sector, municipio).
//  · Registros de consumo de modelos: GET /v1/models de cada agente (uso acumulado por modelo y rol, en USD).
//  · JARVIS: POST /v1/agent-results (SUPOSICIÓN hasta conocer su API).
import { agentRequest } from './http.js'

export const AGENT_NAMES = { jarvis: 'JARVIS', 'pf-project-manager': 'PF PROJECT MANAGER', 'pf-commerce': 'PF COMMERCE' }

export class Integrations {
  constructor(config, { fetchImpl = globalThis.fetch, sleep } = {}) {
    Object.assign(this, { config, fetchImpl, sleep })
  }

  cfg(id) {
    return this.config.integrations[id]
  }

  configured(id) {
    return Boolean(this.cfg(id)?.url)
  }

  req(cfg, path, opts = {}) {
    return agentRequest(cfg, path, { fetchImpl: this.fetchImpl, retries: this.config.retries, ...(this.sleep ? { sleep: this.sleep } : {}), ...opts })
  }

  async pmProjects() {
    return (await this.req(this.cfg('pf-project-manager'), '/v1/projects', { label: 'PF PROJECT MANAGER' }))?.items ?? []
  }

  async commerceWon() {
    return (await this.req(this.cfg('pf-commerce'), '/v1/opportunities?status=ganado', { label: 'PF COMMERCE' }))?.items ?? []
  }

  async modelUsage(source) {
    return this.req(source, '/v1/models', { label: `Consumo de ${source.id}` })
  }

  notifyJarvis(body) {
    return this.req(this.cfg('jarvis'), '/v1/agent-results', { method: 'POST', body, label: 'JARVIS', retries: 1 })
  }

  async status({ probe = false } = {}) {
    const list = [
      ...Object.entries(AGENT_NAMES).map(([id, name]) => ({ id, name, kind: 'agente', configured: this.configured(id), url: this.cfg(id)?.url || null, note: id === 'jarvis' ? 'Avisos en POST /v1/agent-results: suposición hasta conocer la API de JARVIS' : 'Solo lectura' })),
      ...this.config.usageSources.map((s) => ({ id: `usage:${s.id}`, name: `Consumo de modelos · ${s.id}`, kind: 'consumo', configured: true, url: s.url, note: 'GET /v1/models (solo lectura)' })),
    ]
    if (probe) {
      for (const it of list.filter((x) => x.configured)) {
        try {
          const r = await this.fetchImpl(`${it.url}/health`, { signal: AbortSignal.timeout(5000) })
          it.reachable = r.ok
        } catch {
          it.reachable = false
        }
      }
    }
    return list
  }
}
