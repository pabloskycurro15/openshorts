// Interfaz de modelo de IA, independiente del proveedor. El agente funciona sin IA: todas las
// decisiones son reglas deterministas. La IA solo puede ayudar a ELEGIR entre candidatos que
// las fuentes ya han devuelto cuando las reglas no los distinguen; nunca crea datos, y lo que
// elige se queda como «pendiente de verificar».
//
// Contrato de un proveedor de modelo:
//   id: string
//   available(): boolean
//   disambiguate({ business, candidates: [{ name, address, distanceM }] })
//     -> Promise<{ choice: number | null, reason: string }>

export class NoModel {
  id = 'ninguno'
  available() {
    return false
  }
  async disambiguate() {
    return { choice: null, reason: 'Sin modelo de IA configurado' }
  }
}

// Modelo detrás de un endpoint HTTP genérico (por ejemplo, el que exponga JARVIS en el futuro).
// Petición: POST { task: 'disambiguate', agent: 'pf-contact-researcher', input }
// Respuesta esperada: { choice: <índice> | null, reason: <texto> }
export class HttpModel {
  // El endpoint lo configura el administrador (puede ser interno), así que no pasa por el filtro de URLs públicas.
  constructor({ endpoint, token, fetchImpl = globalThis.fetch }) {
    this.id = 'http'
    this.endpoint = endpoint
    this.token = token
    this.fetchImpl = fetchImpl
  }
  available() {
    return Boolean(this.endpoint)
  }
  async disambiguate({ business, candidates }) {
    const input = {
      business: { name: business.name, city: business.city, street: business.street, number: business.number },
      candidates: candidates.map((c) => ({ name: c.name, address: c.address, distanceM: c.distanceM })),
    }
    let out
    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(30000),
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
        body: JSON.stringify({ task: 'disambiguate', agent: 'pf-contact-researcher', input }),
      })
      if (res.status !== 200) return { choice: null, reason: `El modelo respondió HTTP ${res.status}` }
      out = await res.json()
    } catch {
      return { choice: null, reason: 'No se pudo consultar el modelo' }
    }
    const ok = Number.isInteger(out?.choice) && out.choice >= 0 && out.choice < candidates.length
    return { choice: ok ? out.choice : null, reason: String(out?.reason ?? '').slice(0, 300) }
  }
}

export function createModel(config) {
  return config.model.endpoint ? new HttpModel(config.model) : new NoModel()
}
