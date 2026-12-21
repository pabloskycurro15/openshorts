// Hashes y claves de aprobadores. Las claves se guardan con scrypt (sal aleatoria), nunca en claro.
import crypto from 'node:crypto'

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')
export const normEmail = (s) => String(s ?? '').trim().toLowerCase()
export const emailHash = (e) => sha256(`pf-email-sender:${normEmail(e)}`)

// El mismo cálculo que PF EMAIL WRITER: sha256(JSON.stringify({recipient, subject, body})).
export const writerHash = ({ recipient, subject, body }) => sha256(JSON.stringify({ recipient, subject, body }))

export function hashPassphrase(pass, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pass, salt, 32).toString('hex') }
}

export function checkPassphrase(pass, { salt, hash }) {
  if (typeof pass !== 'string' || !pass) return false
  const got = crypto.scryptSync(pass, salt, 32)
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'))
}

// Quita de cualquier texto que vaya a registros lo que parezca una credencial.
export const redact = (s) => String(s ?? '').replace(/Bearer\s+\S+/gi, 'Bearer [oculto]').replace(/\bre_[A-Za-z0-9_]{8,}\b/g, '[clave oculta]').slice(0, 500)
