// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Llamadas a otros agentes del ecosistema (Bearer token). Reintentos limitados para red, 5xx y 429 (solo lecturas).
export class IntegrationError extends Error {
  constructor(message, { status = null } = {}) {
    super(message)
    this.name = 'IntegrationError'
    this.status = status
  }
}

export class Integrations {
  constructor(def, config, { fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    Object.assign(this, { def, config, fetchImpl, sleep })
  }

  configured(id) {
    return Boolean(this.config.integrations[id]?.url)
  }

  async req(id, path, { method = 'GET', body, raw = false, timeoutMs = 30_000, retries = this.config.retries } = {}) {
    const cfg = this.config.integrations[id]
    const label = this.def.integrations[id]?.name ?? id
    if (!cfg?.url) throw new IntegrationError(`${label} no está configurado (${this.def.integrations[id]?.env}_URL)`)
    // Un POST no se repite tras un fallo de red: podría haberse procesado ya.
    const max = method === 'GET' ? retries : 0
    let last
    for (let attempt = 0; attempt <= max; attempt++) {
      if (attempt) await this.sleep(Math.min(8000, 500 * 2 ** attempt))
      let res
      try {
        res = await this.fetchImpl(`${cfg.url}${path}`, {
          method,
          headers: { accept: 'application/json', 'x-requested-by': this.def.id, ...(body ? { 'content-type': 'application/json' } : {}), ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch {
        last = new IntegrationError(`${label} no responde`)
        continue
      }
      if (raw && res.ok) return await res.text()
      const data = await res.json().catch(() => null)
      if (res.ok) return data
      const msg = data?.error?.message ? `: ${String(data.error.message).slice(0, 200)}` : ''
      last = new IntegrationError(`${label} respondió HTTP ${res.status}${msg}`, { status: res.status })
      if (res.status < 500 && res.status !== 429) break
    }
    throw last
  }

  async status({ probe = false } = {}) {
    return Promise.all(Object.entries(this.def.integrations).map(async ([id, i]) => {
      const row = { id, name: i.name, role: i.role, configured: this.configured(id), reachable: null, detail: null }
      if (probe && row.configured) {
        try {
          const m = await this.req(id, i.probe ?? '/agent', { retries: 0, timeoutMs: 5000 })
          Object.assign(row, { reachable: true, detail: `${m?.name ?? 'ok'} ${m?.version ?? ''}`.trim() })
        } catch (e) {
          Object.assign(row, { reachable: false, detail: e.message })
        }
      }
      return row
    }))
  }
}
