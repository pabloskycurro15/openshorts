// Llamadas a otros agentes del ecosistema (todos siguen el mismo contrato: /agent, /v1/tasks, Bearer token).
// Reintentos limitados solo para fallos de red o 5xx/429.
export class IntegrationError extends Error {
  constructor(message, { retryable = false, status = null } = {}) {
    super(message)
    this.name = 'IntegrationError'
    Object.assign(this, { retryable, status })
  }
}

export async function agentRequest(cfg, path, { method = 'GET', body, fetchImpl = globalThis.fetch, retries = 2, timeoutMs = 30_000, label = 'agente', sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (!cfg?.url) throw new IntegrationError(`${label}: no está configurado`)
  let last
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(Math.min(8000, 500 * 2 ** attempt))
    let res
    try {
      res = await fetchImpl(`${cfg.url}${path}`, {
        method,
        headers: { accept: 'application/json', 'x-requested-by': 'pf-project-manager', ...(body ? { 'content-type': 'application/json' } : {}), ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      last = new IntegrationError(`${label}: no responde`, { retryable: true })
      continue
    }
    const data = await res.json().catch(() => null)
    if (res.ok) return data
    const msg = data?.error?.message ? `: ${String(data.error.message).slice(0, 200)}` : ''
    last = new IntegrationError(`${label} respondió HTTP ${res.status}${msg}`, { retryable: res.status >= 500 || res.status === 429, status: res.status })
    if (!last.retryable) break
  }
  throw last
}
