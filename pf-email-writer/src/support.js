// Correos de respuesta a clientes (soporte). Modo SEPARADO del comercial:
//  · Recibe de PF CLIENT SUPPORT el texto de su borrador, el asunto de la consulta y las fuentes
//    (documentación autorizada y confirmaciones del responsable). Devuelve el correo listo para
//    revisar: asunto «Re: …», texto y firma de la agencia.
//  · No recibe ni guarda el correo del cliente: no hay destinatario.
//  · No tiene aprobación aquí: la aprobación es de PF CLIENT SUPPORT (persona con clave).
//  · No aparece en /v1/drafts ni en /v1/drafts/export, así que PF EMAIL SENDER no lo ve ni lo envía.
//  · Una respuesta a la consulta de un cliente no es publicidad: no lleva «Publi:» ni texto de baja.
//    Por eso no puede ofrecer servicios nuevos (eso sería comunicación comercial, art. 21 LSSI).
import crypto from 'node:crypto'
import { signature } from './compose.js'
import { ModelError } from './models.js'
import { TaskError } from './agent.js'

export const SUPPORT_LANGS = ['es', 'en']
const MAX_TEXT = 8000

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '')

// Compromisos que el correo no puede añadir si no están en las fuentes (mismo criterio que PF CLIENT SUPPORT).
const COMMIT_RULES = [
  ['plazo', /\b(en|dentro de|antes de) (\d+|un|una|dos|tres|cuatro|cinco|unos?|unas?|pocas?|pocos?) (minutos?|horas?|dias?|días?|semanas?|meses?)\b/gi],
  ['plazo', /\b(hoy mismo|mañana|manana|esta tarde|esta semana|la semana que viene|la pr[oó]xima semana|en breve|enseguida|cuanto antes|lo antes posible|within \d+ (hours?|days?)|tomorrow|today)\b/gi],
  ['promesa', /\b(garantiz\w*|te prometo|prometemos|sin (ningún )?coste|gratis|gratuit\w*|reembols\w*|descuento\w*|compensaci[oó]n|abonaremos|devolveremos|no volverá a pasar|guarantee\w*|free of charge|refund\w*)\b/gi],
  ['solucion', /\b(ya (está|esta|lo hemos|la hemos|se ha) (arreglad|solucionad|resuelt|corregid)\w*|hemos (arreglado|solucionado|corregido|resuelto)|(está|esta|quedó|queda) (arreglad|solucionad|resuelt|corregid)\w*|la causa (es|era|ha sido)|(is|has been) (fixed|solved|resolved))\b/gi],
]
const LABEL = { plazo: 'Plazo o fecha', promesa: 'Promesa económica o garantía', solucion: 'Afirma una solución o causa' }
const PRICE = /(\d[\d.,]*\s?(€|eur\b|euros?\b|\$|usd\b|£))|((€|\$|£)\s?\d)/i
const SALES = /\b(te ofrecemos|os ofrecemos|nuevo servicio|nuestros servicios|aprovecha|oferta|promoci[oó]n|contrata|we offer|special offer)\b/i
const ASKS_PASSWORD = /\b(env[ií]a(nos|me)?|dinos|ind[ií]canos|facil[ií]tanos|send us)\b[^.\n]{0,40}\b(contrase(ñ|n)a|clave|password)\b/i
const URL_RE = /https?:\/\/[^\s<>)"']+/gi
const EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){9,12}\d?/g
const digits = (s) => s.replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')

