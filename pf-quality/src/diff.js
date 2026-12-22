// Comparación entre versiones: cambios de texto (por líneas) y problemas resueltos, nuevos y pendientes.
const MAX_LINES = 3000

export function lineDiff(a, b) {
  const x = String(a ?? '').split('\n')
  const y = String(b ?? '').split('\n')
  if (x.length > MAX_LINES || y.length > MAX_LINES) return { added: null, removed: null, hunks: [], note: 'Demasiado largo para comparar línea a línea' }
  const n = x.length
  const m = y.length
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const ops = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      ops.push([' ', x[i]])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push(['-', x[i++]])
    else ops.push(['+', y[j++]])
  }
  while (i < n) ops.push(['-', x[i++]])
  while (j < m) ops.push(['+', y[j++]])
  // Solo las líneas cambiadas con una de contexto.
  const keep = new Set()
  ops.forEach(([t], k) => {
    if (t !== ' ') for (const d of [-1, 0, 1]) keep.add(k + d)
  })
  const hunks = []
  let last = -2
  ops.forEach(([t, line], k) => {
    if (!keep.has(k)) return
    if (k !== last + 1) hunks.push({ type: '…', text: '' })
    hunks.push({ type: t, text: line.slice(0, 300) })
    last = k
  })
  return { added: ops.filter(([t]) => t === '+').length, removed: ops.filter(([t]) => t === '-').length, hunks: hunks.slice(0, 400) }
}

export const issueKey = (i) => `${i.check}|${i.key ?? i.description}`

export function compareReviews(prev, cur) {
  const p = new Map(prev.issues.map((i) => [issueKey(i), i]))
  const c = new Map(cur.issues.map((i) => [issueKey(i), i]))
  const pr = new Map((prev.requirements ?? []).map((r) => [r.text, r.status]))
  return {
    fromVersion: prev.version,
    scoreDelta: prev.score !== null && cur.score !== null ? cur.score - prev.score : null,
    decisionBefore: prev.decision,
    resolved: [...p.entries()].filter(([k]) => !c.has(k)).map(([, i]) => ({ severity: i.severity, description: i.description })),
    new: [...c.entries()].filter(([k]) => !p.has(k)).map(([, i]) => ({ severity: i.severity, description: i.description })),
    persisting: [...c.entries()].filter(([k]) => p.has(k)).map(([, i]) => ({ severity: i.severity, description: i.description })),
    requirementChanges: (cur.requirements ?? []).filter((r) => pr.has(r.text) && pr.get(r.text) !== r.status).map((r) => ({ text: r.text, before: pr.get(r.text), after: r.status })),
  }
}
