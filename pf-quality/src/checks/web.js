// Comprobaciones de páginas web, aplicaciones/PWA y diseños en HTML/CSS (análisis estático del código).
import { fold } from '../content.js'
import { isResponsive } from '../requirements.js'
import { fail, na, pass, unverifiable } from './general.js'

const WEBLIKE = ['web', 'app', 'diseno']
const tags = (html, name) => [...String(html).matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0])
const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1] ?? null
const needHtml = (fn) => (ctx) => (ctx.html ? fn(ctx) : na('No hay HTML que analizar'))

// Contraste WCAG entre dos colores #rgb/#rrggbb.
const hex = (c) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255)
}
const lum = (rgb) => rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a, b) => {
  const [x, y] = [hex(a), hex(b)]
  if (!x || !y) return null
  const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p)
  return (l1 + 0.05) / (l2 + 0.05)
}

export const WEB = [
  {
    id: 'web_basico', label: 'Estructura básica del documento', criterion: 'integridad', types: WEBLIKE,
    run: needHtml((ctx) => {
      const issues = []
      const miss = (cond, severity, what, fix) => cond || issues.push({ severity, key: `basico:${what}`, description: `Falta ${what}`, evidence: 'No aparece en el HTML', location: 'HTML', fix })
      miss(/<!doctype html>/i.test(ctx.htmlMain), 'bajo', 'la declaración <!doctype html>', 'Añadir <!doctype html> al principio')
      miss(/<html[^>]+lang=/i.test(ctx.htmlMain), 'bajo', 'el idioma (<html lang="es">)', 'Añadir lang="es"')
      miss(/<meta[^>]+charset/i.test(ctx.htmlMain), 'bajo', 'la codificación (<meta charset="utf-8">)', 'Añadir <meta charset="utf-8">')
      miss(/<title>[^<]{3,}<\/title>/i.test(ctx.htmlMain), 'medio', 'el título de la página (<title>)', 'Añadir un <title> descriptivo')
      miss(/<meta[^>]+name=["']description["']/i.test(ctx.htmlMain), 'bajo', 'la descripción para buscadores (meta description)', 'Añadir <meta name="description">')
      const h1 = tags(ctx.htmlMain, 'h1').length
      if (h1 !== 1) issues.push({ severity: 'bajo', key: 'h1', description: h1 ? `Hay ${h1} títulos <h1>` : 'No hay ningún título <h1>', evidence: `${h1} <h1>`, location: 'HTML', fix: 'Usar un único <h1> por página' })
      return issues.length ? fail(`${issues.length} elemento(s) básicos que faltan (página principal)`, issues) : pass('Página principal: doctype, idioma, codificación, título, descripción y un <h1>')
    }),
  },
  {
    id: 'web_adaptable', label: 'Diseño adaptable a móviles', criterion: 'funcionalidad', types: WEBLIKE,
    run: needHtml((ctx) => (isResponsive(ctx)
      ? pass('Viewport y reglas adaptables presentes (estático; conviene probarlo en un móvil real)')
      : fail('No es adaptable', [{ severity: 'alto', key: 'adaptable', description: 'La página no está preparada para móviles', evidence: /name=["']viewport/i.test(ctx.html) ? 'Hay viewport pero ninguna regla @media ni rejilla' : 'Falta <meta name="viewport">', location: 'HTML/CSS', fix: 'Añadir <meta name="viewport" content="width=device-width, initial-scale=1"> y reglas @media' }]))),
  },
  {
    id: 'web_enlaces', label: 'Botones y enlaces', criterion: 'funcionalidad', types: WEBLIKE,
    run: needHtml((ctx) => {
      const issues = []
      const anchors = tags(ctx.html, 'a')
      const ids = new Set([...ctx.html.matchAll(/\sid=["']([^"']+)["']/gi)].map((m) => m[1]))
      const dead = anchors.filter((a) => {
        const h = attr(a, 'href')
        return h === null || h === '' || h === '#' || /^javascript:/i.test(h)
      })
      if (dead.length) issues.push({ severity: 'medio', key: 'enlaces-vacios', description: `${dead.length} enlace(s) o botón(es) sin destino`, evidence: dead.slice(0, 3).map((a) => a.slice(0, 80)).join(' | '), location: 'HTML', fix: 'Darles un destino real (href) o una acción' })
      const brokenAnchors = anchors.map((a) => attr(a, 'href')).filter((h) => h && /^#./.test(h) && !ids.has(h.slice(1)))
      if (brokenAnchors.length) issues.push({ severity: 'medio', key: 'anclas-rotas', description: `${brokenAnchors.length} enlace(s) a secciones que no existen`, evidence: [...new Set(brokenAnchors)].slice(0, 5).join(', '), location: 'HTML', fix: 'Crear esas secciones (id) o corregir los enlaces' })
      const fileNames = new Set(Object.keys(ctx.files).map((p) => p.replace(/^\.?\//, '')))
      if (fileNames.size) {
        const missing = anchors.map((a) => attr(a, 'href')).filter((h) => h && /^[\w./-]+\.html?$/i.test(h) && !fileNames.has(h.replace(/^\.?\//, '')))
        if (missing.length) issues.push({ severity: 'alto', key: 'paginas-faltan', description: `Enlaces a ${missing.length} página(s) que no se han entregado`, evidence: [...new Set(missing)].join(', '), location: 'archivos', fix: 'Entregar esas páginas o quitar los enlaces' })
      }
      const emptyButtons = tags(ctx.html, 'button').length - [...ctx.html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].filter((m) => m[1].replace(/<[^>]+>/g, '').trim() || /aria-label=/i.test(m[0])).length
      if (emptyButtons > 0) issues.push({ severity: 'medio', key: 'botones-sin-texto', description: `${emptyButtons} botón(es) sin texto ni etiqueta`, evidence: 'Botones vacíos', location: 'HTML', fix: 'Añadir texto o aria-label' })
      const http = [...ctx.html.matchAll(/(?:src|href)=["'](http:\/\/[^"']+)["']/gi)].map((m) => m[1])
      if (http.length) issues.push({ severity: 'medio', key: 'http', description: `${http.length} recurso(s) por http:// (no seguro)`, evidence: http.slice(0, 3).join(', '), location: 'HTML', fix: 'Usar https://' })
      const total = anchors.length + tags(ctx.html, 'button').length
      return issues.length ? fail(`${total} botones/enlaces; ${issues.length} problema(s)`, issues, { note: 'Que cada botón haga lo que debe al pulsarlo solo se verifica probándolo en el navegador.' }) : pass(`${total} botones/enlaces con destino`)
    }),
  },
  {
    id: 'web_accesibilidad', label: 'Accesibilidad básica', criterion: 'presentacion', types: WEBLIKE,
    run: needHtml((ctx) => {
      const issues = []
      const imgs = tags(ctx.html, 'img')
      const noAlt = imgs.filter((t) => attr(t, 'alt') === null)
      if (noAlt.length) issues.push({ severity: 'medio', key: 'alt', description: `${noAlt.length} de ${imgs.length} imagen(es) sin texto alternativo`, evidence: noAlt.slice(0, 2).map((t) => t.slice(0, 80)).join(' | '), location: 'imágenes', fix: 'Añadir alt descriptivo (o alt="" si es decorativa)' })
      const inputs = tags(ctx.html, 'input').filter((t) => !/type=["'](hidden|submit|button)["']/i.test(t))
      const labelled = new Set([...ctx.html.matchAll(/<label[^>]+for=["']([^"']+)["']/gi)].map((m) => m[1]))
      const unl = inputs.filter((t) => !attr(t, 'aria-label') && !labelled.has(attr(t, 'id') ?? '\0'))
      if (unl.length) issues.push({ severity: 'bajo', key: 'labels', description: `${unl.length} campo(s) de formulario sin etiqueta`, evidence: unl.slice(0, 2).map((t) => t.slice(0, 80)).join(' | '), location: 'formularios', fix: 'Asociar un <label for> o aria-label' })
      // Contraste de reglas CSS con color y fondo explícitos.
      const low = []
      for (const m of ctx.css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const c = /(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,6})\b/i.exec(m[2])?.[1]
        const b = /background(?:-color)?\s*:\s*(#[0-9a-f]{3,6})\b/i.exec(m[2])?.[1]
        const r = c && b ? contrast(c, b) : null
        if (r !== null && r < 4.5) low.push(`${m[1].trim().slice(0, 40)} (${c} sobre ${b}: ${r.toFixed(1)}:1)`)
      }
      if (low.length) issues.push({ severity: 'medio', key: 'contraste', description: `${low.length} combinación(es) de color con poco contraste (WCAG pide 4,5:1)`, evidence: low.slice(0, 3).join(' | '), location: 'CSS', fix: 'Oscurecer el texto o aclarar el fondo' })
      return issues.length ? fail(`${issues.length} problema(s) de accesibilidad`, issues) : pass(`${imgs.length} imagen(es) con alt; campos etiquetados; contraste correcto donde se puede medir`)
    }),
  },
  {
    id: 'web_legal', label: 'Páginas legales (web de negocio)', criterion: 'integridad', types: ['web'],
    run: needHtml((ctx) => {
      const f = fold(ctx.html + Object.keys(ctx.files).join(' '))
      const missing = [['aviso legal', /aviso[\s-]?legal/], ['política de privacidad', /privacidad/], ['política de cookies', /cookies/]].filter(([, re]) => !re.test(f)).map(([n]) => n)
      return missing.length
        ? fail(`Faltan: ${missing.join(', ')}`, [{ severity: 'medio', key: 'legal', description: `Faltan páginas o enlaces legales: ${missing.join(', ')}`, evidence: 'No aparecen en el HTML ni en los archivos', location: 'pie de página', fix: 'Añadir aviso legal (LSSI art. 10), privacidad (RGPD) y cookies si se usan' }])
        : pass('Aviso legal, privacidad y cookies enlazados')
    }),
  },
  {
    id: 'app_pwa', label: 'Requisitos de PWA', criterion: 'funcionalidad', types: ['app', 'web'],
    run: (ctx) => {
      if (!/\b(pwa|instalable|offline|sin conexion)\b/.test(fold(ctx.request.text + ctx.request.requirements.map((r) => r.text).join(' ')))) return na('El encargo no pide una PWA')
      const files = Object.entries(ctx.files)
      const mf = files.find(([p]) => /manifest\.(webmanifest|json)$/i.test(p))
      const issues = []
      if (!mf) issues.push({ severity: 'alto', key: 'pwa-manifest', description: 'Falta el manifiesto web', evidence: 'Ningún manifest.json / .webmanifest', location: 'archivos', fix: 'Añadir manifest con name, icons, start_url y display' })
      else {
        let m = null
        try {
          m = JSON.parse(mf[1])
        } catch {
          issues.push({ severity: 'alto', key: 'pwa-manifest-json', description: 'El manifiesto no es JSON válido', evidence: mf[0], location: mf[0], fix: 'Corregir el JSON' })
        }
        if (m) {
          const lack = ['name', 'icons', 'start_url', 'display'].filter((k) => !m[k] || (k === 'icons' && !m.icons.length))
          if (lack.length) issues.push({ severity: 'medio', key: 'pwa-campos', description: `Al manifiesto le falta: ${lack.join(', ')}`, evidence: mf[0], location: mf[0], fix: 'Completar esos campos' })
        }
      }
      if (!files.some(([, v]) => /serviceWorker\.register/.test(v)) && !/serviceWorker\.register/.test(ctx.html)) issues.push({ severity: 'alto', key: 'pwa-sw', description: 'No se registra ningún service worker', evidence: 'No aparece navigator.serviceWorker.register', location: 'JavaScript', fix: 'Registrar un service worker para que funcione sin conexión' })
      return issues.length ? fail(`${issues.length} requisito(s) PWA sin cumplir`, issues) : pass('Manifiesto completo y service worker registrado')
    },
  },
  {
    id: 'app_codigo', label: 'Restos de depuración en el código', criterion: 'presentacion', types: ['app', 'web', 'automatizacion'],
    run: (ctx) => {
      const code = Object.entries(ctx.files).filter(([p]) => /\.(m?js|ts|jsx|tsx|py)$/i.test(p) && !/test|spec/i.test(p))
      if (!code.length) return na('No hay archivos de código')
      const hits = code.filter(([, v]) => /\bdebugger\b|console\.log\(/.test(v)).map(([p]) => p)
      return hits.length ? fail(`${hits.length} archivo(s) con console.log/debugger`, [{ severity: 'bajo', key: 'debug', description: 'Quedan console.log o debugger en el código', evidence: hits.slice(0, 5).join(', '), location: 'código', fix: 'Quitarlos o usar un registro controlado' }]) : pass(`${code.length} archivo(s) de código sin restos de depuración`)
    },
  },
  {
    id: 'app_tests_presentes', label: 'El proyecto incluye pruebas', criterion: 'funcionalidad', types: ['app'],
    run: (ctx) => {
      const files = Object.keys(ctx.files)
      if (!files.length) return unverifiable('No se han entregado archivos del proyecto')
      const tests = files.filter((p) => /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[jt]sx?$/i.test(p))
      return tests.length ? pass(`${tests.length} archivo(s) de pruebas`) : fail('El proyecto no incluye pruebas', [{ severity: 'medio', key: 'sin-archivos-test', description: 'El proyecto no incluye archivos de pruebas', evidence: `${files.length} archivo(s), ninguno de pruebas`, location: 'proyecto', fix: 'Añadir pruebas de las funciones principales' }])
    },
  },
]
