// Puntuación por criterios (configurables y distintos para cada tipo de trabajo) y decisión de revisión.
// La puntuación nunca tapa un problema crítico: la decisión se toma primero por gravedad.
import { readJsonFile } from './config.js'

export const CRITERIA = { cumplimiento: 'Cumplimiento de requisitos', exactitud: 'Exactitud', funcionalidad: 'Funcionalidad', claridad: 'Claridad', integridad: 'Integridad', utilidad: 'Utilidad', presentacion: 'Calidad de presentación' }
// Pesos por tipo (suman 100). Un peso 0 significa que ese criterio no se aplica a ese tipo de trabajo.
export const DEFAULT_WEIGHTS = {
  web: { cumplimiento: 25, exactitud: 10, funcionalidad: 25, claridad: 5, integridad: 15, utilidad: 5, presentacion: 15 },
  app: { cumplimiento: 25, exactitud: 10, funcionalidad: 35, claridad: 0, integridad: 15, utilidad: 5, presentacion: 10 },
  documento: { cumplimiento: 25, exactitud: 20, funcionalidad: 0, claridad: 20, integridad: 15, utilidad: 10, presentacion: 10 },
  email: { cumplimiento: 25, exactitud: 20, funcionalidad: 0, claridad: 15, integridad: 10, utilidad: 15, presentacion: 15 },
  propuesta: { cumplimiento: 25, exactitud: 20, funcionalidad: 0, claridad: 15, integridad: 15, utilidad: 15, presentacion: 10 },
  presupuesto: { cumplimiento: 25, exactitud: 40, funcionalidad: 0, claridad: 10, integridad: 20, utilidad: 5, presentacion: 0 },
  investigacion: { cumplimiento: 25, exactitud: 30, funcionalidad: 0, claridad: 5, integridad: 25, utilidad: 10, presentacion: 5 },
  analisis: { cumplimiento: 20, exactitud: 35, funcionalidad: 0, claridad: 15, integridad: 15, utilidad: 10, presentacion: 5 },
  diseno: { cumplimiento: 25, exactitud: 5, funcionalidad: 10, claridad: 15, integridad: 10, utilidad: 10, presentacion: 25 },
  automatizacion: { cumplimiento: 25, exactitud: 10, funcionalidad: 35, claridad: 0, integridad: 20, utilidad: 5, presentacion: 5 },
  generico: { cumplimiento: 30, exactitud: 20, funcionalidad: 10, claridad: 10, integridad: 15, utilidad: 10, presentacion: 5 },
}
export const PENALTY = { critico: 60, alto: 35, medio: 15, bajo: 5 }
export const SEVERITY_EN = { critico: 'critical', alto: 'high', medio: 'medium', bajo: 'low' }
export const SEVERITY_LABEL = { critico: 'Crítico', alto: 'Alto', medio: 'Medio', bajo: 'Bajo' }
export const DECISIONS = {
  APPROVED: 'Aprobado',
  APPROVED_WITH_NOTES: 'Aprobado con recomendaciones',
  NEEDS_REVISION: 'Necesita correcciones',
  REJECTED: 'Rechazado: incumple requisitos esenciales',
  INSUFFICIENT_EVIDENCE: 'Faltan datos para verificarlo',
}

export function loadWeights(file) {
  const custom = readJsonFile(file)?.weights ?? {}
  const out = {}
  for (const [type, def] of Object.entries(DEFAULT_WEIGHTS)) {
    const w = { ...def, ...(custom[type] ?? {}) }
    for (const [k, v] of Object.entries(w)) {
      if (!CRITERIA[k] || typeof v !== 'number' || v < 0) throw new Error(`criterios.json: peso no válido en ${type}.${k}`)
    }
    if (!Object.values(w).some((v) => v > 0)) throw new Error(`criterios.json: ${type} no tiene ningún criterio con peso`)
    out[type] = w
  }
  return out
}

