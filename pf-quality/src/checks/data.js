// Investigaciones (listas de negocios, fichas, informes de PF COMMERCE), análisis de datos,
// automatizaciones y documentos.
import { fold, words } from '../content.js'
import { fail, na, pass, unverifiable } from './general.js'

const val = (f) => (f && typeof f === 'object' ? f.value ?? f.display ?? null : f ?? null)
export const item = {
  name: (it) => it.name ?? it.nombre ?? it.input?.name ?? val(it.fields?.nombre),
  municipality: (it) => it.municipality ?? it.municipio ?? it.city ?? it.input?.city ?? val(it.fields?.municipio),
  phone: (it) => it.phone ?? it.telefono ?? val(it.fields?.telefono),
  web: (it) => it.web ?? it.website ?? val(it.fields?.web),
  email: (it) => it.email ?? it.correo ?? val(it.fields?.email),
}
const hasSource = (it) => Boolean(
  it.source || it.fuente || it.url || (Array.isArray(it.sources) && it.sources.length) || (Array.isArray(it.evidences) && it.evidences.length)
  || (it.fields && Object.values(it.fields).some((f) => Array.isArray(f?.sources) && f.sources.length)),
)
const NUMBER_WORDS = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30, cincuenta: 50, cien: 100 }
export function requestedCount(text) {
  const f = fold(text)
  const m = /\b(\d{1,3})\s+(?:[\p{L}-]+\s+){0,3}?(negocios|empresas|locales|resultados|oportunidades|contactos|fichas|\p{L}+(?:s|es))\b/u.exec(f)
  if (m) return Number(m[1])
  for (const [w, n] of Object.entries(NUMBER_WORDS)) if (new RegExp(`\\b${w}\\s+\\p{L}+s\\b`, 'u').test(f)) return n
  return null
}
const norm = (s) => fold(s).replace(/\[demo\]/g, '').replace(/[^\p{L}\p{N}]/gu, '')
const digits = (s) => String(s ?? '').replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')
const host = (u) => {
  try {
    return new URL(/^https?:/.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}
const SOCIAL = /(facebook|instagram|twitter|x\.com|tiktok|linkedin|google\.)/

export const DATA = [
  // ---------- investigaciones ----------
  {
    id: 'inv_elementos', label: 'Elementos entregados', criterion: 'integridad', types: ['investigacion'],
    run: (ctx) => {
      if (!ctx.items) return unverifiable('El resultado no es una lista de elementos (items, opportunities, fichas…): no se pueden revisar uno a uno')
      const want = requestedCount(ctx.request.text)
      const n = ctx.items.length
      if (!n) return fail('Lista vacía', [{ severity: 'alto', key: 'vacia', description: 'La investigación no devuelve ningún elemento', evidence: '0 elementos', location: 'resultado', fix: 'Revisar la búsqueda. Si de verdad no hay resultados, decirlo y explicar qué fuentes se consultaron' }])
      if (want && n < want) return fail(`${n} de ${want} pedidos`, [{ severity: 'medio', key: 'cantidad', description: `Se pidieron ${want} y se entregan ${n}`, evidence: `${n} elementos`, location: 'resultado', fix: 'Completar la lista o explicar por qué no hay más (que no aparezcan datos no significa que no existan negocios)' }])
      return pass(`${n} elemento(s)${want ? ` (pedidos ${want})` : ''}`)
    },
  },
  {
    id: 'inv_duplicados', label: 'Duplicados', criterion: 'exactitud', types: ['investigacion'],
    run: (ctx) => {
      if (!ctx.items?.length) return na('No hay lista de elementos')
      const seen = new Map()
      const dups = []
      ctx.items.forEach((it, i) => {
        const keys = [
          item.name(it) && `n:${norm(item.name(it))}|${norm(item.municipality(it) ?? '')}`,
          digits(item.phone(it)).length >= 9 && `t:${digits(item.phone(it))}`,
          item.web(it) && host(item.web(it)) && !SOCIAL.test(host(item.web(it))) && `w:${host(item.web(it))}`,
          item.email(it) && `e:${fold(item.email(it))}`,
        ].filter(Boolean)
        const hit = keys.map((k) => seen.get(k)).find((x) => x !== undefined)
        if (hit !== undefined) dups.push([hit, i])
        else for (const k of keys) seen.set(k, i)
      })
      return dups.length
        ? fail(`${dups.length} duplicado(s)`, dups.map(([a, b]) => ({ severity: 'alto', key: `dup:${norm(item.name(ctx.items[b]) ?? b)}`, description: `Elemento repetido: «${item.name(ctx.items[b]) ?? `#${b + 1}`}» (igual que el #${a + 1})`, evidence: `Elementos #${a + 1} y #${b + 1} comparten nombre y municipio, teléfono, web o correo`, location: `elemento ${b + 1}`, fix: 'Quitar el duplicado' })))
        : pass(`${ctx.items.length} elemento(s) sin duplicados (nombre+municipio, teléfono, web, correo)`)
    },
  },
  {
    id: 'inv_fuentes', label: 'Fuentes de cada elemento', criterion: 'exactitud', types: ['investigacion'],
    run: (ctx) => {
      if (!ctx.items?.length) return na('No hay lista de elementos')
      const without = ctx.items.map((it, i) => [it, i]).filter(([it]) => !hasSource(it))
      const unsourced = []
      // Un dato con varias entradas (redes sociales) lleva la fuente en cada una.
      const sourced = (f) => (Array.isArray(f.sources) && f.sources.length > 0) || (Array.isArray(f.items) && f.items.length > 0 && f.items.every((x) => x?.status !== 'confirmado' || (Array.isArray(x.sources) && x.sources.length > 0)))
      for (const [i, it] of ctx.items.entries()) {
        for (const [k, f] of Object.entries(it.fields ?? {})) if (f?.status === 'confirmado' && !sourced(f)) unsourced.push(`#${i + 1} ${k}`)
      }
      const issues = []
      if (without.length) issues.push({ severity: 'alto', key: 'sin-fuente', description: `${without.length} de ${ctx.items.length} elemento(s) sin fuente`, evidence: without.slice(0, 5).map(([it, i]) => item.name(it) ?? `#${i + 1}`).join(', '), location: 'elementos', fix: 'Indicar de dónde sale cada dato (fuente o evidencia)', responsible: ctx.sourceAgent === 'pf-commerce' ? 'pf-contact-researcher' : undefined })
      if (unsourced.length) issues.push({ severity: 'alto', key: 'confirmado-sin-fuente', description: `${unsourced.length} dato(s) marcados como confirmados sin fuente: podrían no estar verificados`, evidence: unsourced.slice(0, 6).join(', '), location: 'fichas', fix: 'Añadir la fuente o marcarlos como pendientes' })
      return issues.length ? fail(`${ctx.items.length - without.length} de ${ctx.items.length} con fuente`, issues) : pass(`Los ${ctx.items.length} elementos indican su fuente`)
    },
  },
  {
    id: 'inv_justificacion', label: 'Puntuaciones y recomendaciones justificadas', criterion: 'utilidad', types: ['investigacion'],
    run: (ctx) => {
      const scored = (ctx.items ?? []).filter((it) => it.score !== undefined && it.score !== null)
      if (!scored.length) return na('Los elementos no llevan puntuación')
      const bare = scored.filter((it) => !((it.scoreReasons ?? it.mainReasons ?? it.reasons ?? it.justification ?? it.scoring?.components ?? []).length))
      const noService = (ctx.items ?? []).filter((it) => 'service' in it && !it.service)
      const issues = []
      if (bare.length) issues.push({ severity: 'medio', key: 'sin-motivos', description: `${bare.length} puntuación(es) sin justificar`, evidence: bare.slice(0, 5).map((it) => `${item.name(it)} (${it.score})`).join(', '), location: 'puntuaciones', fix: 'Añadir los criterios y motivos de cada puntuación' })
      if (noService.length) issues.push({ severity: 'medio', key: 'sin-servicio', description: `${noService.length} elemento(s) sin servicio recomendado`, evidence: noService.slice(0, 5).map(item.name).join(', '), location: 'recomendaciones', fix: 'Recomendar un servicio y explicar por qué' })
      return issues.length ? fail(`${scored.length - bare.length} de ${scored.length} justificadas`, issues) : pass(`Las ${scored.length} puntuaciones llevan sus motivos`)
    },
  },
  {
    id: 'inv_coherencia', label: 'Coherencia de recuentos', criterion: 'exactitud', types: ['investigacion', 'analisis'],
    run: (ctx) => {
      const c = ctx.json?.counts ?? ctx.json?.totales
      if (!c || !ctx.items) return na('Sin recuentos declarados que contrastar')
      const declared = c.scored ?? c.total ?? c.count ?? null
      if (declared === null) return na('Sin total declarado')
      return Number(declared) === ctx.items.length ? pass(`El recuento declarado (${declared}) coincide con la lista`) : fail('Recuento incoherente', [{ severity: 'alto', key: 'recuento', description: `El informe dice ${declared} y la lista tiene ${ctx.items.length}`, evidence: JSON.stringify(c).slice(0, 160), location: 'recuentos', fix: 'Hacer que el recuento y la lista coincidan' }])
    },
  },
  // ---------- análisis de datos ----------
  {
    id: 'ana_porcentajes', label: 'Porcentajes y totales', criterion: 'exactitud', types: ['analisis'],
    run: (ctx) => {
      if (!ctx.json) return unverifiable('Análisis en texto: los cálculos solo se verifican si se entregan los datos en JSON')
      const groups = []
      const walk = (v, path) => {
        if (Array.isArray(v)) {
          const pcts = v.map((x) => x?.pct ?? x?.percent ?? x?.porcentaje).filter((x) => typeof x === 'number')
          if (pcts.length >= 2 && pcts.length === v.length) groups.push({ path, kind: 'pct', sum: pcts.reduce((a, b) => a + b, 0) })
          v.forEach((x, i) => walk(x, `${path}[${i}]`))
        } else if (v && typeof v === 'object') {
          for (const [k, x] of Object.entries(v)) {
            if (Array.isArray(x) && typeof v.total === 'number' && x.length && x.every((e) => typeof (e?.value ?? e?.valor) === 'number')) groups.push({ path: `${path}.${k}`, kind: 'total', sum: x.reduce((a, e) => a + (e.value ?? e.valor), 0), total: v.total })
            walk(x, `${path}.${k}`)
          }
        }
      }
      walk(ctx.json, '$')
      if (!groups.length) return na('No hay repartos en porcentaje ni totales que sumar')
      const bad = groups.filter((g) => (g.kind === 'pct' ? Math.abs(g.sum - 100) > 1.5 : Math.abs(g.sum - g.total) > 0.01))
      return bad.length
        ? fail(`${bad.length} cálculo(s) que no cuadran`, bad.map((g) => ({ severity: 'alto', key: `calc:${g.path}`, description: g.kind === 'pct' ? `Los porcentajes de ${g.path} suman ${g.sum.toFixed(1)}%, no 100%` : `Los valores de ${g.path} suman ${g.sum}, pero el total dice ${g.total}`, evidence: g.path, location: g.path, fix: 'Revisar los cálculos' })))
        : pass(`${groups.length} reparto(s)/total(es) cuadran`)
    },
  },
  {
    id: 'ana_fuentes', label: 'Origen y periodo de los datos', criterion: 'exactitud', types: ['analisis'],
    run: (ctx) => {
      const f = ctx.folded
      const issues = []
      if (!/(fuente|datos de|origen de los datos|metodologia|extraido de|segun)/.test(f) && !ctx.json?.source) issues.push({ severity: 'medio', key: 'origen', description: 'No indica de dónde salen los datos', evidence: 'Sin «fuente», «datos de» ni metodología', location: 'análisis', fix: 'Indicar la fuente y cómo se obtuvieron los datos' })
      if (!/\b(19|20)\d{2}\b|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|trimestre|periodo/.test(f)) issues.push({ severity: 'bajo', key: 'periodo', description: 'No indica el periodo de los datos', evidence: 'Sin fechas', location: 'análisis', fix: 'Indicar a qué fechas corresponden los datos' })
      return issues.length ? fail(`${issues.length} dato(s) de contexto que faltan`, issues) : pass('Indica fuente y periodo')
    },
  },
  {
    id: 'ana_conclusiones', label: 'Conclusiones útiles', criterion: 'utilidad', types: ['analisis', 'documento', 'investigacion'],
    run: (ctx) => {
      if (ctx.items?.length && ctx.items.every((it) => it?.fields)) return na('Fichas de contacto: no llevan conclusiones')
      if (words(ctx.text).length < 150) return na('Texto corto: no se exige apartado de conclusiones')
      return /(conclusion|resumen|recomendacion|recomendamos|proximos pasos|siguientes pasos)/.test(ctx.folded)
        ? pass('Incluye conclusiones, resumen o recomendaciones')
        : fail('Sin conclusiones', [{ severity: 'bajo', key: 'conclusiones', description: 'No tiene conclusiones, resumen ni recomendaciones', evidence: 'No aparecen esos apartados', location: 'documento', fix: 'Añadir un resumen con conclusiones y próximos pasos' }])
    },
  },
  // ---------- automatizaciones ----------
  {
    id: 'auto_estructura', label: 'Estructura del flujo', criterion: 'integridad', types: ['automatizacion'],
    run: (ctx) => {
      const j = ctx.json
      const steps = j?.steps ?? j?.nodes ?? j?.acciones ?? j?.pasos
      if (!Array.isArray(steps)) return unverifiable('El flujo no viene como JSON con pasos (steps): no se puede analizar su estructura')
      const issues = []
      if (!(j.trigger ?? j.disparador ?? steps.some((s) => /trigger|disparador|cron|webhook/i.test(s?.type ?? '')))) issues.push({ severity: 'alto', key: 'trigger', description: 'El flujo no tiene disparador', evidence: 'Sin trigger', location: 'flujo', fix: 'Definir qué inicia el flujo' })
      if (!steps.length) issues.push({ severity: 'critico', essential: true, key: 'sin-pasos', description: 'El flujo no tiene pasos', evidence: 'steps: []', location: 'flujo', fix: 'Definir los pasos' })
      if (!(j.onError ?? j.errorHandler ?? steps.some((s) => s?.onError || s?.retry !== undefined))) issues.push({ severity: 'medio', key: 'errores', description: 'No define qué pasa si un paso falla', evidence: 'Sin onError ni retry', location: 'flujo', fix: 'Añadir gestión de errores y avisos' })
      return issues.length ? fail(`${steps.length} paso(s); ${issues.length} problema(s)`, issues) : pass(`${steps.length} paso(s) con disparador y gestión de errores`)
    },
  },
  {
    id: 'auto_autorizacion', label: 'Acciones externas con autorización', criterion: 'cumplimiento', types: ['automatizacion'],
    run: (ctx) => {
      const steps = ctx.json?.steps ?? ctx.json?.nodes ?? ctx.json?.acciones ?? ctx.json?.pasos
      if (!Array.isArray(steps)) return unverifiable('Sin pasos en JSON: no se puede comprobar si las acciones externas piden autorización')
      const EXTERNAL = /(email|correo|sms|whatsapp|telegram|http|webhook|post|pago|payment|cobro|publicar|tweet|llamada|enviar|send|delete|borrar)/i
      let approved = false
      const bad = []
      steps.forEach((s, i) => {
        const what = `${s?.type ?? ''} ${s?.action ?? ''} ${s?.name ?? ''}`
        if (/aprobaci|approval|autoriza|human/i.test(what)) approved = true
        if (EXTERNAL.test(what) && !approved && !(s.requiresApproval || s.approval || s.requiereAutorizacion)) bad.push(`#${i + 1} ${what.trim().slice(0, 50)}`)
      })
      return bad.length ? fail(`${bad.length} acción(es) externas sin autorización previa`, [{ severity: 'critico', key: 'sin-autorizacion', description: 'El flujo realiza acciones externas sin pedir autorización humana', evidence: bad.slice(0, 5).join(' | '), location: 'pasos', fix: 'Añadir un paso de aprobación humana antes de cada acción externa (o requiresApproval: true)' }]) : pass('Toda acción externa va precedida de autorización (o no hay acciones externas)')
    },
  },
  {
    id: 'auto_limites', label: 'Reintentos y bucles limitados', criterion: 'funcionalidad', types: ['automatizacion'],
    run: (ctx) => {
      const issues = []
      const steps = ctx.json?.steps ?? ctx.json?.nodes ?? []
      const all = [ctx.json ?? {}, ...(Array.isArray(steps) ? steps : [])]
      for (const s of all) {
        const r = s?.retry?.max ?? s?.retries ?? s?.maxRetries ?? (typeof s?.retry === 'number' ? s.retry : undefined)
        if (r !== undefined && (r === -1 || r === 'infinite' || r === 'infinito' || Number(r) > 10)) issues.push({ severity: 'alto', key: `reintentos:${s.name ?? s.type ?? 'flujo'}`, description: `Reintentos sin límite razonable (${r})`, evidence: JSON.stringify(s).slice(0, 120), location: s.name ?? 'flujo', fix: 'Limitar a 3–5 reintentos con espera creciente' })
      }
      if (/while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\)/.test(ctx.text + Object.values(ctx.files).join('\n'))) issues.push({ severity: 'alto', key: 'bucle', description: 'Hay un bucle infinito', evidence: 'while(true) / for(;;)', location: 'código', fix: 'Añadir condición de salida y límite' })
      return issues.length ? fail(`${issues.length} riesgo(s) de bucle o gasto sin límite`, issues) : pass('Sin reintentos ilimitados ni bucles infinitos')
    },
  },
  // ---------- documentos ----------
  {
    id: 'doc_estructura', label: 'Estructura del documento', criterion: 'presentacion', types: ['documento', 'analisis', 'investigacion'],
    run: (ctx) => {
      const t = typeof ctx.result === 'string' ? ctx.result : ''
      if (!t || words(t).length < 300) return na('Documento corto o no textual')
      const heads = t.match(/^#{1,6}\s.+$/gm) ?? (ctx.html ? ctx.html.match(/<h[1-6]/gi) : null) ?? []
      const issues = []
      if (heads.length < 2) issues.push({ severity: 'bajo', key: 'apartados', description: `Documento de ${words(t).length} palabras sin apartados`, evidence: `${heads.length} título(s)`, location: 'documento', fix: 'Organizarlo en apartados con títulos' })
      const empty = [...t.matchAll(/^(#{1,6}\s.+)\n+(?=#{1,6}\s)/gm)].map((m) => m[1])
      if (empty.length) issues.push({ severity: 'medio', key: 'vacios', description: `${empty.length} apartado(s) vacíos`, evidence: empty.slice(0, 3).join(' | '), location: 'documento', fix: 'Completarlos o quitarlos' })
      return issues.length ? fail(`${issues.length} problema(s) de estructura`, issues) : pass(`${heads.length} apartado(s)`)
    },
  },
]
