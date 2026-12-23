// Proveedores de correo.
//   simulacion → no envía nada. Todo lo que devuelve lleva simulated: true.
//   resend     → API oficial de Resend (https://api.resend.com). Clave solo de envío.
//
// Contrato:
//   account()            → { provider, from, simulated, fingerprint, ready, problem }
//   send(msg)            → { outcome: 'aceptado' | 'rechazado' | 'incierto', messageId?, detail, status? }
//   verify(send)         → { found: true, messageId, lastEvent } | { found: false, certain: bool, detail }
//   lookup(messageId)    → { lastEvent } | null
// «aceptado» significa que el proveedor ha aceptado el correo. NO que se haya entregado ni leído.
import { redact, sha256 } from './secure.js'

const EMAIL_IN_FROM = /<?([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>?\s*$/

export class SimulationProvider {
  constructor({ from }) {
    this.from = from || 'PF Digital (simulación) <simulacion@pf-email-sender.invalid>'
    this.sent = []
  }
  account() {
    return { provider: 'simulacion', from: this.from, simulated: true, fingerprint: sha256(`simulacion|${this.from}`).slice(0, 16), ready: true, problem: null }
  }
  // Para probar los casos difíciles: «+rechazo@» o «+incierto@» en el destinatario.
  async send(msg) {
    if (/\+rechazo@/i.test(msg.to)) return { outcome: 'rechazado', detail: 'SIMULACIÓN: el proveedor rechazaría el correo (422). No se ha enviado nada.', status: 422 }
    const id = `sim_${sha256(msg.idempotencyKey).slice(0, 20)}`
    if (/\+incierto@/i.test(msg.to)) {
      this.sent.push({ ...msg, id })
      return { outcome: 'incierto', detail: 'SIMULACIÓN: sin respuesta del proveedor (tiempo agotado). No se ha enviado ningún correo real.' }
    }
    this.sent.push({ ...msg, id })
    return { outcome: 'aceptado', messageId: id, detail: 'SIMULACIÓN: aceptado por el proveedor simulado. No se ha enviado ningún correo real.' }
  }
  async verify(send) {
    const hit = this.sent.find((m) => m.idempotencyKey === send.idempotencyKey)
    return hit ? { found: true, messageId: hit.id, lastEvent: 'sent', detail: 'SIMULACIÓN: consta en el proveedor simulado' } : { found: false, certain: true, detail: 'SIMULACIÓN: no consta en el proveedor simulado' }
  }
  async lookup() {
    return { lastEvent: 'sent' }
  }
}

export class ResendProvider {
  constructor({ apiKey, from, replyTo, fetchImpl = globalThis.fetch, base = 'https://api.resend.com' }) {
    Object.assign(this, { apiKey, from, replyTo, fetchImpl, base })
  }
  account() {
    const problems = []
    if (!this.apiKey) problems.push('falta RESEND_API_KEY')
    if (!EMAIL_IN_FROM.test(this.from || '')) problems.push('falta SENDER_FROM (p. ej. "PF Digital <hola@tudominio.es>")')
    if (!this.replyTo) problems.push('falta SENDER_REPLY_TO (para recibir las respuestas y las bajas)')
    // La huella incluye un hash de la clave: si cambia la clave o el remitente, hay que volver a autorizar la cuenta.
    return {
      provider: 'resend', from: this.from, replyTo: this.replyTo, simulated: false,
      fingerprint: sha256(`resend|${this.from}|${sha256(this.apiKey || '')}`).slice(0, 16),
      ready: problems.length === 0, problem: problems.join('; ') || null,
    }
  }
  async request(path, init = {}) {
    return this.fetchImpl(this.base + path, {
      ...init,
      signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${this.apiKey}`, accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
    })
  }
  async send(msg) {
    let res
    try {
      res = await this.request('/emails', {
        method: 'POST',
        headers: { 'idempotency-key': msg.idempotencyKey },
        body: JSON.stringify({
          from: this.from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
          reply_to: this.replyTo || undefined,
          headers: this.replyTo ? { 'List-Unsubscribe': `<mailto:${this.replyTo}?subject=BAJA>` } : undefined,
        }),
      })
    } catch {
      // Sin respuesta: no sabemos si llegó a aceptarse. Nunca se reintenta solo.
      return { outcome: 'incierto', detail: 'Sin respuesta de Resend (red o tiempo agotado)' }
    }
    const data = await res.json().catch(() => ({}))
    if (res.status === 200 && typeof data.id === 'string') return { outcome: 'aceptado', messageId: data.id, detail: 'Aceptado por Resend', status: 200 }
    const msgText = redact(data?.message ?? data?.name ?? '')
    if (res.status >= 500) return { outcome: 'incierto', detail: `Resend respondió HTTP ${res.status}: ${msgText}`, status: res.status }
    // 409: Resend ya conoce esta clave de idempotencia (otro intento en curso o anterior): pudo haberse enviado.
    if (res.status === 409) return { outcome: 'incierto', detail: `Resend ya tiene un intento de este correo (HTTP 409): ${msgText}`, status: 409 }
    // Resto de 4xx: rechazado, no se ha enviado (400/422 datos, 401/403 clave o dominio, 429 límite).
    return { outcome: 'rechazado', detail: `Resend rechazó el envío (HTTP ${res.status}): ${msgText}`, status: res.status }
  }
  async lookup(messageId) {
    try {
      const res = await this.request(`/emails/${encodeURIComponent(messageId)}`)
      if (res.status !== 200) return null
      const d = await res.json()
      return { lastEvent: d.last_event ?? d.status ?? null }
    } catch {
      return null
    }
  }
  // Busca el correo entre los últimos enviados (mismo destinatario y asunto, después del intento).
  async verify(send) {
    let res
    try {
      res = await this.request('/emails?limit=100')
    } catch {
      return { found: false, certain: false, detail: 'No se pudo consultar Resend' }
    }
    if (res.status !== 200) return { found: false, certain: false, detail: `Resend respondió HTTP ${res.status} al consultar` }
    const d = await res.json().catch(() => ({}))
    const list = Array.isArray(d.data) ? d.data : []
    const since = Date.parse(send.attemptAt) - 120_000
    const hit = list.find((e) => [].concat(e.to ?? []).map((x) => String(x).toLowerCase()).includes(send.to) && e.subject === send.subject && Date.parse(e.created_at) >= since)
    if (hit) return { found: true, messageId: hit.id, lastEvent: hit.last_event ?? null, detail: 'Encontrado en Resend' }
    // Solo es seguro decir «no se envió» si la lista cubre el momento del intento.
    const oldest = list.length ? Math.min(...list.map((e) => Date.parse(e.created_at))) : null
    const covered = !d.has_more || (oldest !== null && oldest <= since)
    return { found: false, certain: covered, detail: covered ? 'No consta en Resend' : 'No aparece entre los últimos 100 envíos; no se puede asegurar' }
  }
}

export function createProvider(config, { fetchImpl } = {}) {
  if (config.provider === 'resend') return new ResendProvider({ apiKey: config.resendKey, from: config.senderFrom, replyTo: config.replyTo, ...(fetchImpl ? { fetchImpl } : {}) })
  if (config.provider !== 'simulacion') throw new Error(`EMAIL_PROVIDER desconocido: ${config.provider} (usa simulacion o resend)`)
  return new SimulationProvider({ from: config.senderFrom })
}
