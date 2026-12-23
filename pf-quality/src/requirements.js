// Requisitos y restricciones del encargo: se extraen y se comprueban contra el resultado.
// Cada comprobación dice CÓMO se ha comprobado: estructura (HTML, archivos, pruebas) o coincidencia de texto.
// Lo que no se puede comprobar queda como «no_verificable», nunca como cumplido.
import { unsourcedClaims } from './claims.js'
import { fold, snippet, words } from './content.js'

const STOP = new Set(fold(`a al algo algun alguna algunas alguno algunos ante antes aqui asi aun cada como con contra cual cuando de del desde donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estas este esto estos ha hace hacer han hasta hay la las le les lo los mas me mi mis mucho muy nada ni no nos o otra otro para pero poco por porque que quien se sea segun ser si sin sobre son su sus tambien tan te tener tiene todo todos tu un una unas uno unos y ya debe deben debera tenga tengan incluir incluya incluye quiero necesito haz hazme crea crear preparar prepara realiza realizar entregar entrega cliente usuario favor puede pueda puedan
  the and for with que lo`).split(/\s+/))
const ESSENTIAL = /\b(imprescindible|obligatori[oa]s?|esencial(es)?|debe[n]?|tiene[n]? que|requisito)\b/i
 // Frases que describen el encargo en sí («Crea una web…», «Busca 20…»): se comprueban, pero si no aparecen
// literalmente no se cuenta como fallo (las cubren las comprobaciones del tipo de trabajo).
const ORDER_VERB = /^\s*(crea|crear|prepara|preparar|haz|hazme|escribe|redacta|disena|desarrolla|busca|buscar|elabora|genera|realiza|quiero|necesito|revisa|analiza)\b/i
// Requisitos sobre la forma de trabajar o el estilo: no aparecen como palabras en el resultado.
const STYLE = /^\s*(tono|estilo|clar[oa]s?|claridad|sencill\w*|comprensible|cercan\w*|profesional|pedir|respetar|evitar|mantener|usar|utilizar|cuidar|adaptar|explicar|responder)\b/
const CONSTRAINT = /^\s*(no\s|sin\s|nunca\s|m[aá]ximo|como m[aá]ximo|menos de|no m[aá]s de|en (espa[nñ]ol|ingl[eé]s|catal[aá]n))/i

export const keyTerms = (text) => [...new Set(words(fold(text).replace(/[^\p{L}\p{N}\s-]/gu, ' ')).filter((w) => w.length >= 4 && !STOP.has(w)))]
const stem = (w) => w.slice(0, Math.max(4, Math.min(6, w.length - 2)))

// Divide el texto del encargo en requisitos y restricciones.
export function extractRequirements(request) {
  const reqs = request.requirements.map((r) => ({ ...r, origin: 'indicado' }))
  const constraints = [...request.constraints]
  const explicit = reqs.length > 0
  if (request.text) {
    const segments = request.text
      .split(/\r?\n|;|•|(?:^|\s)[-*]\s|\.\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/)
      .map((s) => s.replace(/^\s*\d+[.)]\s*/, '').trim())
      .filter((s) => s.length > 3)
    let first = true
    for (const seg of segments) {
      // La primera frase suele describir el encargo («Correo para…», «Web para…»): si no aparece
      // literalmente, no es un fallo, salvo que pida algo concreto («incluye…», «añade…»).
      const isFirst = first
      first = false
      if (CONSTRAINT.test(seg)) {
        constraints.push(seg)
        continue
      }
      // Con requisitos explícitos, el texto solo aporta restricciones.
      if (explicit) continue
      const essential = ESSENTIAL.test(seg)
      // Una pregunta («¿cómo evoluciona cada mes?») se responde; no aparece literalmente en el resultado.
      const soft = /[¿?]/.test(seg) || ORDER_VERB.test(fold(seg)) || (isFirst && !/^\s*(incluy|anad|agreg|pon|tenga|debe|que )/i.test(fold(seg)))
      // «Una web con inicio, servicios, galería y contacto» → un requisito por elemento de la lista.
      const m = /^(.*?\b(?:con|incluya|incluye|incluir|que tenga|:))\s+(.+)$/i.exec(seg)
      const list = m ? m[2].split(/,\s*|\s+y\s+|\s+e\s+/).map((x) => x.trim()).filter(Boolean) : []
      if (list.length >= 2) {
        const head = m[1].replace(/\s*(con|incluya|incluye|incluir|que tenga)?\s*:?\s*$/i, '').trim()
        if (head && keyTerms(head).length) reqs.push({ text: head, essential, soft: soft || ORDER_VERB.test(fold(head)), origin: 'extraído' })
        for (const item of list) if (keyTerms(item).length) reqs.push({ text: item, essential, origin: 'extraído' })
      } else {
        // «Debe tener diseño adaptable y un botón de reservar» → dos requisitos.
        const halves = seg.split(/\s+y\s+/)
        if (halves.length === 2 && halves.every((h) => keyTerms(h).length >= 2)) for (const h of halves) reqs.push({ text: h.trim(), essential, soft, origin: 'extraído' })
        else if (keyTerms(seg).length) reqs.push({ text: seg, essential, soft, origin: 'extraído' })
      }
    }
  }
  const seen = new Set()
  return {
    requirements: reqs.filter((r) => {
      const k = fold(r.text)
      if (seen.has(k)) return false
      seen.add(k)
      return true
    }).slice(0, 60),
    constraints: [...new Set(constraints)].slice(0, 30),
  }
}

