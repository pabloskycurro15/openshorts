// Comprobaciones comunes a cualquier tipo de trabajo.
import { fold, snippet, words } from '../content.js'
import { extractRequirements, verifyConstraint, verifyRequirement } from '../requirements.js'

export const pass = (detail, extra = {}) => ({ status: 'superada', detail, issues: [], ...extra })
export const fail = (detail, issues, extra = {}) => ({ status: 'fallida', detail, issues, ...extra })
export const unverifiable = (detail, issues = [], extra = {}) => ({ status: 'no_verificable', detail, issues, ...extra })
export const na = (detail) => ({ status: 'no_aplica', detail, issues: [] })

const TEXT_TYPES = ['documento', 'email', 'propuesta', 'presupuesto', 'investigacion', 'analisis', 'diseno', 'generico']
const DEFAULT_FORMAT = { web: 'html' }

// Patrones de credenciales. La evidencia nunca muestra la clave entera.
const SECRETS = [
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g, 'clave de API (sk-…)'],
  [/\bre_[A-Za-z0-9_]{20,}/g, 'clave de Resend (re_…)'],
  [/\bAKIA[0-9A-Z]{16}\b/g, 'clave de AWS'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/g, 'token de GitHub'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, 'token de Slack'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, 'clave de Google'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, 'clave privada'],
  [/\b(?:password|passwd|contrase[ñn]a|api[_-]?key|secret|token)\s*[:=]\s*["']?[^\s"'<>]{8,}/gi, 'contraseña o clave escrita en claro'],
]
export const redact = (s) => (s.length <= 8 ? '••••' : `${s.slice(0, 4)}••••${s.slice(-2)}`)

const PERSONAL = [
  [/\b\d{8}[A-HJ-NP-TV-Z]\b/g, 'DNI'],
  [/\b[XYZ]\d{7}[A-HJ-NP-TV-Z]\b/g, 'NIE'],
  [/\bES\d{2}(?:\s?\d{4}){5}\b/g, 'IBAN'],
  [/\b(?:\d{4}[ -]?){3}\d{4}\b/g, 'número de tarjeta'],
]

// Afirmaciones que necesitan fuente (o no deberían hacerse).
const CLAIMS = [
  [/\b(?:el|la|los|las)\s+(?:mejor(?:es)?|n[uú]mero\s+uno|l[ií]der(?:es)?)\b/gi, 'superlativo sin respaldo'],
  [/\bgarantiza(?:do|da|mos|n)?\b|\bgarant[ií]a\s+(?:total|absoluta)\b/gi, 'garantía'],
  [/\b\d+(?:[.,]\d+)?\s?%/g, 'porcentaje'],
  [/\bm[aá]s de\s+\d[\d.]*\s+(?:clientes|negocios|empresas|proyectos|usuarios|a[nñ]os)\b/gi, 'cifra de experiencia o clientes'],
  [/\b(?:aumenta|duplica|triplica|multiplica)(?:r[aá]s?|mos)?\s+(?:tus|sus|vuestras?|las)\s+\w+/gi, 'promesa de resultados'],
]
const SOURCED = /(https?:\/\/|\bfuente\b|\bseg[uú]n\b|\bdatos de\b|\bestudio\b|\binforme\b|\[\d+\])/i

export const GENERAL = [
  {
    id: 'resultado_presente', label: 'Hay un resultado que revisar', criterion: 'integridad', types: ['*'],
    run: (ctx) => (ctx.text.length >= 1 || ctx.html || ctx.items?.length
      ? pass(Object.keys(ctx.files).length && ctx.format === 'vacio' ? `${Object.keys(ctx.files).length} archivo(s), ${ctx.text.length} caracteres de texto` : `Resultado de ${ctx.text.length} caracteres (${ctx.format})`)
      : fail('El resultado está vacío', [{ severity: 'critico', essential: true, key: 'vacio', description: 'El resultado entregado está vacío', evidence: 'No hay texto, HTML, archivos ni elementos', location: 'resultado', fix: 'Entregar el trabajo completo' }])),
  },
  {
    id: 'formato', label: 'Formato de entrega', criterion: 'cumplimiento', types: ['*'],
    run: (ctx) => {
      const want = ctx.request.format ?? DEFAULT_FORMAT[ctx.workType]
      if (!want) return na('El encargo no pide un formato concreto')
      const got = ctx.html && want === 'html' ? 'html' : ctx.format
      if (got === want || (want === 'texto' && ['texto', 'markdown'].includes(got))) return pass(`Formato ${got}, el pedido`)
      return fail(`Se pidió ${want} y se entregó ${got}`, [{ severity: 'critico', essential: Boolean(ctx.request.format), key: 'formato', description: `El formato entregado (${got}) no es el solicitado (${want})`, evidence: `Formato detectado: ${got}`, location: 'resultado', fix: `Entregar el resultado en formato ${want}` }])
    },
  },
  {
    id: 'requisitos', label: 'Requisitos del encargo', criterion: 'cumplimiento', types: ['*'],
    run: (ctx) => {
      const { requirements } = extractRequirements(ctx.request)
      if (!requirements.length) return unverifiable('El encargo no tiene requisitos comprobables', [], { requirements: [] })
      const rows = requirements.map((r, i) => ({ index: i + 1, ...r, ...verifyRequirement(r, ctx) }))
      const issues = []
      for (const r of rows) {
        if (r.status === 'incumplido') {
          issues.push({ severity: r.essential ? 'critico' : 'alto', essential: r.essential, key: `req:${fold(r.text)}`, description: `Requisito no cumplido: «${r.text}»`, evidence: r.evidence, location: 'requisitos', fix: `Implementar: ${r.text}` })
        } else if (r.status === 'no_encontrado') {
          issues.push({ severity: r.essential ? 'critico' : 'alto', key: `req:${fold(r.text)}`, description: `No se encuentra en el resultado el requisito «${r.text}»`, evidence: r.evidence, location: 'requisitos', fix: `Añadir o completar: ${r.text}` })
        }
      }
      const ok = rows.filter((r) => r.status === 'cumplido').length
      const pending = rows.filter((r) => r.status === 'no_verificable').length
      const detail = `${ok} de ${rows.length} cumplidos${pending ? ` · ${pending} sin poder verificar` : ''}`
      if (issues.length) return fail(detail, issues, { requirements: rows })
      return pending ? unverifiable(detail, [], { requirements: rows }) : pass(detail, { requirements: rows })
    },
  },
  {
    id: 'restricciones', label: 'Restricciones del encargo', criterion: 'cumplimiento', types: ['*'],
    run: (ctx) => {
      const { constraints } = extractRequirements(ctx.request)
      if (!constraints.length) return na('El encargo no tiene restricciones')
      const rows = constraints.map((c) => ({ text: c, ...verifyConstraint(c, ctx) }))
      const bad = rows.filter((r) => r.status === 'incumplido')
      const detail = `${rows.filter((r) => r.status === 'cumplido').length} de ${rows.length} respetadas`
      if (bad.length) return fail(detail, bad.map((r) => ({ severity: 'alto', key: `res:${fold(r.text)}`, description: `No respeta la restricción «${r.text}»`, evidence: r.evidence, location: 'restricciones', fix: `Corregir para cumplir: ${r.text}` })), { constraints: rows })
      return rows.some((r) => r.status === 'no_verificable') ? unverifiable(detail, [], { constraints: rows }) : pass(detail, { constraints: rows })
    },
  },
  {
    id: 'marcadores', label: 'Textos de relleno o sin terminar', criterion: 'integridad', types: ['*'],
    run: (ctx) => {
      const issues = []
      const add = (re, severity, what) => {
        const m = re.exec(ctx.text)
        if (m) issues.push({ severity, key: `marca:${what}`, description: `Queda ${what} en el resultado`, evidence: `«${snippet(ctx.text, m.index)}»`, location: 'contenido', fix: 'Sustituirlo por el contenido definitivo' })
      }
      add(/lorem ipsum/i, 'alto', 'texto de relleno (lorem ipsum)')
      add(/\b(TODO|FIXME|XXX)\b/, 'medio', 'una tarea pendiente (TODO/FIXME)')
      add(/\{\{\s*[\w.]+\s*\}\}/, 'medio', 'una variable de plantilla sin rellenar ({{…}})')
      add(/\[(?:nombre|empresa|ciudad|fecha|tel[eé]fono|correo|email|insertar[^\]]*)\]/i, 'bajo', 'un hueco por rellenar ([…])')
      return issues.length ? fail(`${issues.length} marca(s) sin terminar`, issues) : pass('Sin textos de relleno ni marcadores')
    },
  },
  {
    id: 'credenciales', label: 'Credenciales expuestas', criterion: 'exactitud', types: ['*'],
    run: (ctx) => {
      const all = [ctx.text, ctx.html, ...Object.values(ctx.files)].join('\n')
      const issues = []
      for (const [re, what] of SECRETS) for (const m of all.matchAll(re)) {
        issues.push({ severity: 'critico', key: `secreto:${what}`, description: `Hay una ${what} escrita en el resultado`, evidence: `«${redact(m[0])}» (oculta)`, location: 'contenido', fix: 'Quitarla, moverla a variables de entorno y cambiarla (puede estar comprometida)' })
        break
      }
      return issues.length ? fail(`${issues.length} posible(s) credencial(es)`, issues) : pass('No se ven credenciales')
    },
  },
  {
    id: 'datos_personales', label: 'Datos personales sensibles', criterion: 'exactitud', types: ['*'],
    run: (ctx) => {
      const issues = []
      for (const [re, what] of PERSONAL) {
        const m = re.exec(ctx.text)
        re.lastIndex = 0
        if (m) issues.push({ severity: 'alto', key: `personal:${what}`, description: `Aparece un posible ${what}`, evidence: `«${redact(m[0])}» (oculto)`, location: 'contenido', fix: 'Quitarlo salvo que sea imprescindible y esté justificado (RGPD)' })
      }
      return issues.length ? fail(`${issues.length} dato(s) sensibles`, issues) : pass('Sin DNI, NIE, IBAN ni tarjetas')
    },
  },
  {
    id: 'afirmaciones', label: 'Afirmaciones sin verificar', criterion: 'exactitud', types: TEXT_TYPES.concat(['web']),
    run: (ctx) => {
      const sentences = ctx.text.split(/(?<=[.!?])\s+|\n+/)
      const issues = []
      for (const s of sentences) {
        if (SOURCED.test(s)) continue
        for (const [re, what] of CLAIMS) {
          re.lastIndex = 0
          const m = re.exec(s)
          // Un porcentaje de pago, IVA o descuento no es una afirmación que necesite fuente.
          if (m && what === 'porcentaje' && /(iva|pago|descuento|anticipo|entrega|al empezar|impuesto|tax|comision|interes)/i.test(fold(s))) continue
          if (m) {
            // Todas las afirmaciones de la frase (superlativo, cifra y garantía pueden ir juntas).
            issues.push({ severity: ctx.workType === 'analisis' && what === 'porcentaje' ? 'alto' : 'medio', key: `afirmacion:${fold(m[0])}`, description: `Afirmación sin fuente (${what}): «${m[0]}»`, evidence: `«${s.trim().slice(0, 160)}»`, location: 'contenido', fix: 'Citar la fuente o quitar/suavizar la afirmación' })
          }
        }
        if (issues.length >= 8) break
      }
      return issues.length ? fail(`${issues.length} afirmación(es) sin fuente`, issues) : pass('No hay superlativos, garantías ni cifras sin fuente')
    },
  },
  {
    id: 'claridad', label: 'Claridad de la redacción', criterion: 'claridad', types: ['documento', 'email', 'propuesta', 'investigacion', 'analisis', 'diseno'],
    run: (ctx) => {
      const prose = ctx.text.split(/\n{2,}/).join(' ')
      const sentences = prose.split(/(?<=[.!?])\s+/).filter((s) => words(s).length >= 3)
      if (sentences.length < 2) return unverifiable('Texto demasiado corto para medir la claridad')
      const avg = sentences.reduce((a, s) => a + words(s).length, 0) / sentences.length
      const long = sentences.filter((s) => words(s).length > 40)
      const issues = []
      if (avg > 28) issues.push({ severity: 'medio', key: 'frases-largas', description: `Frases muy largas (media de ${Math.round(avg)} palabras)`, evidence: `${sentences.length} frases analizadas`, location: 'redacción', fix: 'Dividir las frases; apuntar a 15–25 palabras' })
      else if (long.length) issues.push({ severity: 'bajo', key: 'frase-larga', description: `${long.length} frase(s) de más de 40 palabras`, evidence: `«${long[0].slice(0, 120)}…»`, location: 'redacción', fix: 'Dividirlas en frases más cortas' })
      const caps = (ctx.text.match(/\b[A-ZÁÉÍÓÚÑ]{5,}\b/g) ?? []).filter((w) => !/^(DEMO|FICTICIO|LSSI|RGPD|HTML|JSON|IVA|PWA|API|URL|EJEMPLO)$/.test(w))
      if (caps.length >= 3) issues.push({ severity: 'bajo', key: 'mayusculas', description: 'Abuso de mayúsculas', evidence: caps.slice(0, 5).join(', '), location: 'redacción', fix: 'Usar mayúsculas solo donde corresponda' })
      return issues.length ? fail(`Media de ${Math.round(avg)} palabras por frase`, issues) : pass(`Media de ${Math.round(avg)} palabras por frase`)
    },
  },
  {
    id: 'pruebas', label: 'Pruebas automáticas aportadas', criterion: 'funcionalidad', types: ['app', 'web', 'automatizacion'],
    run: (ctx) => {
      const t = ctx.artifacts.tests
      if (!t) {
        const sev = ctx.workType === 'app' ? 'medio' : 'bajo'
        return unverifiable('No se han aportado resultados de pruebas: el funcionamiento no está verificado', [{ severity: sev, key: 'sin-pruebas', description: 'No se han aportado resultados de pruebas', evidence: 'artifacts.tests vacío', location: 'pruebas', fix: 'Ejecutar las pruebas y adjuntar el resultado (aprobadas, fallidas y errores)' }])
      }
      const passed = Number(t.passed ?? 0)
      const failed = Number(t.failed ?? 0)
      if (failed > 0) {
        const names = (t.failures ?? []).slice(0, 5).map((f) => `${f.name}${f.message ? `: ${String(f.message).slice(0, 100)}` : ''}`)
        return fail(`${failed} de ${passed + failed} pruebas fallan`, [{ severity: passed === 0 ? 'critico' : 'alto', key: 'pruebas-fallan', description: `${failed} prueba(s) fallan`, evidence: names.join(' | ') || `${failed} fallidas`, location: 'pruebas', fix: 'Corregir los fallos y volver a ejecutar las pruebas' }])
      }
      return passed > 0 ? pass(`${passed} prueba(s) superadas${t.command ? ` (${t.command})` : ''}`) : unverifiable('El informe de pruebas no tiene pruebas ejecutadas')
    },
  },
  {
    id: 'datos_demo', label: 'Datos de demostración', criterion: 'exactitud', types: ['*'],
    run: (ctx) => {
      const demo = ctx.json?.example === true || (ctx.items ?? []).some((i) => i.example === true) || /\[DEMO\]|\bFICTICI[OA]\b|PRECIO DE EJEMPLO/.test(ctx.text)
      if (!demo) return pass('No contiene datos marcados como de demostración')
      if (ctx.request.demo || ctx.example) return pass('Contiene datos de demostración, y el encargo es de demostración')
      return fail('Contiene datos de demostración o ficticios', [{ severity: 'alto', key: 'demo', description: 'El resultado contiene datos FICTICIOS o de ejemplo y el encargo es real', evidence: 'Marcas [DEMO], FICTICIO, PRECIO DE EJEMPLO o example: true', location: 'datos', fix: 'Repetir el trabajo con datos reales' }])
    },
  },
]
