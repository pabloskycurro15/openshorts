// Reglas deterministas de PF CLIENT SUPPORT (sin IA): datos personales, clasificación, información que falta,
// consultas parecidas, búsqueda en documentación autorizada y detección de compromisos (plazos, promesas, soluciones).

export const CATEGORIES = { error: 'Error o fallo', acceso: 'Acceso y usuarios', cambio: 'Petición de cambio', facturacion: 'Facturación y pagos', plazo: 'Plazos y entregas', consulta: 'Consulta de uso', otro: 'Otro' }
export const PRIORITIES = { urgente: 'Urgente', alta: 'Alta', media: 'Media', baja: 'Baja' }
export const PRIORITY_ORDER = { urgente: 0, alta: 1, media: 2, baja: 3 }
export const STATUSES = { nueva: 'Nueva', pendiente: 'Pendiente', en_curso: 'En curso', esperando_respuesta: 'Esperando respuesta del cliente', resuelta: 'Resuelta' }
export const CHANNELS = { email: 'Email', whatsapp: 'WhatsApp', telefono: 'Teléfono', formulario: 'Formulario web', reunion: 'Reunión', otro: 'Otro' }

// ---------- datos personales: se ocultan al guardar (solo se guarda lo necesario) ----------
const MASKS = [
  [/(contrase(?:ñ|n)a|clave|password|pass|pin)(\s*(?:es|:|=)\s*)\S+/gi, (m, a, b) => `${a}${b}[clave oculta]`],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email oculto]'],
  [/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){4,7}(?:[ -]?[A-Z0-9]{1,3})?\b/g, '[IBAN oculto]'],
  // Teléfonos españoles: 612345678, 612 345 678, 612 34 56 78, 91 234 56 78, con +34 o 0034 delante
  [/(?:(?:\+|\b00)34[\s.-]?)?\b[6-9](?:\d{8}|\d{2}(?:[\s.-]?\d{3}){2}|\d{2}(?:[\s.-]?\d{2}){3}|\d(?:[\s.-]?\d{3})(?:[\s.-]?\d{2}){2})\b/g, '[teléfono oculto]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[número de tarjeta oculto]'],
  [/\b[XYZ]?\d{7,8}[A-HJ-NP-TV-Z]\b/g, '[documento oculto]'],
]
export function maskPersonal(text) {
  let out = String(text ?? '')
  let count = 0
  for (const [re, rep] of MASKS) out = out.replace(re, (...args) => {
    count++
    return typeof rep === 'function' ? rep(...args) : rep
  })
  return { text: out, masked: count }
}
export const hasPersonal = (text) => maskPersonal(text).masked > 0
export const SECRET = /(contrase(?:ñ|n)a|password|api[_ -]?key|token|secret)\s*[:=]\s*\S{4,}/i

// ---------- texto ----------
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()
const STOP = new Set('que los las del por para con una uno unos unas como pero mas muy hay este esta esto estos estas ese esa eso nos les sus mis tus son ser fue era han has hemos tiene tienen tengo hola buenas buenos dias gracias saludo saludos favor podeis puedes podrias quiero queria necesito vuestra vuestro nuestra nuestro cuando donde desde hasta sobre entre tambien solo todo toda todos todas otra otro algo alguna alguno cual cuales sin ver hace hacer sea estoy esta estan estamos lleva llevamos demo'.split(' '))
export function tokens(s) {
  return [...new Set(norm(s).split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)))]
}
export function jaccard(a, b) {
  const A = new Set(a)
  const B = new Set(b)
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const x of A) if (B.has(x)) inter++
  return inter / (A.size + B.size - inter)
}

// ---------- clasificación ----------
const CAT_RULES = [
  ['acceso', /\b(no puedo (entrar|acceder|iniciar)|contrasena|login|inicio de sesion|iniciar sesion|acceso|usuario bloqueado|me echa|no me deja entrar|recuperar (la )?clave)\b/],
  ['facturacion', /\b(factura|facturas|facturacion|cobro|cobrado|cargo|recibo|pago|pagos|precio|cuota|presupuesto|iva|domiciliacion)\b/],
  ['error', /\b(error|errores|fallo|falla|falla[n]?|no funciona|no carga|no va|roto|rota|caida|caido|pantalla en blanco|se cuelga|500|404|bug|no aparece|no aparecen|sin aparecer|tampoco aparece|no se ve|no llega|no llegan|sin llegar|no nos llega|no nos llegan|no se envia)\b/],
  ['plazo', /\b(cuando estara|cuando esta|plazo|plazos|fecha de entrega|entrega|retraso|cuanto tarda|cuanto falta|para cuando)\b/],
  ['cambio', /\b(cambiar|cambio|modificar|actualizar|anadir|agregar|quitar|eliminar|sustituir|poner|nuevo texto|nueva foto|nuevas fotos|subir)\b/],
  ['consulta', /\b(como (se|puedo|hago|subo|anado|cambio|pongo|veo|accedo|configuro)|donde (esta|se|puedo)|que significa|explicar|explicacion|tutorial|duda|pregunta|consulta|informacion)\b/],
]
const URGENT = /\b(urgente|urgencia|web caida|pagina caida|caida (total|de la web)|no funciona nada|no carga la web|no podemos vender|no podemos cobrar|pagos? (fallan|no funcionan)|hackead[oa]|hackeo|virus|seguridad|datos expuestos|todos los clientes)\b/
const LOW = /\b(cuando (puedas|podais)|sin prisa|no corre prisa|sugerencia|idea|curiosidad)\b/

