// Núcleo de PF EMAIL SENDER.
// Regla principal: un correo solo sale si (1) pasó todas las comprobaciones justo antes de enviarlo y
// (2) lo aprobaron expresamente, con su clave personal, el usuario y un adulto responsable, sobre
// exactamente ese destinatario, ese contenido, ese permiso y esa cuenta.
// El token de la API (el que usará JARVIS) no sirve para aprobar: hacen falta las claves personales.
import crypto from 'node:crypto'
import { tx } from './db.js'
import { checkPassphrase, emailHash, hashPassphrase, normEmail, redact, sha256, writerHash } from './secure.js'

export const AGENT_ID = 'pf-email-sender'
export const AGENT_VERSION = '0.1.0'
export const SEND_STATUS = ['pendiente_aprobacion', 'aprobado', 'bloqueado', 'enviando', 'enviado', 'error', 'incierto']
export const ROLES = { usuario: 'Usuario', adulto: 'Adulto responsable' }
export const CONSENT_TYPES = {
  solicitud_expresa: 'El destinatario pidió expresamente la información',
  consentimiento_previo: 'El destinatario autorizó previamente recibir comunicaciones comerciales',
  relacion_contractual: 'Cliente con relación contractual previa (art. 21.2 LSSI), servicios similares y con opción de baja',
}
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i
const FINAL = ['enviando', 'enviado', 'incierto']
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000