export function supportChecks({ subject, body }, { sourcesText, agency, otherClientNames = [] }) {
  const issues = []
  const add = (level, code, message) => issues.push({ level, code, message })
  const text = `${subject}\n${body}`
  // Palabras completas: «50 €» no está respaldado por «150 €».
  const src = ` ${norm(sourcesText)} `
  const has = (s) => src.includes(` ${norm(s)} `)
  for (const [kind, re] of COMMIT_RULES) {
    for (const m of text.matchAll(re)) if (!has(m[0]) && !issues.some((i) => i.message.endsWith(`«${m[0]}»`))) add('bloqueo', `compromiso_${kind}`, `${LABEL[kind]} que no está en las fuentes: «${m[0]}»`)
  }
  const price = text.match(PRICE)
  if (price && !has(price[0])) add('bloqueo', 'precio', `Menciona un importe que no está en las fuentes: «${price[0]}»`)
  if (ASKS_PASSWORD.test(text)) add('bloqueo', 'pide_clave', 'Pide una contraseña')
  const low = text.toLowerCase()
  for (const n of otherClientNames) if (n.length >= 4 && low.includes(n.toLowerCase())) add('bloqueo', 'otro_cliente', `Menciona a otro cliente: ${n}`)
  const sales = text.match(SALES)
  if (sales) add('bloqueo', 'comercial', `Parece una oferta comercial («${sales[0]}»): una respuesta de soporte no debe vender`)
  if (/\[[^\]\n]{2,120}\]/.test(text.replace(/\[(email|teléfono|documento|IBAN|número de tarjeta|clave) oculto\]|\[(DEMO|EJEMPLO)\]/gi, ''))) add('bloqueo', 'huecos', 'Quedan [huecos] sin rellenar')
  const known = norm(`${sourcesText} ${agency.website} ${agency.email}`)
  for (const u of body.match(URL_RE) ?? []) if (!known.includes(norm(u))) add('aviso', 'enlace_desconocido', `Enlace que no está en las fuentes ni en los datos de la agencia: ${u}`)
  for (const e of body.match(EMAIL_RE) ?? []) if (!known.includes(norm(e))) add('aviso', 'correo_desconocido', `Correo que no está en las fuentes ni en los datos de la agencia: ${e}`)
  const phones = [agency.phone, ...(sourcesText.match(PHONE_RE) ?? [])].filter(Boolean).map(digits)
  for (const p of body.match(PHONE_RE) ?? []) if (digits(p).length >= 9 && !phones.includes(digits(p))) add('aviso', 'telefono_desconocido', `Teléfono que no está en las fuentes ni en los datos de la agencia: ${p.trim()}`)
  if (subject.length > 90) add('aviso', 'asunto_largo', `Asunto largo (${subject.length} caracteres)`)
  return issues
}

// Quita del texto de PF CLIENT SUPPORT la despedida y la firma genérica: la firma la pone la agencia.
export function stripClosing(text) {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 6); i--) {
    if (/^(un saludo|saludos|un abrazo|atentamente|gracias de nuevo|best regards|kind regards|regards)[,.]?\s*$/i.test(lines[i].trim())) return lines.slice(0, i).join('\n').trim()
  }
  return text.trim()
}

export function supportSubject(ticketSubject, language) {
  const s = ticketSubject.replace(/^\s*(re|rv|fw|fwd)\s*:\s*/i, '').trim()
  return `${language === 'en' ? 'Re' : 'Re'}: ${s}`.slice(0, 120)
}

export function supportEmail({ subject, main, agency, language }) {
  return { subject, body: `${main.trim()}\n\n${signature(agency, language)}` }
}

export const SUPPORT_MODEL_RULES = [
  'Es la respuesta a la consulta de un cliente existente, no un correo comercial: no ofrezcas servicios ni promociones.',
  'Reescribe el texto de input.reply para que sea claro, amable y breve, en el idioma indicado. Conserva el saludo con el nombre si lo hay.',
  'No añadas soluciones, causas, plazos, fechas, precios, descuentos ni compromisos que no estén literalmente en input.reply o en input.sources.',
  'Conserva todas las preguntas al cliente que haya en input.reply.',
  'No menciones a otros clientes. No pidas contraseñas.',
  'No incluyas despedida ni firma: las añade el sistema.',
]

export function parseSupportInput(body) {
  const input = {
    sourceAgent: str(body.sourceAgent, 60),
    ref: str(body.ref, 120),
    clientName: str(body.client?.name, 160),
    contactName: str(body.client?.contactName, 60) || null,
    language: SUPPORT_LANGS.includes(body.language) ? body.language : 'es',
    ticketSubject: str(body.ticketSubject, 160),
    reply: str(body.reply, MAX_TEXT),
    sources: Array.isArray(body.sources) ? body.sources.slice(0, 20).map((s) => ({ type: str(s?.type, 30) || 'fuente', title: str(s?.title, 160), text: str(s?.text, 3000) })).filter((s) => s.text) : [],
    otherClientNames: Array.isArray(body.otherClientNames) ? body.otherClientNames.slice(0, 500).map((n) => str(n, 160)).filter(Boolean) : [],
    example: body.example === true,
    generator: ['plantilla', 'modelo'].includes(body.generator) ? body.generator : 'plantilla',
    modelId: str(body.modelId, 40) || null,
  }
  const missing = [!input.sourceAgent && 'sourceAgent', !input.ref && 'ref', !input.clientName && 'client.name', !input.ticketSubject && 'ticketSubject', input.reply.length < 20 && 'reply'].filter(Boolean)
  if (missing.length) return { error: `Faltan datos: ${missing.join(', ')}` }
  if ('recipient' in body || 'to' in body || 'email' in (body.client ?? {})) return { error: 'Los correos de soporte no llevan destinatario: el envío lo hace una persona desde su correo' }
  return { input }
}