export function classify(subject, body) {
  const t = norm(`${subject} ${body}`)
  const reasons = []
  let category = 'otro'
  for (const [cat, re] of CAT_RULES) {
    const m = t.match(re)
    if (m) {
      category = cat
      reasons.push(`categoría «${CATEGORIES[cat]}» por «${m[0]}»`)
      break
    }
  }
  let priority = 'media'
  const u = t.match(URGENT)
  const l = t.match(LOW)
  if (u) {
    priority = 'urgente'
    reasons.push(`prioridad urgente por «${u[0]}»`)
  } else if (l) {
    priority = 'baja'
    reasons.push(`prioridad baja por «${l[0]}»`)
  } else if (['error', 'acceso'].includes(category)) {
    priority = 'alta'
    reasons.push('prioridad alta: error o problema de acceso')
  } else if (category === 'consulta') {
    priority = 'baja'
    reasons.push('prioridad baja: consulta de uso')
  } else reasons.push('prioridad media por defecto')
  return { category, priority, reasons }
}

// ---------- información que falta ----------
const HAS = {
  where: /\b(https?|www|\.com|\.es|pagina|seccion|apartado|formulario|boton|menu|portada|inicio|tienda|carrito|blog|contacto|reservas?|panel|app|aplicacion|perfil|ficha)\b/,
  when: /\b(hoy|ayer|desde|esta manana|esta tarde|anoche|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|\d{1,2}[/:]\d{1,2}|hace (un|una|unos|unas|\d))\b/,
  device: /\b(movil|telefono|iphone|android|ordenador|portatil|pc|mac|tablet|ipad|chrome|safari|firefox|edge|navegador|windows)\b/,
  steps: /\b(al (pulsar|hacer|entrar|intentar|darle)|cuando (pulso|entro|intento|le doy)|paso|pasos|despues de)\b/,
  user: /\b(usuario|cuenta|perfil|administrador|admin|con el correo|mi acceso)\b/,
  message: /\b(mensaje|sale|aparece|pone|dice|aviso|error \d+|codigo)\b/,
  invoice: /\b(factura\s*(n|num|numero)?\s*[a-z]*[-/]?\d+|f-?\d+|\d{4}[-/]\d+)\b/,
  what: /.{60,}/,
}
export const MISSING_QUESTIONS = {
  project: '¿A qué proyecto o servicio se refiere la consulta?',
  where: '¿En qué página, sección o pantalla ocurre? (si es posible, el enlace)',
  when: '¿Desde cuándo ocurre o cuándo lo has visto por última vez?',
  device: '¿Desde qué dispositivo y navegador (por ejemplo, móvil con Safari u ordenador con Chrome)?',
  steps: '¿Qué pasos sigues justo antes de que aparezca el problema?',
  screenshot: 'Si puedes, una captura de pantalla del problema (sin contraseñas ni datos de terceros).',
  user: '¿Con qué usuario o perfil intentas entrar? (no nos envíes nunca la contraseña)',
  message: '¿Qué mensaje aparece exactamente al intentarlo?',
  what: '¿Qué cambio concreto necesitas (texto, imagen o dato exacto)?',
  invoice: '¿A qué factura te refieres (número o fecha)?',
  deliverable: '¿Sobre qué entrega o parte del proyecto quieres saber el plazo?',
}
export function missingInfo(category, text, { needsProject = false } = {}) {
  const t = norm(text)
  const out = []
  const ask = (code) => out.push({ code, question: MISSING_QUESTIONS[code] })
  if (needsProject) ask('project')
  if (category === 'error') {
    if (!HAS.where.test(t)) ask('where')
    if (!HAS.when.test(t)) ask('when')
    if (!HAS.device.test(t)) ask('device')
    if (!HAS.steps.test(t)) ask('steps')
    if (!/\b(captura|pantallazo|imagen adjunta|adjunto)\b/.test(t)) ask('screenshot')
  } else if (category === 'acceso') {
    if (!HAS.user.test(t)) ask('user')
    if (!HAS.message.test(t)) ask('message')
    if (!HAS.device.test(t)) ask('device')
  } else if (category === 'cambio') {
    if (!HAS.what.test(t)) ask('what')
    if (!HAS.where.test(t)) ask('where')
  } else if (category === 'facturacion') {
    if (!HAS.invoice.test(t)) ask('invoice')
  } else if (category === 'plazo') {
    if (!HAS.where.test(t) && t.length < 60) ask('deliverable')
  }
  return out
}