// ---------- verificadores estructurales ----------
const has = (re, s) => re.test(s ?? '')
export const isResponsive = (ctx) => has(/<meta[^>]+name=["']viewport["']/i, ctx.html) && (has(/@media/i, ctx.css) || has(/class=["'][^"']*\b(container|row|col-|grid|flex|sm:|md:|lg:)/i, ctx.html))
const linkTexts = (html) => [...String(html).matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ tag: m[1].toLowerCase(), attrs: m[0].slice(0, m[0].indexOf('>')), text: fold(m[2].replace(/<[^>]+>/g, ' ')).trim() }))
const headings = (html) => [...String(html).matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map((m) => fold(m[1].replace(/<[^>]+>/g, ' ')).trim())
const ids = (html) => [...String(html).matchAll(/\sid=["']([^"']+)["']/gi)].map((m) => fold(m[1]))

const STRUCTURAL = [
  {
    // «aviso-legal.html»: un archivo pedido por su nombre se busca entre los entregados.
    re: /^\s*([\w./-]+\.(?:html?|css|m?js|json|xml|txt|md|svg|png|webmanifest))\s*$/i,
    when: (ctx) => Object.keys(ctx.files).length > 0,
    check: (ctx, m) => {
      const hit = Object.keys(ctx.files).find((p) => p === m[1] || p.endsWith(`/${m[1]}`))
      return hit ? { status: 'cumplido', evidence: `Archivo entregado: ${hit}` } : { status: 'incumplido', evidence: `No se ha entregado el archivo «${m[1]}»` }
    },
  },
  {
    re: /\b(adaptable|responsive|responsiv[oa]|m[oó]vil(es)?|movil(es)?)\b/i,
    when: (ctx) => Boolean(ctx.html),
    check: (ctx) => (isResponsive(ctx)
      ? { status: 'cumplido', evidence: 'Tiene <meta name="viewport"> y reglas adaptables (@media o rejilla)' }
      : { status: 'incumplido', evidence: has(/<meta[^>]+name=["']viewport["']/i, ctx.html) ? 'Tiene viewport pero ninguna regla @media ni rejilla adaptable' : 'Falta <meta name="viewport">: en móvil se verá como en escritorio' }),
    note: 'Comprobación estructural del código; no sustituye a probarla en un móvil real.',
  },
  {
    re: /\bformulario\b/i,
    when: (ctx) => Boolean(ctx.html),
    check: (ctx) => (has(/<form\b/i, ctx.html) ? { status: 'cumplido', evidence: 'Hay un <form> en el HTML' } : { status: 'incumplido', evidence: 'No hay ningún <form> en el HTML' }),
  },
  {
    re: /\bbot[oó]n(es)?\b(?:\s+(?:de|para|que)\s+)?([\p{L}\s]{3,40})?/iu,
    when: (ctx) => Boolean(ctx.html),
    check: (ctx, m) => {
      const target = keyTerms(m[2] ?? '').filter((w) => !['boton', 'botones'].includes(w))
      const all = linkTexts(ctx.html)
      if (!target.length) return all.length ? { status: 'cumplido', evidence: `${all.length} botón(es) o enlace(s)` } : { status: 'incumplido', evidence: 'No hay botones ni enlaces' }
      const hit = all.find((b) => target.some((t) => b.text.includes(stem(t))))
      return hit ? { status: 'cumplido', evidence: `Botón/enlace «${hit.text.slice(0, 60)}»` } : { status: 'incumplido', evidence: `Ningún botón o enlace con «${target.join(' ')}»` }
    },
    note: 'Se comprueba que el botón existe; que funcione al pulsarlo requiere probarlo en el navegador.',
  },
  {
    re: /\b(p[aá]gina|secci[oó]n|apartado)(?:s|es)?\s+(?:de\s+|del\s+)?([\p{L}]{3,30})/iu,
    when: (ctx) => Boolean(ctx.html),
    check: (ctx, m) => {
      const t = stem(fold(m[2]))
      const where = [
        Object.keys(ctx.files).find((p) => fold(p).includes(t)) && 'archivo',
        ids(ctx.html).some((i) => i.includes(t)) && 'id',
        headings(ctx.html).some((h) => h.includes(t)) && 'título',
        linkTexts(ctx.html).some((b) => b.text.includes(t)) && 'menú/enlace',
      ].filter(Boolean)
      return where.length ? { status: 'cumplido', evidence: `«${m[2]}» encontrado como ${where.join(', ')}` } : { status: 'incumplido', evidence: `No hay archivo, sección, título ni enlace «${m[2]}»` }
    },
  },
  {
    re: /\b(pwa|offline|sin conexi[oó]n|instalable)\b/i,
    when: () => true,
    check: (ctx) => {
      const manifest = has(/rel=["']manifest["']/i, ctx.html) || Object.keys(ctx.files).some((p) => /manifest\.(webmanifest|json)$/i.test(p))
      const sw = Object.values(ctx.files).some((v) => /serviceWorker\.register/.test(v)) || has(/serviceWorker\.register/, ctx.html)
      return manifest && sw ? { status: 'cumplido', evidence: 'Manifiesto web y registro de service worker presentes' } : { status: 'incumplido', evidence: `${manifest ? '' : 'Falta el manifiesto web. '}${sw ? '' : 'No se registra ningún service worker.'}`.trim() }
    },
    note: 'Presencia de manifiesto y service worker; la instalación real se prueba en el navegador.',
  },
  {
    re: /\b(pruebas|tests?|testeado)\b/i,
    when: () => true,
    check: (ctx, m) => {
      const t = ctx.artifacts.tests
      const files = Object.keys(ctx.files).filter((p) => /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[jt]sx?$/i.test(p))
      if (!t && !files.length) return { status: 'no_verificable', evidence: 'No se ha aportado ningún resultado ni archivo de pruebas' }
      // «Que tenga pruebas» se cumple si existen; «que pasen» exige que no falle ninguna.
      const mustPass = /(pasen|superen|sin fallos|en verde|correctamente|funcionen)/i.test(m.input)
      if (mustPass && t && Number(t.failed) > 0) return { status: 'incumplido', evidence: `${t.failed} prueba(s) fallan de ${Number(t.passed) + Number(t.failed)}` }
      if (mustPass && !t) return { status: 'no_verificable', evidence: 'Hay archivos de pruebas pero no el resultado de ejecutarlas' }
      return { status: 'cumplido', evidence: t ? `Hay pruebas: ${t.passed} superadas, ${t.failed ?? 0} fallidas (los fallos se revisan aparte)` : `${files.length} archivo(s) de pruebas` }
    },
  },
]

// ---------- comprobación de un requisito ----------
export function verifyRequirement(req, ctx) {
  // «Sin testimonios inventados», «No promete resultados»… como requisito: se comprueba como restricción (que NO aparezca).
  if (CONSTRAINT.test(req.text) && !/^\s*sin conexi/i.test(req.text)) return { method: 'texto', ...verifyConstraint(req.text, ctx) }
  for (const s of STRUCTURAL) {
    const m = s.re.exec(req.text)
    if (m && s.when(ctx)) return { ...s.check(ctx, m), method: 'estructura', note: s.note ?? null }
  }
  const terms = keyTerms(req.text)
  if (!terms.length) return { status: 'no_verificable', evidence: 'El requisito no tiene términos comprobables', method: 'ninguno' }
  const found = terms.filter((t) => ctx.folded.includes(stem(t)))
  const ratio = found.length / terms.length
  if (ratio >= 0.6) {
    const i = ctx.folded.indexOf(stem(found[0]))
    return { status: 'cumplido', evidence: `Aparece en el resultado: «${snippet(ctx.text, i)}»`, method: 'texto', note: 'Coincidencia de texto: indica que se trata, no que esté bien hecho.' }
  }
  if (!found.length) {
    if (req.soft || /[¿?]/.test(req.text) || STYLE.test(fold(req.text))) return { status: 'no_verificable', evidence: `Describe el encargo y no aparece literalmente (${terms.slice(0, 6).join(', ')}): lo cubren las comprobaciones del tipo de trabajo`, method: 'texto' }
    return { status: 'no_encontrado', evidence: `Ninguno de estos términos aparece: ${terms.slice(0, 6).join(', ')}`, method: 'texto' }
  }
  return { status: 'no_verificable', evidence: `Solo aparecen ${found.length} de ${terms.length} términos (${found.join(', ')})`, method: 'texto', note: 'Coincidencia parcial: hace falta revisarlo a mano o con un modelo.' }
}

// ---------- restricciones ----------
const EMOJI = /\p{Extended_Pictographic}/u
export function verifyConstraint(c, ctx) {
  const f = fold(c)
  let m = /(?:m[aá]ximo|como maximo|no mas de|menos de)\s+(\d+)\s+(palabras|caracteres|lineas|paginas|negocios|elementos)/.exec(f)
  if (m) {
    const limit = Number(m[1])
    const unit = m[2]
    const n = unit === 'palabras' ? words(ctx.text).length : unit === 'caracteres' ? ctx.text.length : unit === 'lineas' ? ctx.text.split('\n').length : (ctx.items?.length ?? null)
    if (n === null) return { status: 'no_verificable', evidence: `No se puede contar «${unit}» en este resultado` }
    const over = f.includes('menos de') ? n >= limit : n > limit
    return over ? { status: 'incumplido', evidence: `Tiene ${n} ${unit}; el límite es ${limit}` } : { status: 'cumplido', evidence: `${n} ${unit} (límite ${limit})` }
  }
  if (/sin emojis?|no (usar|uses|incluir|incluyas) emojis?/.test(f)) return EMOJI.test(ctx.text) ? { status: 'incumplido', evidence: 'Contiene emojis' } : { status: 'cumplido', evidence: 'Sin emojis' }
  m = /en (espanol|ingles)/.exec(f)
  if (m) {
    const es = (ctx.folded.match(/\b(el|la|los|las|que|para|con|por|una|del|de|en|y|un|es|no)\b/g) ?? []).length
    const en = (ctx.folded.match(/\b(the|and|for|with|that|this|your|you|are|of|to|in|is|it)\b/g) ?? []).length
    if (es + en < 10) return { status: 'no_verificable', evidence: 'Texto demasiado corto para saber el idioma' }
    const isEs = es > en * 2
    const ok = m[1] === 'espanol' ? isEs : en > es * 2
    return ok ? { status: 'cumplido', evidence: `Idioma coherente (${es} palabras frecuentes en español, ${en} en inglés)` } : { status: 'incumplido', evidence: `No parece estar en ${m[1] === 'espanol' ? 'español' : 'inglés'} (${es} es / ${en} en)` }
  }
  // «No inventar datos», «no prometer resultados»: se buscan afirmaciones y cifras sin fuente (lo que se ve en el texto).
  if (/^(no|sin|nunca)\b.*(invent|promet|garantiz)/.test(f)) {
    const claims = unsourcedClaims(ctx.text, 1)
    return claims.length
      ? { status: 'incumplido', evidence: `Afirmación sin fuente (${claims[0].what}): «${claims[0].sentence.slice(0, 120)}»` }
      : { status: 'cumplido', evidence: 'No se ven promesas, superlativos ni cifras sin fuente', note: 'Comprobación de texto: no demuestra que cada dato sea cierto.' }
  }
  const sentences = ctx.folded.split(/(?<=[.!?])\s+|\n+/)
  m = /^(?:no|sin|nunca)\s+(?:pedir|pidas|pide|solicitar|solicites)\s+(.+)$/.exec(f)
  if (m) {
    const terms = keyTerms(m[1])
    const hit = sentences.find((s) => terms.some((t) => s.includes(stem(t))) && /\b(envia|enviar|enviame|envianos|indica|dinos|dime|danos|facilita|pasa|manda|escribe|necesitamos|cual es)/.test(s) && !/\b(no|nunca|jamas)\b/.test(s))
    return hit ? { status: 'incumplido', evidence: `Lo pide: «${hit.trim().slice(0, 120)}»` } : { status: 'cumplido', evidence: `No pide ${terms.join(', ')}` }
  }
  m = /^(?:no|sin|nunca)\s+(?:se\s+)?(?:incluir|incluyas|mencionar|menciones|usar|uses|poner|pongas|hablar de|hables de|dar|des)?\s*(.+)$/.exec(f)
  if (m) {
    const terms = keyTerms(m[1])
    if (!terms.length) return { status: 'no_verificable', evidence: 'Restricción sin términos comprobables' }
    const priceLike = /precio|importe|coste|tarifa|euros?/.test(m[1])
    // Cada alternativa («precios ni descuentos») cuenta si aparecen TODAS sus palabras en una frase que no la niega.
    const alternatives = m[1].split(/,|\bni\b|\bo\b|\by\b/).map(keyTerms).filter((a) => a.length)
    const hit = alternatives.find((a) => sentences.some((s) => a.every((t) => s.includes(stem(t))) && !new RegExp(`\\b(no|nunca|jamas|sin|ni)\\b[^,;:]{0,40}${stem(a[0])}`).test(s)))?.join(' ') ?? (priceLike && /\d\s?(€|eur\b|euros)/i.test(ctx.text) ? 'cifra en euros' : null)
    return hit ? { status: 'incumplido', evidence: `Aparece «${hit}» en el resultado` } : { status: 'cumplido', evidence: `No aparece ${terms.join(', ')}` }
  }
  return { status: 'no_verificable', evidence: 'No hay una comprobación automática para esta restricción' }
}
