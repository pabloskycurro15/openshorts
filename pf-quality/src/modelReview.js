// Revisión con un modelo de IA: solo cuando las comprobaciones automáticas no bastan y hay presupuesto.
// Cada problema que señale el modelo debe citar un fragmento LITERAL del resultado; si no, se descarta.
import { fold } from './content.js'
import { CRITERIA } from './scoring.js'

const SEVERITIES = ['critico', 'alto', 'medio', 'bajo']
const squash = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function wantsModel(depth, { pendingChecks, pendingRequirements, unevaluated }) {
  if (depth === 'basica') return false
  if (depth === 'profunda') return true
  return pendingChecks > 0 || pendingRequirements > 0 || unevaluated > 0
}

export function buildPrompt(ctx, { requirements, issues }) {
  const system = [
    'Eres PF QUALITY, el revisor de calidad de una agencia digital. Revisas el trabajo de otro agente antes de entregarlo.',
    'Responde SOLO con un objeto JSON, sin texto alrededor, con esta forma:',
    '{"issues":[{"severity":"critico|alto|medio|bajo","criterion":"cumplimiento|exactitud|funcionalidad|claridad|integridad|utilidad|presentacion","description":"...","quote":"fragmento LITERAL del resultado","location":"...","fix":"..."}],',
    '"requirements":[{"index":1,"status":"cumplido|incumplido|no_verificable","quote":"fragmento literal que lo demuestra"}],',
    '"criteria":[{"criterion":"claridad","note":"valoración breve y justificada"}]}',
    'Reglas: cita siempre texto que aparezca tal cual en el resultado; si no puedes comprobar algo, usa no_verificable; no repitas los problemas ya detectados; no inventes datos; busca contradicciones, información inventada o sin verificar, y falta de claridad o utilidad.',
  ].join('\n')
  const prompt = [
    `Tipo de trabajo: ${ctx.workType}. Agente que lo hizo: ${ctx.sourceAgent}.`,
    `ENCARGO ORIGINAL:\n${ctx.request.text || '(sin texto)'}`,
    `REQUISITOS (con su estado actual):\n${requirements.map((r) => `${r.index}. [${r.status}] ${r.text}`).join('\n') || '(ninguno)'}`,
    `PROBLEMAS YA DETECTADOS (no repetir):\n${issues.map((i) => `- ${i.description}`).join('\n') || '(ninguno)'}`,
    `RESULTADO A REVISAR:\n${ctx.text.slice(0, 24000)}${ctx.text.length > 24000 ? '\n[…recortado…]' : ''}`,
  ].join('\n\n')
  return { system, prompt }
}

export function parseModelReview(text, ctx, requirements, origin) {
  const m = /\{[\s\S]*\}/.exec(text ?? '')
  if (!m) return { issues: [], requirementUpdates: [], criteria: [], discarded: 0, invalid: true }
  let data
  try {
    data = JSON.parse(m[0])
  } catch {
    return { issues: [], requirementUpdates: [], criteria: [], discarded: 0, invalid: true }
  }
  const hay = squash(ctx.text)
  const quoted = (q) => typeof q === 'string' && squash(q).length >= 8 && hay.includes(squash(q))
  let discarded = 0
  const issues = []
  for (const i of Array.isArray(data.issues) ? data.issues.slice(0, 20) : []) {
    if (!SEVERITIES.includes(i?.severity) || !CRITERIA[i?.criterion] || typeof i.description !== 'string') {
      discarded++
      continue
    }
    if (!quoted(i.quote)) {
      discarded++
      continue
    }
    issues.push({ severity: i.severity, criterion: i.criterion, key: `modelo:${squash(i.description).slice(0, 60)}`, description: i.description.slice(0, 300), evidence: `«${String(i.quote).slice(0, 200)}»`, location: String(i.location ?? 'contenido').slice(0, 80), fix: String(i.fix ?? 'Revisar').slice(0, 300), origin })
  }
  const requirementUpdates = []
  for (const r of Array.isArray(data.requirements) ? data.requirements : []) {
    const req = requirements.find((x) => x.index === r?.index)
    if (!req || req.status !== 'no_verificable') continue
    if (r.status === 'cumplido' && quoted(r.quote)) requirementUpdates.push({ index: req.index, status: 'cumplido', evidence: `Según ${origin}: «${String(r.quote).slice(0, 160)}»`, method: 'modelo' })
    else if (r.status === 'incumplido') requirementUpdates.push({ index: req.index, status: 'no_verificable', evidence: `${origin} opina que no se cumple, sin poder citarlo: revisar a mano`, method: 'modelo' })
    else if (r.status === 'cumplido') discarded++
  }
  const criteria = (Array.isArray(data.criteria) ? data.criteria : []).filter((c) => CRITERIA[c?.criterion] && typeof c.note === 'string' && c.note.trim()).map((c) => ({ criterion: c.criterion, note: c.note.slice(0, 300), origin }))
  return { issues, requirementUpdates, criteria, discarded, invalid: false }
}