export class TaskError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export class Agent {
  constructor({ db, config, provider, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, provider, now })
  }

  event(sendId, action, detail, actor = 'sistema') {
    this.db.prepare('insert into events (at, send_id, action, detail, actor) values (?, ?, ?, ?, ?)').run(this.now(), sendId, action, redact(detail), String(actor).slice(0, 80))
  }

  // ---------- aprobadores (solo desde la consola: ver cli.js) ----------
  setApprover(role, name, passphrase) {
    if (!ROLES[role]) throw new TaskError(400, 'Rol desconocido (usuario o adulto)')
    if (typeof name !== 'string' || !name.trim()) throw new TaskError(400, 'Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw new TaskError(400, 'La clave debe tener al menos 10 caracteres')
    const other = this.db.prepare('select * from approvers where role != ?').get(role)
    if (other && checkPassphrase(passphrase, other)) throw new TaskError(400, 'Cada aprobador necesita una clave distinta')
    const { salt, hash } = hashPassphrase(passphrase)
    this.db.prepare(`insert into approvers (role, name, salt, hash, created_at) values (?, ?, ?, ?, ?)
      on conflict(role) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at`).run(role, name.trim().slice(0, 80), salt, hash, this.now())
    // Cambiar un aprobador anula sus aprobaciones pendientes.
    this.db.prepare('update approvals set revoked_at = ? where role = ? and revoked_at is null').run(this.now(), role)
    this.event(null, 'aprobador_configurado', `${ROLES[role]}: ${name.trim()}`, 'consola')
  }

  approvers() {
    return Object.keys(ROLES).map((role) => {
      const a = this.db.prepare('select name, created_at from approvers where role = ?').get(role)
      return { role, label: ROLES[role], configured: Boolean(a), name: a?.name ?? null, since: a?.created_at ?? null }
    })
  }

  // Comprueba la clave de un aprobador, con bloqueo temporal tras varios fallos.
  verifyApprover(role, passphrase) {
    const a = this.db.prepare('select * from approvers where role = ?').get(role)
    if (!a) throw new TaskError(409, `No hay ${ROLES[role]?.toLowerCase() ?? 'aprobador'} configurado (npm run aprobadores en el servidor)`)
    const since = new Date(Date.parse(this.now()) - LOCK_MS).toISOString()
    const fails = this.db.prepare('select count(*) n from approver_failures where role = ? and at > ?').get(role, since).n
    if (fails >= LOCK_FAILS) throw new TaskError(429, `Demasiados intentos fallidos de ${ROLES[role]}. Espera 15 minutos.`)
    if (!checkPassphrase(passphrase, a)) {
      this.db.prepare('insert into approver_failures (role, at) values (?, ?)').run(role, this.now())
      this.event(null, 'clave_incorrecta', ROLES[role])
      throw new TaskError(403, `Clave incorrecta de ${ROLES[role]}`)
    }
    this.db.prepare('delete from approver_failures where role = ?').run(role)
    return a.name
  }

  verifyBoth({ usuario, adulto }) {
    return { usuario: this.verifyApprover('usuario', usuario), adulto: this.verifyApprover('adulto', adulto) }
  }

  // ---------- cuenta de envío ----------
  account() {
    const acc = this.provider.account()
    const auth = this.db.prepare('select * from account_auth where fingerprint = ? and revoked_at is null order by authorized_at desc limit 1').get(acc.fingerprint)
    return { ...acc, authorized: Boolean(auth), authorizedAt: auth?.authorized_at ?? null, authorizedBy: auth ? JSON.parse(auth.authorized_by) : null, maxPerDay: this.config.maxPerDay, sentToday: this.sentToday() }
  }

  authorizeAccount(passphrases) {
    const acc = this.provider.account()
    if (!acc.ready) throw new TaskError(409, `La cuenta no está lista: ${acc.problem}`)
    const names = this.verifyBoth(passphrases)
    this.db.prepare('update account_auth set revoked_at = ? where revoked_at is null').run(this.now())
    this.db.prepare('insert into account_auth (fingerprint, authorized_at, authorized_by) values (?, ?, ?)').run(acc.fingerprint, this.now(), JSON.stringify(names))
    this.event(null, 'cuenta_autorizada', `${acc.provider} · ${acc.from}${acc.simulated ? ' (simulación)' : ''}`, `${names.usuario} + ${names.adulto}`)
    this.reevaluateOpen()
    return this.account()
  }

  // Cualquiera puede retirar la autorización (es el sentido seguro).
  revokeAccount(actor = 'interfaz') {
    this.db.prepare('update account_auth set revoked_at = ? where revoked_at is null').run(this.now())
    this.event(null, 'cuenta_revocada', 'Autorización de la cuenta retirada', actor)
    this.reevaluateOpen()
    return this.account()
  }

  sentToday() {
    const day = this.now().slice(0, 10)
    return this.db.prepare("select count(*) n from sends where simulated = 0 and status in ('enviado','enviando','incierto') and substr(attempt_at, 1, 10) = ?").get(day).n
  }

  // ---------- permisos y bajas ----------
  recordConsent({ email, businessId, type, evidence, obtainedAt, passphrase, example = false }) {
    const e = normEmail(email)
    if (!EMAIL_RE.test(e)) throw new TaskError(400, 'Correo no válido')
    if (!CONSENT_TYPES[type]) throw new TaskError(400, `type debe ser ${Object.keys(CONSENT_TYPES).join(', ')}`)
    if (typeof evidence !== 'string' || evidence.trim().length < 10) throw new TaskError(400, 'Describe la constancia del permiso (dónde y cómo se obtuvo, al menos 10 caracteres)')
    if (!obtainedAt || Number.isNaN(Date.parse(obtainedAt)) || Date.parse(obtainedAt) > Date.parse(this.now())) throw new TaskError(400, 'Fecha en que se obtuvo el permiso no válida')
    // Registrar un permiso es una afirmación seria: solo la puede hacer el usuario con su clave.
    const name = example ? 'ejemplo' : this.verifyApprover('usuario', passphrase)
    const id = `perm_${crypto.randomUUID()}`
    this.db.prepare('insert into consents (id, email, business_id, type, evidence, obtained_at, recorded_by, example, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, e, businessId ?? null, type, evidence.trim().slice(0, 1000), new Date(obtainedAt).toISOString(), name, example ? 1 : 0, this.now())
    this.event(null, 'permiso_registrado', `${id} · ${CONSENT_TYPES[type]}${example ? ' (FICTICIO)' : ''}`, name)
    this.reevaluateOpen()
    return this.consent(id)
  }

  consent(id) {
    const c = this.db.prepare('select * from consents where id = ?').get(id)
    return c && { id: c.id, email: c.email, businessId: c.business_id, type: c.type, typeLabel: CONSENT_TYPES[c.type], evidence: c.evidence, obtainedAt: c.obtained_at, recordedBy: c.recorded_by, example: Boolean(c.example), createdAt: c.created_at, withdrawnAt: c.withdrawn_at }
  }

  listConsents() {
    return this.db.prepare('select id from consents order by created_at desc').all().map((r) => this.consent(r.id))
  }

  withdrawConsent(id, actor = 'interfaz') {
    if (!this.consent(id)) throw new TaskError(404, 'Permiso no encontrado')
    this.db.prepare('update consents set withdrawn_at = coalesce(withdrawn_at, ?) where id = ?').run(this.now(), id)
    this.event(null, 'permiso_retirado', id, actor)
    this.reevaluateOpen()
    return this.consent(id)
  }

  activeConsent(email, example) {
    const c = this.db.prepare('select id from consents where email = ? and withdrawn_at is null and example = ? order by obtained_at desc limit 1').get(normEmail(email), example ? 1 : 0)
    return c ? this.consent(c.id) : null
  }

  // Una baja la puede registrar cualquiera (JARVIS incluido). Se guarda solo el hash del correo.
  addSuppression(email, reason = 'Pidió no recibir más correos', actor = 'interfaz') {
    const e = normEmail(email)
    if (!EMAIL_RE.test(e)) throw new TaskError(400, 'Correo no válido')
    this.db.prepare('insert into suppressions (email_hash, reason, created_at) values (?, ?, ?) on conflict(email_hash) do nothing').run(emailHash(e), String(reason).slice(0, 200), this.now())
    this.event(null, 'baja_registrada', String(reason).slice(0, 200), actor)
    this.reevaluateOpen()
    return { suppressed: true }
  }

  // Quitar una baja exige a las dos personas.
  removeSuppression(email, passphrases) {
    const names = this.verifyBoth(passphrases)
    const n = this.db.prepare('delete from suppressions where email_hash = ?').run(emailHash(email)).changes
    if (!n) throw new TaskError(404, 'Ese correo no está en la lista de bajas')
    this.event(null, 'baja_retirada', 'Se quitó una baja', `${names.usuario} + ${names.adulto}`)
    this.reevaluateOpen()
    return { removed: true }
  }

  isSuppressed(email) {
    return Boolean(this.db.prepare('select 1 from suppressions where email_hash = ?').get(emailHash(email)))
  }

  suppressionsCount() {
    return this.db.prepare('select count(*) n from suppressions').get().n
  }

  // ---------- solicitudes de envío ----------
  // Recibe un borrador tal como lo exporta PF EMAIL WRITER (GET /v1/drafts/export).
  prepare(draft, requestedBy = 'api') {
    const errors = []
    const str = (k) => (typeof draft?.[k] === 'string' ? draft[k] : null)
    for (const k of ['draftId', 'businessId', 'recipient', 'subject', 'body', 'hash']) if (!str(k)) errors.push(`falta ${k}`)
    if (!Number.isInteger(draft?.version)) errors.push('falta version')
    if (errors.length) throw new TaskError(400, `Borrador no válido: ${errors.join(', ')}`)
    if (draft.agent && draft.agent !== 'pf-email-writer') throw new TaskError(400, 'El borrador no viene de PF EMAIL WRITER')
    if (draft.status !== 'aprobado') throw new TaskError(400, `El borrador no está aprobado en PF EMAIL WRITER (estado «${draft.status ?? 'desconocido'}»)`)

    // Si ya existe la solicitud de esta versión, no se duplica.
    // (Una prueba en SIMULACIÓN no cuenta como envío: con la cuenta real se crea otra solicitud, que hay que aprobar.)
    const real = !this.provider.account().simulated
    const same = this.db.prepare(`select id from sends where draft_id = ? and draft_version = ? and writer_hash = ?${real ? ` and not (status in ('enviado','incierto') and coalesce(simulated, 0) = 1)` : ''} order by created_at desc limit 1`).get(draft.draftId, draft.version, draft.hash)
    if (same) return { send: this.getSend(same.id), created: false }
    const newer = this.db.prepare('select max(draft_version) v from sends where draft_id = ?').get(draft.draftId).v
    if (newer !== null && newer > draft.version) throw new TaskError(409, `Ya se recibió la versión ${newer} de este borrador: la ${draft.version} está anticuada`)

    const id = `send_${crypto.randomUUID()}`
    const now = this.now()
    tx(this.db, () => {
      // Una versión nueva del mismo borrador sustituye a las solicitudes anteriores que no hayan salido.
      const old = this.db.prepare(`select id from sends where draft_id = ? and status in ('pendiente_aprobacion','aprobado','bloqueado','error')`).all(draft.draftId)
      for (const o of old) {
        this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null').run(now, o.id)
        this.db.prepare("update sends set status = 'bloqueado', reasons_json = ?, updated_at = ? where id = ?")
          .run(JSON.stringify([{ code: 'sustituido', message: `Sustituido por la versión ${draft.version} del borrador` }]), now, o.id)
        this.event(o.id, 'sustituido', `Nueva versión ${draft.version} del borrador; esta solicitud y sus aprobaciones ya no valen`)
      }
      this.db.prepare(`insert into sends (id, business_id, draft_id, draft_version, recipient, subject, body, writer_hash, writer_approval, example, status, requested_by, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente_aprobacion', ?, ?, ?)`)
        .run(id, draft.businessId, draft.draftId, draft.version, draft.recipient, draft.subject, draft.body, draft.hash, JSON.stringify(draft.approval ?? null), draft.example ? 1 : 0, String(requestedBy).slice(0, 80), now, now)
    })
    this.event(id, 'recibido', `Borrador ${draft.draftId} v${draft.version}`, requestedBy)
    this.evaluate(id)
    return { send: this.getSend(id), created: true }
  }

  // Las seis comprobaciones obligatorias (y el límite diario). Devuelve los motivos de bloqueo.
  checks(s) {
    const reasons = []
    const add = (code, message) => reasons.push({ code, message })
    const approval = JSON.parse(s.writer_approval)
    const recomputed = writerHash({ recipient: s.recipient, subject: s.subject, body: s.body })
    // 1 y 2. Destinatario y contenido = versión aprobada en el Writer.
    if (!approval?.valid || approval.version !== s.draft_version) add('sin_aprobacion_writer', 'El borrador no tiene una aprobación válida de esta versión en PF EMAIL WRITER')
    if (recomputed !== s.writer_hash) add('contenido_modificado', 'El destinatario, el asunto o el cuerpo no coinciden con la versión aprobada (el hash no cuadra)')
    else if (approval?.hash !== s.writer_hash) add('aprobacion_otra_version', 'La aprobación del Writer corresponde a otro contenido')
    if (!EMAIL_RE.test(s.recipient)) add('destinatario_no_valido', 'Destinatario no válido')
    const acc = this.provider.account()
    if (s.example && !acc.simulated) add('ejemplo', 'Es un ejemplo ficticio: solo se puede usar en modo simulación')
    // 3. Permiso.
    if (!this.activeConsent(s.recipient, s.example)) add('sin_permiso', 'No hay constancia registrada del permiso de este destinatario para recibir la comunicación')
    // 4. Baja.
    if (this.isSuppressed(s.recipient)) add('baja', 'El destinatario pidió no recibir más mensajes')
    // 5. Duplicado.
    // Con la cuenta real, una prueba en simulación no es un duplicado (no salió ningún correo).
    const dup = this.db.prepare(`select id, status from sends where id != ? and status in ('enviando','enviado','incierto')${acc.simulated ? '' : ' and coalesce(simulated, 0) = 0'}
      and (draft_id = ? or (recipient = ? and writer_hash = ?))`).get(s.id, s.draft_id, s.recipient, s.writer_hash)
    if (dup) add('duplicado', `Ya hay un envío de este borrador o de este mismo correo (${dup.id}, ${dup.status})`)
    // 6. Cuenta autorizada.
    if (!acc.ready) add('cuenta_no_lista', `La cuenta de envío no está configurada: ${acc.problem}`)
    else if (!this.db.prepare('select 1 from account_auth where fingerprint = ? and revoked_at is null').get(acc.fingerprint)) add('cuenta_no_autorizada', 'La cuenta de envío no está autorizada (Configuración de la cuenta)')
    if (!acc.simulated && this.sentToday() >= this.config.maxPerDay) add('limite_diario', `Se alcanzó el máximo de ${this.config.maxPerDay} envíos reales hoy`)
    return reasons
  }

  // Lo que aprueban las personas: contenido exacto + permiso + cuenta. Si algo cambia, cambia el hash.
  sendHash(s, consent, acc) {
    return sha256(JSON.stringify({ sendId: s.id, recipient: s.recipient, subject: s.subject, body: s.body, draftId: s.draft_id, draftVersion: s.draft_version, writerHash: s.writer_hash, permissionId: consent?.id ?? null, account: acc.fingerprint }))
  }

  evaluate(id) {
    const s = this.db.prepare('select * from sends where id = ?').get(id)
    // «error» se queda así hasta que alguien lo vuelva a preparar (retryAfterError).
    if (!s || FINAL.includes(s.status) || s.status === 'error') return
    if (s.status === 'bloqueado' && JSON.parse(s.reasons_json).some((r) => r.code === 'sustituido')) return
    const reasons = this.checks(s)
    const acc = this.provider.account()
    const consent = this.activeConsent(s.recipient, s.example)
    const hash = this.sendHash(s, consent, acc)
    const now = this.now()
    // Aprobaciones sobre otro hash (contenido, permiso o cuenta distintos) dejan de valer.
    const revoked = this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null and send_hash != ?').run(now, id, hash).changes
    if (revoked) this.event(id, 'aprobacion_anulada', 'Cambió el destinatario, el contenido, el permiso o la cuenta: hay que volver a aprobar')
    let status = 'pendiente_aprobacion'
    if (reasons.length) {
      status = 'bloqueado'
      // Si algo lo bloquea (baja, permiso retirado, cuenta revocada…), las aprobaciones se pierden:
      // cuando se resuelva, las personas tienen que volver a revisarlo y aprobarlo.
      const lost = this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null').run(now, id).changes
      if (lost) this.event(id, 'aprobacion_anulada', 'El envío quedó bloqueado: cuando se resuelva habrá que volver a aprobarlo')
    } else if (this.validApprovals(id, hash).length === 2) status = 'aprobado'
    this.db.prepare('update sends set status = ?, reasons_json = ?, permission_id = ?, account_fp = ?, send_hash = ?, updated_at = ? where id = ?')
      .run(status, JSON.stringify(reasons), consent?.id ?? null, acc.fingerprint, hash, now, id)
    if (status !== s.status) this.event(id, status, reasons.map((r) => r.message).join(' · ') || ({ pendiente_aprobacion: 'Listo para revisar y aprobar', aprobado: 'Aprobado por las dos personas' }[status] ?? ''))
  }

  reevaluateOpen() {
    for (const r of this.db.prepare("select id from sends where status in ('pendiente_aprobacion','aprobado','bloqueado')").all()) this.evaluate(r.id)
  }

  validApprovals(id, hash) {
    return this.db.prepare('select role, name, approved_at from approvals where send_id = ? and send_hash = ? and revoked_at is null').all(id, hash)
  }

  // Aprobación de UNA persona. La interfaz muestra destinatario, asunto, mensaje y permiso antes de pedir la clave.
  approve(id, { role, passphrase, sendHash }) {
    if (!ROLES[role]) throw new TaskError(400, 'role debe ser usuario o adulto')
    this.evaluate(id)
    const s = this.requireSend(id)
    if (s.status !== 'pendiente_aprobacion' && s.status !== 'aprobado') throw new TaskError(409, `No se puede aprobar un envío en estado «${s.status}»${s.status === 'bloqueado' ? `: ${JSON.parse(s.reasons_json).map((r) => r.message).join(' · ')}` : ''}`)
    if (sendHash !== s.send_hash) throw new TaskError(409, 'Lo que has revisado ya no coincide con el envío actual. Vuelve a cargarlo y revísalo de nuevo.')
    const name = this.verifyApprover(role, passphrase)
    tx(this.db, () => {
      this.db.prepare('update approvals set revoked_at = ? where send_id = ? and role = ? and revoked_at is null').run(this.now(), id, role)
      this.db.prepare('insert into approvals (send_id, role, name, send_hash, approved_at) values (?, ?, ?, ?, ?)').run(id, role, name, s.send_hash, this.now())
    })
    this.event(id, 'aprobacion', `${ROLES[role]} aprueba (${s.send_hash.slice(0, 12)})`, name)
    this.evaluate(id)
    return this.getSend(id)
  }

  // Cualquiera puede retirar las aprobaciones de un envío que todavía no ha salido.
  cancelApprovals(id, actor = 'interfaz') {
    const s = this.requireSend(id)
    if (FINAL.includes(s.status)) throw new TaskError(409, `El envío ya está en estado «${s.status}»`)
    this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null').run(this.now(), id)
    this.event(id, 'aprobacion_retirada', 'Aprobaciones retiradas', actor)
    this.evaluate(id)
    return this.getSend(id)
  }

  // Envía. Vuelve a comprobarlo todo justo antes. Nunca reintenta solo.
  async send(id, actor = 'interfaz') {
    this.evaluate(id)
    const s = this.requireSend(id)
    if (s.status !== 'aprobado') {
      const why = s.status === 'bloqueado' ? JSON.parse(s.reasons_json).map((r) => r.message).join(' · ') : s.status === 'pendiente_aprobacion' ? 'faltan las aprobaciones del usuario y del adulto responsable' : `está en estado «${s.status}»`
      throw new TaskError(409, `No se puede enviar: ${why}`)
    }
    const acc = this.provider.account()
    const now = this.now()
    // Paso a «enviando» de forma atómica: dos peticiones a la vez no pueden enviar dos veces.
    const claimed = this.db.prepare("update sends set status = 'enviando', provider = ?, simulated = ?, attempt_at = ?, updated_at = ? where id = ? and status = 'aprobado'").run(acc.provider, acc.simulated ? 1 : 0, now, now, id).changes
    if (!claimed) throw new TaskError(409, 'Otro proceso está enviando este correo')
    this.event(id, 'enviando', `${acc.provider}${acc.simulated ? ' (SIMULACIÓN)' : ''} → ${s.recipient}`, actor)
    let r
    try {
      r = await this.provider.send({ to: s.recipient, subject: s.subject, text: s.body, idempotencyKey: `pf-email-sender/${id}` })
    } catch {
      r = { outcome: 'incierto', detail: 'Error inesperado al hablar con el proveedor' }
    }
    const status = { aceptado: 'enviado', rechazado: 'error', incierto: 'incierto' }[r.outcome] ?? 'incierto'
    const result = { outcome: r.outcome, accepted: r.outcome === 'aceptado', messageId: r.messageId ?? null, httpStatus: r.status ?? null, detail: redact(r.detail), simulated: acc.simulated, at: this.now() }
    this.db.prepare('update sends set status = ?, provider_id = ?, provider_json = ?, sent_at = ?, updated_at = ? where id = ?')
      .run(status, r.messageId ?? null, JSON.stringify(result), status === 'enviado' ? this.now() : null, this.now(), id)
    this.event(id, status, result.detail, actor)
    return this.getSend(id)
  }

  // Al arrancar el servidor: lo que quedó «enviando» (el proceso se cortó a mitad) pudo haber salido o no.
  // Pasa a «incierto» para que alguien lo compruebe; nunca se reenvía solo.
  recoverInterrupted() {
    const rows = this.db.prepare("select id from sends where status = 'enviando'").all()
    for (const { id } of rows) {
      const detail = 'El servicio se detuvo mientras se enviaba: no se sabe si salió. Compruébalo con el proveedor.'
      this.db.prepare("update sends set status = 'incierto', provider_json = ?, updated_at = ? where id = ? and status = 'enviando'").run(JSON.stringify({ outcome: 'incierto', accepted: false, messageId: null, httpStatus: null, detail, at: this.now() }), this.now(), id)
      this.event(id, 'incierto', detail)
    }
    return rows.length
  }

  // Resultado incierto: primero se pregunta al proveedor. Solo si consta con seguridad que NO salió,
  // la solicitud vuelve a «pendiente de aprobación» (hay que aprobar de nuevo para enviarla).
  async verify(id, actor = 'interfaz') {
    const s = this.requireSend(id)
    if (s.status !== 'incierto') throw new TaskError(409, 'Solo se comprueban envíos con resultado incierto')
    const r = await this.provider.verify({ to: s.recipient, subject: s.subject, attemptAt: s.attempt_at, idempotencyKey: `pf-email-sender/${id}` })
    const prev = JSON.parse(s.provider_json ?? '{}')
    if (r.found) {
      const result = { ...prev, outcome: 'aceptado', accepted: true, messageId: r.messageId, lastEvent: r.lastEvent ?? null, detail: redact(r.detail), verifiedAt: this.now() }
      this.db.prepare("update sends set status = 'enviado', provider_id = ?, provider_json = ?, sent_at = ?, updated_at = ? where id = ?").run(r.messageId, JSON.stringify(result), s.attempt_at, this.now(), id)
      this.event(id, 'enviado', `Comprobado: ${r.detail}`, actor)
    } else if (r.certain) {
      this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null').run(this.now(), id)
      this.db.prepare("update sends set status = 'pendiente_aprobacion', provider_json = ?, updated_at = ? where id = ?").run(JSON.stringify({ ...prev, verifiedAt: this.now(), detail: redact(r.detail) }), this.now(), id)
      this.event(id, 'comprobado_no_enviado', `${r.detail}. Hay que volver a aprobarlo para enviarlo.`, actor)
      this.evaluate(id)
    } else {
      this.event(id, 'sigue_incierto', r.detail, actor)
    }
    return this.getSend(id)
  }

  // Tras un rechazo del proveedor (no se envió), se puede volver a preparar: exige aprobar otra vez.
  retryAfterError(id, actor = 'interfaz') {
    const s = this.requireSend(id)
    if (s.status !== 'error') throw new TaskError(409, 'Solo se rehacen envíos en estado «error» (rechazados por el proveedor)')
    this.db.prepare('update approvals set revoked_at = ? where send_id = ? and revoked_at is null').run(this.now(), id)
    this.db.prepare("update sends set status = 'pendiente_aprobacion', updated_at = ? where id = ?").run(this.now(), id)
    this.event(id, 'preparado_de_nuevo', 'Tras el error, vuelve a necesitar las dos aprobaciones', actor)
    this.evaluate(id)
    return this.getSend(id)
  }

  // Estado posterior en el proveedor (p. ej. delivered, bounced). Nunca significa «leído».
  async refreshProviderStatus(id) {
    const s = this.requireSend(id)
    if (s.status !== 'enviado' || !s.provider_id) throw new TaskError(409, 'Solo para envíos aceptados por el proveedor')
    const r = await this.provider.lookup(s.provider_id)
    if (!r) throw new TaskError(502, 'No se pudo consultar el proveedor')
    const prev = JSON.parse(s.provider_json ?? '{}')
    this.db.prepare('update sends set provider_json = ?, updated_at = ? where id = ?').run(JSON.stringify({ ...prev, lastEvent: r.lastEvent, lastEventAt: this.now() }), this.now(), id)
    return this.getSend(id)
  }

  requireSend(id) {
    const s = this.db.prepare('select * from sends where id = ?').get(id)
    if (!s) throw new TaskError(404, 'Envío no encontrado')
    return s
  }

  getSend(id) {
    const s = this.requireSend(id)
    const consent = s.permission_id ? this.consent(s.permission_id) : null
    const approvals = this.db.prepare('select role, name, send_hash, approved_at, revoked_at from approvals where send_id = ? order by approved_at').all(id)
    return {
      id: s.id, agent: AGENT_ID, status: s.status, example: Boolean(s.example),
      businessId: s.business_id, draftId: s.draft_id, draftVersion: s.draft_version,
      recipient: s.recipient, subject: s.subject, body: s.body,
      writerHash: s.writer_hash, writerApproval: JSON.parse(s.writer_approval), sendHash: s.send_hash,
      reasons: JSON.parse(s.reasons_json),
      permission: consent && { id: consent.id, type: consent.type, typeLabel: consent.typeLabel, evidence: consent.evidence, obtainedAt: consent.obtainedAt, recordedBy: consent.recordedBy, example: consent.example, withdrawnAt: consent.withdrawnAt },
      approvals: approvals.map((a) => ({ role: a.role, name: a.name, approvedAt: a.approved_at, valid: !a.revoked_at && a.send_hash === s.send_hash && !['error'].includes(s.status), revokedAt: a.revoked_at, sendHash: a.send_hash })),
      account: s.account_fp, provider: s.provider, simulated: s.simulated === null ? null : Boolean(s.simulated),
      providerResult: s.provider_json ? JSON.parse(s.provider_json) : null,
      requestedBy: s.requested_by, createdAt: s.created_at, updatedAt: s.updated_at, attemptAt: s.attempt_at, sentAt: s.sent_at,
    }
  }

  listSends({ status, statuses } = {}) {
    const list = statuses ?? (status ? [status] : null)
    const rows = list
      ? this.db.prepare(`select id from sends where status in (${list.map(() => '?').join(',')}) order by created_at desc limit 2000`).all(...list)
      : this.db.prepare('select id from sends order by created_at desc limit 2000').all()
    return rows.map((r) => this.getSend(r.id))
  }

  // Historial (JSON y CSV). Sin cuerpo del mensaje ni credenciales.
  historyRows() {
    return this.listSends().map((s) => ({
      sendId: s.id, businessId: s.businessId, recipient: s.recipient, subject: s.subject, status: s.status,
      createdAt: s.createdAt, attemptAt: s.attemptAt, sentAt: s.sentAt, draftId: s.draftId, draftVersion: s.draftVersion,
      writerApproval: s.writerApproval ? { version: s.writerApproval.version, approvedBy: s.writerApproval.approvedBy, approvedAt: s.writerApproval.approvedAt, hash: s.writerApproval.hash } : null,
      approvals: s.approvals.map((a) => ({ role: a.role, name: a.name, approvedAt: a.approvedAt, valid: a.valid })),
      permission: s.permission ? { id: s.permission.id, type: s.permission.type, obtainedAt: s.permission.obtainedAt, evidence: s.permission.evidence } : null,
      provider: s.provider, simulated: s.simulated,
      providerResult: s.providerResult ? { outcome: s.providerResult.outcome, acceptedByProvider: s.providerResult.accepted, messageId: s.providerResult.messageId, lastEvent: s.providerResult.lastEvent ?? null, detail: s.providerResult.detail } : null,
      blockReasons: s.reasons.map((r) => r.message),
      example: s.example,
    }))
  }

  events(limit = 300) {
    return this.db.prepare('select * from events order by id desc limit ?').all(Math.min(limit, 5000)).map((e) => ({ at: e.at, sendId: e.send_id, action: e.action, detail: e.detail, actor: e.actor }))
  }

  // ---------- tareas para JARVIS ----------
  // Solo preparan solicitudes (quedan pendientes de aprobación humana). Ninguna tarea envía ni aprueba.
  runTask({ type = 'preparar_envios', drafts, requestedBy = 'api' }) {
    if (type !== 'preparar_envios') throw new TaskError(400, 'Única tarea disponible: preparar_envios (este agente no permite enviar ni aprobar mediante tareas)')
    if (!Array.isArray(drafts) || !drafts.length) throw new TaskError(400, 'drafts debe ser una lista de borradores exportados por PF EMAIL WRITER')
    if (drafts.length > 100) throw new TaskError(400, 'Máximo 100 borradores por tarea')
    const results = drafts.map((d) => {
      try {
        const { send, created } = this.prepare(d, requestedBy)
        return { draftId: d.draftId, sendId: send.id, created, status: send.status, reasons: send.reasons }
      } catch (e) {
        if (!(e instanceof TaskError)) throw e
        return { draftId: d?.draftId ?? null, sendId: null, created: false, status: 'rechazado', reasons: [{ code: 'entrada', message: e.message }] }
      }
    })
    const id = `task_${crypto.randomUUID()}`
    const status = results.every((r) => r.sendId) ? 'completado' : results.some((r) => r.sendId) ? 'parcial' : 'error'
    this.db.prepare('insert into tasks (id, type, status, requested_by, result_json, created_at) values (?, ?, ?, ?, ?, ?)').run(id, type, status, String(requestedBy).slice(0, 80), JSON.stringify(results), this.now())
    this.event(null, 'tarea', `${id}: ${results.length} borrador(es), ${status}`, requestedBy)
    return this.getTask(id)
  }

  getTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) throw new TaskError(404, 'Tarea no encontrada')
    const results = JSON.parse(t.result_json).map((r) => (r.sendId ? { ...r, status: this.requireSend(r.sendId).status } : r))
    return { id: t.id, agent: AGENT_ID, type: t.type, status: t.status, requestedBy: t.requested_by, createdAt: t.created_at, results, note: 'Los envíos quedan pendientes de la aprobación humana (usuario y adulto responsable) en la interfaz.' }
  }
}
