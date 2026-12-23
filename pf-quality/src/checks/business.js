// Correos, propuestas comerciales y presupuestos.
import { fold, words } from '../content.js'
import { fail, na, pass, unverifiable } from './general.js'

export function emailParts(ctx) {
  const j = ctx.json
  if (j && typeof j === 'object' && (j.subject !== undefined || j.body !== undefined)) return { subject: String(j.subject ?? ''), body: String(j.body ?? ''), recipient: j.recipient ?? null, business: j.businessName ?? ctx.meta.businessName ?? null }
  const t = typeof ctx.result === 'string' ? ctx.result : ctx.text
  const m = /^\s*(?:asunto|subject)\s*:\s*(.+)$/im.exec(t)
  return { subject: m ? m[1].trim() : '', body: m ? t.slice(m.index + m[0].length).trim() : t, recipient: /^\s*para\s*:\s*(\S+)/im.exec(t)?.[1] ?? null, business: ctx.meta.businessName ?? null }
}
// Respuesta a una consulta de un cliente (meta.purpose: 'soporte'): no es publicidad, así que no se le piden la baja ni
// la identificación comercial, salvo que aproveche para vender.
const SELLS = /\b(oferta especial|descuento|promocion|contrata(r|nos)?|te proponemos|nuevos servicios)\b/
const isSupport = (ctx) => ctx.meta.purpose === 'soporte' && !SELLS.test(fold(emailParts(ctx).body))
const businessName = (ctx) => ctx.meta.businessName ?? ctx.json?.businessName ?? ctx.json?.business?.name ?? null
const nameTokens = (name) => fold(String(name).replace(/\[DEMO\]/gi, '')).split(/\s+/).filter((w) => w.length >= 4)

const parseMoney = (s) => {
  const t = String(s).replace(/\s/g, '').replace(/€|eur/gi, '')
  // 1.234,56 · 1234,56 · 1234.56
  const n = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  const v = Number.parseFloat(n)
  return Number.isFinite(v) ? v : null
}
const near = (a, b) => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 0.001)

