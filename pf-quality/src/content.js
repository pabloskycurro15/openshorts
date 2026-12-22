// Normaliza lo que llega a revisión (venga del agente que venga) a un contexto común.
export class InputError extends Error {}

export const WORK_TYPES = {
  web: 'Página web',
  app: 'Aplicación / PWA',
  documento: 'Documento o informe',
  email: 'Correo electrónico',
  propuesta: 'Propuesta comercial',
  presupuesto: 'Presupuesto',
  investigacion: 'Investigación',
  analisis: 'Análisis de datos',
  diseno: 'Diseño o contenido',
  automatizacion: 'Automatización o flujo de trabajo',
  generico: 'Resultado de otro agente',
}
export const FORMATS = ['html', 'json', 'csv', 'markdown', 'texto']

// Quita tildes y pasa a minúsculas: para comparar textos sin fallos por acentos.
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean)
export const snippet = (text, index, len = 90) => {
  const t = String(text)
  const start = Math.max(0, index - 30)
  return `${start ? '…' : ''}${t.slice(start, start + len).replace(/\s+/g, ' ').trim()}${start + len < t.length ? '…' : ''}`
}

export function detectFormat(raw) {
  if (raw && typeof raw === 'object') return 'json'
  const s = String(raw ?? '').trim()
  if (!s) return 'vacio'
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s)
      return 'json'
    } catch {
      // no es JSON válido
    }
  }
  if (/<!doctype html|<html[\s>]|<body[\s>]|<div[\s>]/i.test(s)) return 'html'
  const lines = s.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length >= 2) {
    for (const sep of [';', ',', '\t']) {
      const n = lines[0].split(sep).length
      if (n >= 3 && lines.slice(0, 5).every((l) => l.split(sep).length === n)) return 'csv'
    }
  }
  if (/^#{1,6}\s|^\s*[-*]\s|\*\*[^*]+\*\*/m.test(s)) return 'markdown'
  return 'texto'
}

// Todo el texto de un JSON (valores de cadena), para buscar requisitos y afirmaciones.
export function flatten(value, out = [], depth = 0) {
  if (depth > 12 || out.length > 20000) return out
  if (typeof value === 'string') out.push(value)
  else if (typeof value === 'number' || typeof value === 'boolean') out.push(String(value))
  else if (Array.isArray(value)) for (const v of value) flatten(v, out, depth + 1)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) flatten(v, out, depth + 1)
  return out
}

const htmlToText = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

// Lista de elementos de una investigación o informe (negocios, fichas, oportunidades...).
export function itemsOf(json) {
  if (Array.isArray(json)) return json.filter((x) => x && typeof x === 'object')
  if (!json || typeof json !== 'object') return null
  for (const k of ['items', 'opportunities', 'fichas', 'businesses', 'results', 'negocios', 'resultados']) if (Array.isArray(json[k])) return json[k].filter((x) => x && typeof x === 'object')
  return null
}

export function normalizeSubmission(s, { maxBytes = 2_000_000 } = {}) {
  if (!s || typeof s !== 'object') throw new InputError('Falta el cuerpo de la revisión')
  const type = s.workType ?? s.work_type
  if (!WORK_TYPES[type]) throw new InputError(`workType debe ser uno de: ${Object.keys(WORK_TYPES).join(', ')}`)
  const sourceAgent = String(s.sourceAgent ?? s.source_agent ?? '').trim()
  if (!/^[\w.-]{2,60}$/.test(sourceAgent)) throw new InputError('Falta sourceAgent (el agente que hizo el trabajo, p. ej. pf-commerce)')
  const req = typeof s.request === 'string' ? { text: s.request } : s.request && typeof s.request === 'object' ? s.request : null
  if (!req || !(req.text || (Array.isArray(req.requirements) && req.requirements.length))) throw new InputError('Falta el encargo original (request.text o request.requirements)')
  const files = s.files && typeof s.files === 'object' && !Array.isArray(s.files) ? Object.fromEntries(Object.entries(s.files).filter(([, v]) => typeof v === 'string')) : {}
  const result = s.result ?? null
  if ((result === null || result === undefined || result === '') && !Object.keys(files).length) throw new InputError('Falta el resultado a revisar (result o files)')
  const size = Buffer.byteLength(JSON.stringify({ result, files }))
  if (size > maxBytes) throw new InputError(`El resultado ocupa ${Math.round(size / 1024)} KB; el máximo es ${Math.round(maxBytes / 1024)} KB`)
  const requirements = (req.requirements ?? []).map((r) => (typeof r === 'string' ? { text: r } : r)).filter((r) => r && typeof r.text === 'string' && r.text.trim())
  const format = req.format ? String(req.format).toLowerCase() : null
  if (format && !FORMATS.includes(format)) throw new InputError(`request.format debe ser uno de: ${FORMATS.join(', ')}`)
  return {
    workType: type,
    sourceAgent,
    project: s.project ? String(s.project).slice(0, 80) : null,
    title: String(s.title ?? '').slice(0, 160) || null,
    request: {
      text: String(req.text ?? '').slice(0, 20000),
      requirements: requirements.map((r) => ({ text: r.text.trim().slice(0, 500), essential: Boolean(r.essential) })),
      constraints: (req.constraints ?? []).filter((c) => typeof c === 'string').map((c) => c.slice(0, 300)),
      format,
      demo: Boolean(req.demo),
    },
    result,
    files,
    artifacts: s.artifacts && typeof s.artifacts === 'object' ? s.artifacts : {},
    meta: s.meta && typeof s.meta === 'object' ? s.meta : {},
    example: Boolean(s.example),
  }
}

// Contexto que usan las comprobaciones.
export function buildContext(sub) {
  let json = null
  const raw = sub.result
  const format = detectFormat(raw)
  if (format === 'json') json = typeof raw === 'string' ? JSON.parse(raw) : raw
  const htmlFiles = Object.entries(sub.files).filter(([p]) => /\.html?$/i.test(p))
  const cssFiles = Object.entries(sub.files).filter(([p]) => /\.css$/i.test(p))
  let html = htmlFiles.map(([, v]) => v).join('\n')
  if (!html && format === 'html') html = String(raw)
  if (!html && json && typeof json.html === 'string') html = json.html
  const css = [...cssFiles.map(([, v]) => v), ...[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])].join('\n')
  const parts = []
  if (typeof raw === 'string' && format !== 'html' && format !== 'json') parts.push(raw)
  if (json) parts.push(flatten(json).join('\n'))
  if (html) parts.push(htmlToText(html))
  for (const [p, v] of Object.entries(sub.files)) if (!/\.(html?|css)$/i.test(p)) parts.push(v)
  const text = parts.join('\n').trim()
  // Página principal (index.html o la primera): para comprobaciones que son por página (título, <h1>…).
  const main = htmlFiles.find(([p]) => /(^|\/)index\.html?$/i.test(p))?.[1] ?? htmlFiles[0]?.[1] ?? html
  return { ...sub, format, json, html, htmlMain: main, css, text, folded: fold(text), items: itemsOf(json) }
}