// ---------- documentación autorizada ----------
const sentences = (body) => String(body).split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 15)
// focus (normalmente el asunto) pesa el doble al elegir la frase más útil de cada documento.
export function searchDocs(query, docs, { limit = 3, focus = '' } = {}) {
  const q = tokens(query)
  const f = new Set(tokens(focus))
  if (!q.length) return []
  const scored = []
  for (const d of docs) {
    const tt = new Set(tokens(d.title))
    const bt = new Set(tokens(d.body))
    const hits = q.filter((w) => tt.has(w) || bt.has(w))
    const score = hits.reduce((s, w) => s + (tt.has(w) ? 2 : 1), 0)
    if (hits.length < 2 && !(hits.length === 1 && tt.has(hits[0]) && q.length <= 3)) continue
    let best = null
    for (const s of sentences(d.body)) {
      const st = new Set(tokens(s))
      const hit = q.filter((w) => st.has(w))
      const n = hit.reduce((a, w) => a + (f.has(w) ? 2 : 1), 0)
      if (hit.length && (!best || n > best.n)) best = { n, s }
    }
    if (!best) continue
    scored.push({ docId: d.id, title: d.title, version: d.version, scope: d.project_id ? 'proyecto' : d.client_id ? 'cliente' : 'general', score, matched: hits, excerpt: best.s.slice(0, 320) })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit)
}

// ---------- compromisos que no se pueden inventar ----------
const COMMIT_RULES = [
  ['plazo', /\b(en|dentro de|antes de) (\d+|un|una|dos|tres|cuatro|cinco|unos?|unas?|pocas?|pocos?) (minutos?|horas?|dias?|días?|semanas?|meses?)\b/gi],
  ['plazo', /\b(hoy mismo|mañana|manana|esta tarde|esta semana|la semana que viene|la proxima semana|la próxima semana|antes del? (lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|fin de semana|\d+)|el (lunes|martes|miércoles|miercoles|jueves|viernes)|en breve|enseguida|cuanto antes|lo antes posible|\d{1,2}\/\d{1,2}(\/\d{2,4})?)\b/gi],
  ['promesa', /\b(garantiz\w*|te prometo|prometemos|os prometemos|sin (ningún )?coste|gratis|gratuit\w*|reembols\w*|descuento\w*|compensaci[oó]n|abonaremos|devolveremos|no se volverá a repetir|no volverá a pasar)\b/gi],
  ['precio', /(?:\d[\d.,]*\s?(?:€|euros?\b|eur\b)|€\s?\d[\d.,]*)/gi],
  ['solucion', /\b(ya (está|esta|lo hemos|la hemos|se ha) (arreglad|solucionad|resuelt|corregid)\w*|hemos (arreglado|solucionado|corregido|resuelto)|(está|esta|quedó|queda) (arreglad|solucionad|resuelt|corregid)\w*|la causa (es|era|ha sido))\b/gi],
]
export const COMMIT_LABEL = { precio: 'Importe', plazo: 'Plazo o fecha', promesa: 'Promesa económica o garantía', solucion: 'Afirma una solución o causa' }
// Devuelve los compromisos del texto que no aparecen en las fuentes confirmadas (documentación autorizada o
// información del responsable). Lo que está en las fuentes no se marca: no es inventado.
export function findCommitments(text, sourcesText = '') {
  const src = ` ${norm(sourcesText)} ` // con espacios: se comparan palabras completas («50 €» no está en «150 €»)
  const out = []
  for (const [kind, re] of COMMIT_RULES) {
    for (const m of String(text).matchAll(re)) {
      const phrase = m[0]
      if (src.includes(` ${norm(phrase)} `)) continue
      if (!out.some((o) => o.text.toLowerCase() === phrase.toLowerCase())) out.push({ kind, label: COMMIT_LABEL[kind], text: phrase })
    }
  }
  return out
}

// ---------- tiempos ----------
export const hoursBetween = (a, b) => (a && b ? Math.round(((Date.parse(b) - Date.parse(a)) / 3_600_000) * 10) / 10 : null)
export function median(xs) {
  const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b)
  if (!v.length) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 10) / 10
}
export const mean = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined)
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null
}
