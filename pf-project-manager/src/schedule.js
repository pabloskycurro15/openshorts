// Calendario del proyecto: fechas previstas, fecha límite de cada tarea y ruta crítica.
// Días laborables de lunes a viernes, con WORK_HOURS_PER_DAY horas de trabajo efectivo. Las tareas sin
// dependencia entre sí se pueden hacer en paralelo (las hacen agentes distintos). Son estimaciones.
const DAY = 86_400_000
const d0 = (iso) => new Date(`${iso}T00:00:00Z`)
const iso = (d) => d.toISOString().slice(0, 10)
export const isWorkday = (isoDate) => ![0, 6].includes(d0(isoDate).getUTCDay())

export function nextWorkday(isoDate) {
  let d = d0(isoDate)
  while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + DAY)
  return iso(d)
}

export function addWorkdays(isoDate, n) {
  let d = d0(nextWorkday(isoDate))
  let left = n
  while (left > 0) {
    d = new Date(d.getTime() + DAY)
    if (![0, 6].includes(d.getUTCDay())) left--
  }
  return iso(d)
}

// Días laborables desde base (incluido) hasta date (incluido).
export function workdaysBetween(base, date) {
  if (date < base) return -workdaysBetween(date, base)
  let n = 0
  for (let d = d0(base); iso(d) <= date; d = new Date(d.getTime() + DAY)) if (![0, 6].includes(d.getUTCDay())) n++
  return n
}

const DONE = ['completada', 'cancelada']

// tasks: filas con key, deps, hours, progress, status, parent_key. Devuelve un mapa key → fechas.
export function computeSchedule(tasks, { today, startDate, deadline, hoursPerDay }) {
  const base = nextWorkday(startDate > today ? startDate : today)
  const top = tasks.filter((t) => !t.parent_key)
  const subs = tasks.filter((t) => t.parent_key)
  const remaining = (t) => {
    const children = subs.filter((s) => s.parent_key === t.key)
    if (children.length) return children.reduce((a, s) => a + remaining(s), 0)
    return DONE.includes(t.status) ? 0 : t.hours * (1 - (t.progress ?? 0) / 100)
  }
  const byKey = new Map(top.map((t) => [t.key, t]))
  const order = []
  const seen = new Set()
  const visit = (k) => {
    if (seen.has(k) || !byKey.has(k)) return
    seen.add(k)
    for (const d of byKey.get(k).deps) visit(d)
    order.push(byKey.get(k))
  }
  for (const t of top) visit(t.key)
  // Paso hacia delante: inicio y fin más tempranos, en horas de trabajo desde la base.
  const es = new Map()
  const ef = new Map()
  for (const t of order) {
    const start = Math.max(0, ...t.deps.map((d) => ef.get(d) ?? 0))
    es.set(t.key, start)
    ef.set(t.key, start + remaining(t))
  }
  const end = Math.max(0, ...ef.values())
  // Paso hacia atrás: fin más tardío para cumplir la fecha límite (o el fin previsto si no hay fecha).
  const limit = deadline ? Math.max(0, workdaysBetween(base, deadline)) * hoursPerDay : end
  const lf = new Map()
  for (const t of [...order].reverse()) {
    const succ = order.filter((o) => o.deps.includes(t.key))
    lf.set(t.key, succ.length ? Math.min(...succ.map((s) => lf.get(s.key) - remaining(s))) : limit)
  }
  const toDate = (h, isEnd) => addWorkdays(base, Math.max(0, Math.floor((isEnd && h > 0 ? h - 1e-9 : h) / hoursPerDay)))
  const out = new Map()
  const minSlack = Math.min(...order.filter((t) => remaining(t) > 0).map((t) => lf.get(t.key) - ef.get(t.key)))
  for (const t of order) {
    const slack = lf.get(t.key) - ef.get(t.key)
    const r = { plannedStart: toDate(es.get(t.key), false), plannedEnd: toDate(ef.get(t.key), true), due: toDate(Math.max(0, lf.get(t.key)), true), slackHours: Math.round(slack * 10) / 10, critical: remaining(t) > 0 && Math.abs(slack - minSlack) < 1e-6, late: slack < -1e-6 }
    if (deadline && lf.get(t.key) <= 0 && remaining(t) > 0) r.due = deadline < base ? deadline : base
    out.set(t.key, r)
  }
  for (const s of subs) out.set(s.key, out.get(s.parent_key))
  const projectedEnd = toDate(end, true)
  return { tasks: out, projectedEnd, remainingHours: Math.round(top.reduce((a, t) => a + remaining(t), 0) * 10) / 10, criticalHours: Math.round(end * 10) / 10, atRisk: Boolean(deadline && end > limit), base }
}