// checks: [{ id, label, criterion, status, detail }]; issues: [{ severity, criterion, ... }]
// modelCriteria: criterios valorados por un modelo (cuentan como evaluados, marcados como tales).
export function scoreReview({ type, weights, checks, issues, modelCriteria = [] }) {
  const w = weights[type]
  const criteria = Object.entries(CRITERIA).filter(([k]) => w[k] > 0).map(([k, label]) => {
    const done = checks.filter((c) => c.criterion === k && ['superada', 'fallida'].includes(c.status))
    const byModel = modelCriteria.find((m) => m.criterion === k)
    const own = issues.filter((i) => i.criterion === k)
    const evaluated = done.length > 0 || Boolean(byModel)
    const penalty = own.reduce((a, i) => a + PENALTY[i.severity], 0)
    return {
      id: k, label, weight: w[k], evaluated, score: evaluated ? Math.max(0, 100 - penalty) : null,
      basis: [...done.map((c) => `${c.label}: ${c.detail}`), ...(byModel ? [`Valoración del modelo: ${byModel.note}`] : [])],
      issues: own.length,
    }
  })
  const total = criteria.reduce((a, c) => a + c.weight, 0)
  const ev = criteria.filter((c) => c.evaluated)
  const evWeight = ev.reduce((a, c) => a + c.weight, 0)
  const score = evWeight ? Math.round(ev.reduce((a, c) => a + c.weight * c.score, 0) / evWeight) : null
  return { score, coverage: total ? Math.round((evWeight * 100) / total) : 0, criteria, unevaluated: criteria.filter((c) => !c.evaluated).map((c) => c.label) }
}

export function decide({ score, coverage, issues, requirements, pendingChecks, approveMin, minCoverage }) {
  const by = (s) => issues.filter((i) => i.severity === s)
  const reasons = []
  const essentialFail = issues.filter((i) => i.severity === 'critico' && i.essential)
  const unverifiedEssential = requirements.filter((r) => r.essential && r.status === 'no_verificable')
  let decision
  if (essentialFail.length) {
    decision = 'REJECTED'
    reasons.push(`Incumple ${essentialFail.length} condición(es) esencial(es): ${essentialFail.map((i) => i.description).slice(0, 3).join('; ')}`)
  } else if (by('critico').length) {
    decision = 'NEEDS_REVISION'
    reasons.push(`${by('critico').length} problema(s) crítico(s) sin resolver: no se puede aprobar`)
  } else if (score === null || coverage < minCoverage || unverifiedEssential.length) {
    decision = 'INSUFFICIENT_EVIDENCE'
    if (score === null) reasons.push('No se ha podido evaluar ningún criterio')
    else if (coverage < minCoverage) reasons.push(`Solo se ha podido evaluar el ${coverage}% del peso de los criterios (mínimo ${minCoverage}%)`)
    if (unverifiedEssential.length) reasons.push(`${unverifiedEssential.length} requisito(s) esencial(es) sin poder verificar: ${unverifiedEssential.map((r) => r.text).slice(0, 3).join('; ')}`)
  } else if (by('alto').length) {
    decision = 'NEEDS_REVISION'
    reasons.push(`${by('alto').length} problema(s) de gravedad alta`)
  } else if (score < approveMin) {
    decision = 'NEEDS_REVISION'
    reasons.push(`Puntuación ${score} por debajo del mínimo para aprobar (${approveMin})`)
  } else if (issues.length || pendingChecks.length) {
    decision = 'APPROVED_WITH_NOTES'
    if (issues.length) reasons.push(`${issues.length} recomendación(es) de gravedad media o baja`)
    if (pendingChecks.length) reasons.push(`${pendingChecks.length} comprobación(es) que no se han podido hacer: ${pendingChecks.slice(0, 3).join('; ')}`)
  } else {
    decision = 'APPROVED'
    reasons.push(`Puntuación ${score}; todas las comprobaciones aplicables superadas`)
  }
  const reqFailed = requirements.some((r) => ['incumplido', 'no_encontrado'].includes(r.status))
  const reqPending = requirements.some((r) => r.status === 'no_verificable')
  return {
    decision,
    reasons,
    // true solo si TODOS los requisitos se han verificado como cumplidos; null si falta verificar alguno o no había.
    requirementsMet: reqFailed ? false : reqPending || !requirements.length ? null : true,
  }
}