export class SupportWriter {
  constructor(agent) {
    this.agent = agent
  }

  get db() {
    return this.agent.db
  }

  async write(body, actor = 'api') {
    const parsed = parseSupportInput(body)
    if (parsed.error) throw new TaskError(400, parsed.error)
    const input = parsed.input
    const agency = input.example ? this.agent.exampleAgency : this.agent.agencySource().agency
    if (!agency) throw new TaskError(409, `Falta configurar PF Digital: ${this.agent.agencySource().error}`)
    const subject = supportSubject(input.ticketSubject, input.language)
    const sourcesText = [input.reply, ...input.sources.map((s) => s.text)].join('\n')
    const ctx = { sourcesText, agency, otherClientNames: input.otherClientNames }
    const notes = []
    let generator = 'plantilla'
    let main = stripClosing(input.reply)
    if (input.generator === 'modelo') {
      const modelId = input.modelId ?? this.agent.defaultModelId()
      if (!modelId) notes.push('No hay modelo de IA conectado: se usó la plantilla.')
      else {
        try {
          const out = await this.agent.model(modelId).writeSupportEmail({
            language: input.language, client: { name: input.clientName, contactName: input.contactName }, ticketSubject: input.ticketSubject,
            reply: main, sources: input.sources.map((s) => ({ title: s.title, text: s.text })), agency: { name: agency.name, senderName: agency.senderName }, rules: SUPPORT_MODEL_RULES,
          })
          const candidate = supportEmail({ subject, main: stripClosing(out.body), agency, language: input.language })
          const bad = supportChecks(candidate, ctx).filter((i) => i.level === 'bloqueo')
          if (bad.length) notes.push(`Se descartó el texto del modelo (${bad.map((b) => b.message).join(' · ')}): se usó la plantilla.`)
          else {
            main = stripClosing(out.body)
            generator = `modelo:${modelId}`
          }
        } catch (e) {
          if (!(e instanceof ModelError)) throw e
          notes.push(`${e.message}: se usó la plantilla.`)
        }
      }
    }
    const email = supportEmail({ subject, main, agency, language: input.language })
    const checks = supportChecks(email, ctx)
    const hash = crypto.createHash('sha256').update(JSON.stringify({ subject: email.subject, body: email.body })).digest('hex')
    const id = `sup_${crypto.randomUUID()}`
    this.db.prepare(`insert into support_emails (id, source_agent, ref, client_name, language, subject, body, hash, generator, checks_json, notes_json, sources_count, example, requested_by, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, input.sourceAgent, input.ref, input.clientName, input.language, email.subject, email.body, hash, generator, JSON.stringify(checks), JSON.stringify(notes), input.sources.length, input.example ? 1 : 0, String(actor).slice(0, 80), this.agent.now())
    this.agent.event(null, null, 'correo_soporte', `${input.sourceAgent} · ${input.ref} · ${generator} · ${checks.filter((c) => c.level === 'bloqueo').length} bloqueo(s)`, actor)
    return this.get(id)
  }

  get(id) {
    const r = this.db.prepare('select * from support_emails where id = ?').get(id)
    if (!r) throw new TaskError(404, 'Correo de soporte no encontrado')
    return rowSupport(r)
  }

  list({ ref, limit = 200 } = {}) {
    const rows = ref ? this.db.prepare('select * from support_emails where ref = ? order by created_at desc limit ?').all(ref, limit) : this.db.prepare('select * from support_emails order by created_at desc limit ?').all(limit)
    return rows.map(rowSupport)
  }
}

export function rowSupport(r) {
  const checks = JSON.parse(r.checks_json)
  return {
    id: r.id, kind: 'soporte', sourceAgent: r.source_agent, ref: r.ref, clientName: r.client_name, language: r.language,
    subject: r.subject, body: r.body, hash: r.hash, generator: r.generator, checks, notes: JSON.parse(r.notes_json), sourcesCount: r.sources_count,
    blocked: checks.some((c) => c.level === 'bloqueo'), example: Boolean(r.example), requestedBy: r.requested_by, createdAt: r.created_at,
    approval: 'La aprueba una persona en PF CLIENT SUPPORT. PF EMAIL WRITER no aprueba ni envía correos de soporte.',
    readyToSend: false,
  }
}
