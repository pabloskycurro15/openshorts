// Afirmaciones que necesitan fuente (o no deberían hacerse). Las usan la comprobación general y las restricciones «no inventar…».
import { fold } from './content.js'

const CLAIMS = [
  [/\b(?:el|la|los|las)\s+(?:mejor(?:es)?|n[uú]mero\s+uno|l[ií]der(?:es)?)\b/gi, 'superlativo sin respaldo'],
  [/\bgarantiza(?:do|da|mos|n)?\b|\bgarant[ií]a\s+(?:total|absoluta)\b/gi, 'garantía'],
  [/\b\d+(?:[.,]\d+)?\s?%/g, 'porcentaje'],
  [/\bm[aá]s de\s+\d[\d.]*\s+(?:clientes|negocios|empresas|proyectos|usuarios|a[nñ]os)\b/gi, 'cifra de experiencia o clientes'],
  [/\b(?:aumenta|duplica|triplica|multiplica)(?:r[aá]s?|mos)?\s+(?:tus|sus|vuestras?|las)\s+\w+/gi, 'promesa de resultados'],
]
const SOURCED = /(https?:\/\/|\bfuente\b|\bseg[uú]n\b|\bdatos de\b|\bestudio\b|\binforme\b|\[\d+\])/i
// «No se garantizan resultados», «sin prometer…»: lo contrario de una promesa.
const NEGATED = /\b(no|nunca|jamas|sin|ni|tampoco)\b[^.;:]{0,40}$/

export function unsourcedClaims(text, max = 8) {
  const out = []
  for (const s of String(text).split(/(?<=[.!?])\s+|\n+/)) {
    if (SOURCED.test(s)) continue
    for (const [re, what] of CLAIMS) {
      re.lastIndex = 0
      const m = re.exec(s)
      if (!m) continue
      // Un porcentaje de pago, IVA o descuento no es una afirmación que necesite fuente.
      if (what === 'porcentaje' && /(iva|pago|descuento|anticipo|entrega|al empezar|impuesto|tax|comision|interes)/i.test(fold(s))) continue
      if (['garantía', 'promesa de resultados'].includes(what) && NEGATED.test(fold(s.slice(0, m.index)))) continue
      out.push({ match: m[0], what, sentence: s.trim() })
    }
    if (out.length >= max) break
  }
  return out
}
