// Extracción determinista: citas literales que responden a lo que se pregunta, con su base, y comparación entre fuentes.
import { fold, maskPersonal } from './core/util.js'

const STOP = new Set('a al algo ante antes asi aun aunque bajo bien cada como con contra cual cuales cuando cuanto cuanta cuantos cuantas de del desde donde dos el ella ellos en entre era es esa ese eso esta estan estas este esto estos fue ha hacia han hasta hay la las le les lo los mas me mi muy nada ni no nos o otra otro para pero poco por porque que quien quienes se sea segun ser si sin sobre son su sus tambien tanto te tiene tienen todo todos tras tu un una uno unos unas y ya saber conocer informacion datos sirve existen existe the of and to in is for'.split(' '))
// Raíz aproximada: basta para que «panadería» y «panaderías» coincidan.
const stem = (w) => w.replace(/(ciones|cion)$/, 'cion').replace(/(es|s)$/, '').replace(/[aeo]$/, '')
export const terms = (s) => [...new Set((fold(s).match(/[a-z0-9ñ]{3,}/g) ?? []).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)).map(stem).filter((w) => w.length >= 3))]

const ABBR = /\b(Sr|Sra|Dr|Dra|art|núm|nº|pág|aprox|etc|p|ej|C|Avda|Av|S|L)\.$/i
export function sentences(block) {
  const out = []
  let cur = ''
  for (const part of String(block).split(/(?<=[.!?…])\s+/)) {
    cur = cur ? `${cur} ${part}` : part
    if (ABBR.test(cur)) continue
    out.push(cur.trim())
    cur = ''
  }
  if (cur) out.push(cur.trim())
  return out.filter((s) => s.length >= 25 && s.split(' ').length >= 5)
}

const HYPOTHESIS = /\b(podria|podrian|quiza|quizas|tal vez|posiblemente|probablemente|es posible que|cabria|se cree|parece que|supuestamente)\b/
const ESTIMATE = /\b(aproximadamente|aprox|alrededor de|cerca de|en torno a|se estima|estiman|estimacion|estimado|estimada|prevision|previsto|se preve|se espera|proyeccion|calcula que|mas o menos|unos \d|unas \d)/
export const basisOf = (s) => (HYPOTHESIS.test(fold(s)) ? 'hipotesis' : ESTIMATE.test(fold(s)) ? 'estimacion' : 'hecho')

export const figures = (s) => [...String(s).matchAll(/(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?\s*(%|€|euros?|millones|miles)?/gi)].map((m) => ({ n: Number(m[1].replace(/\./g, '') + (m[2] ?? '').replace(',', '.')), unit: /^(€|euro)/i.test(m[3] ?? '') ? '€' : (m[3] ?? '').toLowerCase() }))
const isYear = (f) => !f.unit && Number.isInteger(f.n) && f.n >= 1900 && f.n <= 2100
const jac = (a, b) => {
  const B = new Set(b)
  const i = a.filter((x) => B.has(x)).length
  return i / (a.length + b.length - i || 1)
}

export function extract(points, docs, { perPoint = 8 } = {}) {
  const all = []
  for (const d of docs) {
    const seen = new Set()
    for (const b of d.blocks) {
      for (const s of sentences(b)) {
        const key = fold(s)
        if (seen.has(key)) continue
        seen.add(key)
        all.push({ text: s, terms: terms(s), doc: d })
      }
    }
  }
  const used = new Map()
  const result = points.map((p) => {
    const want = terms(p)
    const need = Math.max(1, Math.ceil(want.length * 0.4))
    const hits = all.map((s) => {
      const n = want.filter((w) => s.terms.includes(w)).length
      return { s, n, score: want.length ? n / want.length + (figures(s.text).some((f) => !isYear(f)) ? 0.1 : 0) : 0 }
    }).filter((h) => h.n >= need).sort((a, b) => b.score - a.score || a.s.text.length - b.s.text.length)
    // Reparte entre fuentes: que una página larga no tape a las demás.
    const byDoc = new Map()
    const picked = []
    for (const h of hits) {
      const k = byDoc.get(h.s.doc.ref) ?? 0
      if (k >= Math.ceil(perPoint / 2) && docs.length > 1) continue
      byDoc.set(h.s.doc.ref, k + 1)
      picked.push(h.s)
      if (picked.length >= perPoint) break
    }
    return { point: p, ids: picked.map((s) => {
      if (!used.has(s)) used.set(s, used.size + 1)
      return used.get(s)
    }) }
  })
  const findings = [...used].map(([s, id]) => ({ id, text: maskPersonal(s.text.length > 320 ? `${s.text.slice(0, 317)}…` : s.text), basis: basisOf(s.text), sourceId: s.doc.id, source: s.doc.ref, sourceTitle: s.doc.title, date: s.doc.date, terms: s.terms, figs: figures(s.text).filter((f) => !isYear(f)), origin: s.doc.origin }))
  const contradictions = []
  for (let i = 0; i < findings.length; i++) {
    for (let j = i + 1; j < findings.length; j++) {
      const [a, b] = [findings[i], findings[j]]
      if (a.origin === b.origin || jac(a.terms, b.terms) < 0.5) continue
      const shared = a.figs.filter((x) => b.figs.some((y) => y.unit === x.unit))
      const same = a.figs.some((x) => b.figs.some((y) => y.n === x.n && y.unit === x.unit))
      if (shared.length && !same) contradictions.push({ a: a.id, b: b.id, detail: `[${a.id}] dice ${show(a.figs)} y [${b.id}] dice ${show(b.figs)}` })
      else if (same || (!a.figs.length && !b.figs.length && jac(a.terms, b.terms) >= 0.7)) {
        ;(a.agrees ??= []).push(b.id)
        ;(b.agrees ??= []).push(a.id)
      }
    }
  }
  for (const f of findings) {
    f.support = contradictions.some((c) => c.a === f.id || c.b === f.id) ? 'contradictorio' : f.agrees?.length ? 'corroborado' : 'una_fuente'
    delete f.terms
    delete f.figs
    delete f.origin
  }
  return { points: result, findings, contradictions }
}
const show = (figs) => figs.map((f) => `${String(f.n).replace('.', ',')}${f.unit ? ` ${f.unit}` : ''}`).join(', ')