export const BUSINESS = [
  // ---------- correo ----------
  {
    id: 'email_asunto', label: 'Asunto del correo', criterion: 'integridad', types: ['email'],
    run: (ctx) => {
      const { subject } = emailParts(ctx)
      if (!subject) return fail('Sin asunto', [{ severity: 'critico', essential: true, key: 'asunto', description: 'El correo no tiene asunto', evidence: 'Asunto vacío', location: 'asunto', fix: 'Escribir un asunto claro y concreto' }])
      if (subject.length > 78 || subject.length < 8) return fail(`Asunto de ${subject.length} caracteres`, [{ severity: 'bajo', key: 'asunto-largo', description: subject.length > 78 ? 'Asunto demasiado largo (se cortará en el móvil)' : 'Asunto demasiado corto', evidence: `«${subject}»`, location: 'asunto', fix: 'Entre 8 y 78 caracteres' }])
      return pass(`«${subject}»`)
    },
  },
  {
    id: 'email_personalizacion', label: 'Personalización', criterion: 'utilidad', types: ['email', 'propuesta'],
    run: (ctx) => {
      const name = businessName(ctx) ?? emailParts(ctx).business
      const body = fold(ctx.workType === 'email' ? emailParts(ctx).body : ctx.text)
      const issues = []
      if (/\b(estimado cliente|estimado senor|a quien corresponda|querido cliente)\b/.test(body)) issues.push({ severity: 'bajo', key: 'saludo-generico', description: 'Saludo genérico', evidence: 'Usa un saludo impersonal', location: 'saludo', fix: 'Dirigirse al negocio por su nombre' })
      if (isSupport(ctx)) return issues.length ? fail('Saludo genérico', issues) : pass('Respuesta a una consulta: basta con dirigirse a la persona')
      if (!name) return issues.length ? fail('Saludo genérico; no se sabe el nombre del negocio', issues) : unverifiable('No se indicó el negocio destinatario (meta.businessName): no se puede comprobar la personalización')
      const toks = nameTokens(name)
      if (toks.length && !toks.some((t) => body.includes(t))) issues.push({ severity: 'medio', key: 'sin-nombre', description: `No menciona al negocio (${name})`, evidence: 'El nombre no aparece en el texto', location: 'cuerpo', fix: 'Mencionar el negocio y algo concreto de él' })
      return issues.length ? fail(`${issues.length} problema(s) de personalización`, issues) : pass(`Menciona a ${name}`)
    },
  },
  {
    id: 'email_legal', label: 'Requisitos legales del correo comercial', criterion: 'cumplimiento', types: ['email'],
    run: (ctx) => {
      if (isSupport(ctx)) return na('Responde a una consulta del cliente: no es una comunicación comercial')
      const body = fold(emailParts(ctx).body)
      const issues = []
      if (!/(darte de baja|darse de baja|darme de baja|no (quieres|desea|deseas) recibir|no volver a (escribir|contactar)|responde .{0,20}baja|oponerte)/.test(body)) {
        issues.push({ severity: 'alto', key: 'baja', description: 'No ofrece una forma sencilla de no recibir más correos', evidence: 'No aparece ninguna opción de baja u oposición', location: 'pie', fix: 'Añadir: «Si no quieres recibir más correos, responde BAJA» (LSSI art. 21.2)' })
      }
      if (!/(publicidad|publi\b|comunicacion comercial)/.test(body + fold(emailParts(ctx).subject))) {
        issues.push({ severity: 'medio', key: 'publi', description: 'No se identifica como comunicación comercial', evidence: 'No aparece «publicidad» ni «comunicación comercial»', location: 'asunto/pie', fix: 'Identificarlo como comunicación comercial (LSSI art. 20)' })
      }
      return issues.length
        ? fail(`${issues.length} requisito(s) legales sin cubrir`, issues, { note: 'Además, el envío debe ser lícito (LSSI art. 21: consentimiento o relación previa). Eso no se puede comprobar en el texto.' })
        : pass('Incluye baja y se identifica como comercial', { note: 'Que el envío sea lícito (consentimiento o relación previa) no se puede comprobar en el texto.' })
    },
  },
  {
    id: 'email_forma', label: 'Extensión y estilo del correo', criterion: 'presentacion', types: ['email'],
    run: (ctx) => {
      const { body } = emailParts(ctx)
      const n = words(body).length
      const issues = []
      if (n < 40 || n > 250) issues.push({ severity: 'bajo', key: 'extension', description: n < 40 ? `Correo muy corto (${n} palabras)` : `Correo largo (${n} palabras)`, evidence: `${n} palabras`, location: 'cuerpo', fix: 'Un primer correo comercial funciona mejor entre 60 y 180 palabras' })
      const links = (body.match(/https?:\/\//g) ?? []).length
      if (links > 3) issues.push({ severity: 'bajo', key: 'enlaces', description: `${links} enlaces: puede ir a spam`, evidence: `${links} enlaces`, location: 'cuerpo', fix: 'Dejar uno o dos enlaces' })
      const spam = (fold(body).match(/\b(gratis|urgente|oferta exclusiva|ultima oportunidad|100% garantizado)\b|!!+/g) ?? [])
      if (spam.length) issues.push({ severity: 'bajo', key: 'spam', description: 'Palabras que activan filtros de spam', evidence: [...new Set(spam)].join(', '), location: 'cuerpo', fix: 'Reformular sin esas expresiones' })
      return issues.length ? fail(`${n} palabras; ${issues.length} aviso(s)`, issues) : pass(`${n} palabras, ${links} enlace(s)`)
    },
  },
  {
    id: 'email_destinatario', label: 'Destinatario', criterion: 'integridad', types: ['email'],
    run: (ctx) => {
      if (isSupport(ctx)) return na('Se responde por el mismo canal de la consulta')
      const { recipient } = emailParts(ctx)
      if (!recipient) return unverifiable('Sin destinatario: no se puede comprobar a quién va', [{ severity: 'bajo', key: 'sin-destinatario', description: 'El borrador no tiene destinatario', evidence: 'Campo vacío', location: 'destinatario', fix: 'Indicar un correo de contacto confirmado del negocio' }])
      return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(recipient) ? pass('Dirección con formato válido (no se comprueba que exista)') : fail('Dirección no válida', [{ severity: 'alto', key: 'destinatario', description: 'La dirección del destinatario no es válida', evidence: recipient, location: 'destinatario', fix: 'Corregir la dirección' }])
    },
  },
  // ---------- propuesta ----------
  {
    id: 'propuesta_secciones', label: 'Partes de la propuesta', criterion: 'integridad', types: ['propuesta'],
    run: (ctx) => {
      const f = ctx.folded
      const j = ctx.json ?? {}
      const parts = [
        ['diagnóstico de la situación', j.diagnosis?.length || /(diagnostico|situacion actual|hemos revisado|hemos analizado)/.test(f)],
        ['servicio propuesto', j.service || j.serviceName || /(proponemos|propuesta|servicio)/.test(f)],
        ['beneficios', j.arguments?.length || /(beneficio|ganariais|ganaria|ventaja|conseguir)/.test(f)],
        ['precio o presupuesto', j.budget || /(presupuesto|precio|€|eur\b|euros|inversion)/.test(f)],
        ['siguiente paso', j.nextSteps?.length || /(siguientes? pasos?|proximos? pasos?|llamada|reunion|os lo explicamos|contactanos|respondenos)/.test(f)],
      ]
      const missing = parts.filter(([, ok]) => !ok).map(([n]) => n)
      return missing.length ? fail(`Faltan: ${missing.join(', ')}`, missing.map((n) => ({ severity: n === 'servicio propuesto' ? 'alto' : 'medio', key: `seccion:${n}`, description: `A la propuesta le falta ${n}`, evidence: 'No se encuentra en el texto', location: 'propuesta', fix: `Añadir ${n}` }))) : pass('Diagnóstico, servicio, beneficios, precio y siguiente paso')
    },
  },
  {
    id: 'propuesta_precio', label: 'Precio de la propuesta', criterion: 'exactitud', types: ['propuesta'],
    run: (ctx) => {
      if (/precio de ejemplo/i.test(ctx.text)) return fail('Usa precios de ejemplo', [{ severity: 'alto', key: 'precio-ejemplo', description: 'La propuesta usa precios de EJEMPLO, no los de la agencia', evidence: '«[PRECIO DE EJEMPLO]»', location: 'presupuesto', fix: 'Configurar los precios reales (servicios.json) y rehacerla' }])
      if (/presupuesto sin configurar/i.test(ctx.text)) return unverifiable('Sin precio: el presupuesto no está configurado', [{ severity: 'medio', key: 'sin-precio', description: 'La propuesta no tiene precio', evidence: '«Presupuesto sin configurar»', location: 'presupuesto', fix: 'Configurar los precios y rehacerla' }])
      const m = /(\d[\d.,]*)\s?(€|eur\b|euros)/i.exec(ctx.text)
      if (!m) return na('La propuesta no incluye importes')
      return parseMoney(m[1]) > 0 ? pass(`Importe indicado: ${m[0]}`) : fail('Importe a 0', [{ severity: 'alto', key: 'precio-cero', description: 'Aparece un importe de 0', evidence: m[0], location: 'presupuesto', fix: 'Revisar el precio' }])
    },
  },
  // ---------- presupuesto ----------
  {
    id: 'presupuesto_calculos', label: 'Cálculos del presupuesto', criterion: 'exactitud', types: ['presupuesto', 'propuesta'],
    run: (ctx) => {
      const j = ctx.json
      const items = j?.items ?? j?.lineas ?? j?.conceptos
      if (Array.isArray(items) && items.length) {
        const issues = []
        let sum = 0
        items.forEach((it, i) => {
          const qty = Number(it.qty ?? it.cantidad ?? 1)
          const price = Number(it.price ?? it.precio ?? it.unitPrice ?? NaN)
          const total = it.total ?? it.importe
          const label = it.concept ?? it.concepto ?? it.description ?? `línea ${i + 1}`
          if (!Number.isFinite(price)) {
            issues.push({ severity: 'alto', key: `linea:${i}`, description: `«${label}» no tiene precio`, evidence: JSON.stringify(it).slice(0, 120), location: `línea ${i + 1}`, fix: 'Indicar el precio unitario' })
            return
          }
          const line = qty * price
          if (total !== undefined && !near(Number(total), line)) issues.push({ severity: 'critico', key: `linea:${i}`, description: `Importe mal calculado en «${label}»: ${qty} × ${price} = ${line.toFixed(2)}, no ${total}`, evidence: JSON.stringify(it).slice(0, 120), location: `línea ${i + 1}`, fix: `Corregir el importe a ${line.toFixed(2)}` })
          sum += line
        })
        const subtotal = j.subtotal ?? j.baseImponible ?? j.base
        if (subtotal !== undefined && !near(Number(subtotal), sum)) issues.push({ severity: 'critico', key: 'subtotal', description: `La base no cuadra: la suma de líneas es ${sum.toFixed(2)} y pone ${subtotal}`, evidence: `subtotal: ${subtotal}`, location: 'totales', fix: `Corregir la base a ${sum.toFixed(2)}` })
        const base = subtotal !== undefined ? Number(subtotal) : sum
        const rate = j.taxRate ?? j.ivaRate ?? j.iva_pct ?? (typeof j.iva === 'number' && j.iva < 1 ? j.iva : null)
        const tax = j.tax ?? j.ivaImporte ?? (typeof j.iva === 'number' && j.iva >= 1 ? j.iva : undefined)
        const r = rate === null || rate === undefined ? null : Number(rate) > 1 ? Number(rate) / 100 : Number(rate)
        if (r !== null && tax !== undefined && !near(Number(tax), base * r)) issues.push({ severity: 'critico', key: 'iva', description: `El IVA no cuadra: ${(r * 100).toFixed(0)}% de ${base.toFixed(2)} es ${(base * r).toFixed(2)}, no ${tax}`, evidence: `iva: ${tax}`, location: 'totales', fix: `Corregir el IVA a ${(base * r).toFixed(2)}` })
        const total = j.total
        const expected = base + (tax !== undefined ? Number(tax) : r !== null ? base * r : 0)
        if (total !== undefined && !near(Number(total), expected)) issues.push({ severity: 'critico', key: 'total', description: `El total no cuadra: debería ser ${expected.toFixed(2)} y pone ${total}`, evidence: `total: ${total}`, location: 'totales', fix: `Corregir el total a ${expected.toFixed(2)}` })
        return issues.length ? fail(`${issues.length} error(es) de cálculo`, issues) : pass(`${items.length} línea(s); base ${base.toFixed(2)}${total !== undefined ? `, total ${total}` : ''}: cuadra`)
      }
      // Presupuesto en texto: «Concepto ... 120 €» y «Total: 360 €».
      const lines = ctx.text.split('\n')
      const amounts = []
      const mixed = new Set()
      let total = null
      let totals = 0
      for (const l of lines) {
        // El importe de una línea es el último («3 × 50 € = 150 €»).
        const m = [...l.matchAll(/(\d[\d.,]*)\s?(€|eur\b|euros)/gi)].at(-1)
        if (!m) continue
        if (/\btotal\b/i.test(l)) {
          total = { v: parseMoney(m[1]), l }
          totals++
        } else if (!/\b(iva|subtotal|base|descuento)\b/i.test(l) && !total) {
          amounts.push(parseMoney(m[1]))
          // Rangos («600–900 €») y cuotas periódicas no se pueden sumar con importes únicos.
          if (/\d\s?€?\s?(?:[–—-]|\ba\b)\s?\d[\d.,]*\s?(?:€|eur)/i.test(l)) mixed.add('rango')
          mixed.add(/€\s?\/|\b(al|por|cada) (mes|a[nñ]o|semana)\b|\bmensual|\banual/i.test(l) ? 'periódico' : 'único')
        }
      }
      if (ctx.workType === 'propuesta' && !total) return na('Propuesta sin desglose de importes')
      if (!total || totals > 1 || mixed.size > 1 || amounts.length < 2 || /\biva\b/i.test(ctx.text)) return unverifiable('No hay un desglose que se pueda sumar automáticamente (o incluye IVA en texto): envía el presupuesto en JSON (items, subtotal, taxRate, tax, total) para verificarlo')
      const sum = amounts.reduce((a, b) => a + b, 0)
      return near(total.v, sum) ? pass(`Las ${amounts.length} líneas suman el total (${total.v})`) : fail('El total no coincide con la suma', [{ severity: 'critico', key: 'total-texto', description: `El total (${total.v}) no coincide con la suma de las líneas (${sum.toFixed(2)})`, evidence: `«${total.l.trim()}»`, location: 'totales', fix: 'Corregir el total o las líneas' }])
    },
  },
  {
    id: 'presupuesto_condiciones', label: 'Condiciones del presupuesto', criterion: 'integridad', types: ['presupuesto'],
    run: (ctx) => {
      const f = ctx.folded
      const issues = []
      if (!/\biva\b|impuesto|tax/.test(f)) issues.push({ severity: 'medio', key: 'iva-mencion', description: 'No indica si el precio incluye IVA', evidence: 'No aparece «IVA»', location: 'totales', fix: 'Indicar «IVA incluido» o el desglose' })
      if (!/(valid|vigencia|caduca)/.test(f)) issues.push({ severity: 'bajo', key: 'validez', description: 'No indica la validez del presupuesto', evidence: 'Sin fecha de validez', location: 'condiciones', fix: 'Añadir «Válido durante 30 días» o similar' })
      if (!/(forma de pago|pago|plazo)/.test(f)) issues.push({ severity: 'bajo', key: 'pago', description: 'No indica forma ni plazos de pago', evidence: 'Sin condiciones de pago', location: 'condiciones', fix: 'Añadir forma y plazos de pago' })
      return issues.length ? fail(`${issues.length} condición(es) sin indicar`, issues) : pass('IVA, validez y pago indicados')
    },
  },
]
