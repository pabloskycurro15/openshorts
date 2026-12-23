// Comprobaciones estáticas de una web entregada (HTML, CSS, JavaScript y JSON). Se ejecutan de verdad sobre los archivos.
// No sustituyen a probarla en un navegador: eso se dice en el resultado.
import vm from 'node:vm'
import { contrast, normHex } from './core/color.js'
import { cut, dropComments } from './core/html.js'

const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]{0,4000}>`, 'gi'))].map((m) => m[0])
const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? m[1] ?? m[2] ?? m[3] : null
}
const clean = (p) => p.replace(/^\.?\//, '')
const resolve = (from, ref) => {
  try {
    return decodeURIComponent(new URL(ref, `http://x/${from}`).pathname.slice(1))
  } catch {
    return null
  }
}

// Los archivos llegan como texto, así que una imagen o un PDF que falte no se puede dar por roto: se apunta en «unseen».
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|pdf|mp4|webm|mp3|woff2?|ttf|otf|zip)$/i

export function checkSite(rawFiles, unseen = null) {
  const files = Object.fromEntries(Object.entries(rawFiles).map(([k, v]) => [clean(k), v]))
  const has = (p) => Object.hasOwn(files, p) || Object.hasOwn(files, `${p.replace(/\/$/, '')}${p.replace(/\/$/, '') ? '/' : ''}index.html`)
  const results = []
  const test = (file, name, message) => results.push({ name: `${file}: ${name}`, file, ok: !message, message: message || null })
  const pages = Object.keys(files).filter((f) => /\.html?$/i.test(f))
  test('web', 'tiene página principal', has('index.html') || pages.length === 1 ? null : 'falta index.html')
  const titles = new Map()
  for (const p of pages) {
    const raw = files[p]
    const scripts = []
    const all = dropComments(raw)
    // El contenido de scripts y estilos no cuenta como etiquetas de la página.
    const h = cut(all, 'script|style', (tag, content) => scripts.push([tag, content]))
    const ids = [...h.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1])
    const title = /<title[^<>]*>([^<]*)<\/title>/i.exec(h)?.[1].trim()
    test(p, 'doctype, idioma y codificación', [!/^\s*<!doctype html>/i.test(h) && 'falta <!doctype html>', !/<html[^>]{1,500}lang=/i.test(h) && 'falta el idioma', !/<meta[^>]{1,500}charset/i.test(h) && 'falta la codificación'].filter(Boolean).join(', '))
    test(p, 'adaptada a móviles', /<meta[^>]{1,500}name=["']viewport["'][^>]{0,500}width=device-width/i.test(h) ? null : 'falta la etiqueta viewport')
    test(p, 'título y descripción', [!title && 'falta el título', !/<meta[^>]{1,500}name=["']description["'][^>]{0,500}content=["'][^"']{10,}/i.test(h) && 'falta la descripción'].filter(Boolean).join(', '))
    if (title) {
      test(p, 'título distinto de las demás páginas', titles.has(title) ? `igual que ${titles.get(title)}` : null)
      titles.set(title, titles.get(title) ?? p)
    }
    const h1 = tags(h, 'h1').length
    test(p, 'un solo título principal', h1 === 1 ? null : `${h1} <h1>`)
    const dup = ids.filter((x, i) => ids.indexOf(x) !== i)
    test(p, 'identificadores sin repetir', dup.length ? [...new Set(dup)].join(', ') : null)
    const broken = []
    const empty = []
    const insecure = []
    for (const [tag, a] of [['a', 'href'], ['link', 'href'], ['script', 'src'], ['img', 'src'], ['source', 'src'], ['iframe', 'src']]) {
      for (const t of tag === 'script' ? scripts.map(([x]) => x).filter((x) => /^<script/i.test(x)) : tags(h, tag)) {
        const v = attr(t, a)
        if (v === null) {
          if (tag === 'a' && !attr(t, 'id') && !attr(t, 'name')) empty.push(t.slice(0, 60))
          continue
        }
        if (v === '' || v === '#' || /^javascript:/i.test(v)) empty.push(t.slice(0, 60))
        else if (/^http:\/\//i.test(v)) insecure.push(v)
        else if (/^(https:|mailto:|tel:|data:|\/\/)/i.test(v)) continue
        else {
          const [path, hash] = v.split('#')
          const target = path ? resolve(p, path) : p
          if (target !== null && unseen && BINARY.test(target) && !has(target)) unseen.add(target)
          else if (target === null || !has(target)) broken.push(v)
          else if (hash && /\.html?$/.test(target) && files[target] && !new RegExp(`\\sid\\s*=\\s*["']${hash.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(files[target])) broken.push(v)
        }
      }
    }
    test(p, 'enlaces y archivos que existen', broken.length ? [...new Set(broken)].slice(0, 6).join(', ') : null)
    test(p, 'enlaces con destino', empty.length ? `${empty.length} sin destino` : null)
    test(p, 'todo por https', insecure.length ? [...new Set(insecure)].slice(0, 3).join(', ') : null)
    const noAlt = tags(h, 'img').filter((t) => attr(t, 'alt') === null)
    test(p, 'imágenes con texto alternativo', noAlt.length ? `${noAlt.length} sin alt` : null)
    const labels = new Set([...h.matchAll(/<label[^>]{1,500}for=["']([^"']+)["']/gi)].map((m) => m[1]))
    const fields = [...tags(h, 'input').filter((t) => !/type=["']?(hidden|submit|button|reset)/i.test(t)), ...tags(h, 'textarea'), ...tags(h, 'select')].filter((t) => !attr(t, 'aria-label') && !attr(t, 'aria-labelledby') && !labels.has(attr(t, 'id')))
    test(p, 'campos con etiqueta', fields.length ? `${fields.length} sin etiqueta (o dentro de un <label> sin «for»)` : null)
    for (const m of scripts) {
      if (!/^<script/i.test(m[0]) || /\ssrc=/.test(m[0]) || !m[1].trim()) continue
      const type = (attr(m[0], 'type') ?? '').trim().toLowerCase()
      if (/json|importmap|speculationrules/.test(type)) test(p, 'datos estructurados válidos', jsonError(m[1]))
      else if (!type || type === 'module' || /(java|ecma)script/.test(type)) test(p, 'script incrustado sin errores de sintaxis', jsError(m[1], type === 'module'))
    }
  }
  for (const [f, v] of Object.entries(files)) {
    if (/\.css$/i.test(f)) {
      const css = v.split('/*').map((x, i) => (i ? x.slice(x.indexOf('*/') < 0 ? x.length : x.indexOf('*/') + 2) : x)).join('')
      const o = (css.match(/\{/g) ?? []).length
      const c = (css.match(/\}/g) ?? []).length
      test(f, 'llaves cerradas', o === c ? null : `${o} abiertas y ${c} cerradas`)
      const vars = Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]))
      const value = (x) => normHex((/^var\((--[\w-]+)\)$/.exec(x?.trim() ?? '') ? vars[/^var\((--[\w-]+)\)$/.exec(x.trim())[1]] : x) ?? '')
      const missing = [...new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]).filter((n) => !Object.hasOwn(vars, n)))]
      test(f, 'variables definidas', missing.length ? missing.slice(0, 5).join(', ') : null)
      const low = []
      for (const m of css.matchAll(/([^{}]{1,2000})\{([^{}]{0,5000})\}/g)) {
        const fg = value(/(?:^|;|\s)color\s*:\s*([^;]+)/i.exec(m[2])?.[1])
        const bg = value(/background(?:-color)?\s*:\s*([^;]+)/i.exec(m[2])?.[1])
        if (fg && bg && contrast(fg, bg) < 4.5) low.push(`${m[1].trim().slice(0, 40)} (${contrast(fg, bg).toFixed(1)}:1)`)
      }
      test(f, 'contraste de texto y fondo', low.length ? low.slice(0, 3).join(', ') : null)
    } else if (/\.m?js$/i.test(f)) test(f, 'sin errores de sintaxis', jsError(v, /\.mjs$/.test(f) || /^\s*(import|export)\s/m.test(v)))
    else if (/\.(json|webmanifest)$/i.test(f)) {
      const e = jsonError(v)
      test(f, 'JSON válido', e)
      if (!e && /manifest/i.test(f)) {
        const m = JSON.parse(v)
        const lack = ['name', 'icons', 'start_url', 'display'].filter((k) => !m?.[k])
        test(f, 'manifiesto completo', lack.length ? `falta ${lack.join(', ')}` : null)
        const icons = (Array.isArray(m?.icons) ? m.icons : []).map((i) => i?.src).filter((s) => typeof s === 'string' && !/^https?:/.test(s) && !has(clean(s)))
        test(f, 'iconos que existen', icons.length ? icons.join(', ') : null)
      }
    }
  }
  const secrets = Object.entries(files).filter(([, v]) => /\b(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ghp_[A-Za-z0-9]{36})\b/.test(v)).map(([f]) => f)
  test('web', 'sin claves escritas', secrets.length ? secrets.join(', ') : null)
  return results
}
function jsonError(v) {
  try {
    JSON.parse(v)
    return null
  } catch {
    return 'no es JSON válido'
  }
}
// Quita lo que solo vale en un módulo (import, export) para poder compilar el resto.
const moduleBody = (v) => v
  .replace(/^\s*import\s*(?:[\w$*{][^'"();]*?from\s*)?(['"])[^'"\n]+\1[^\S\n]*;?/gm, '')
  .replace(/^\s*export\s*(?:\{[^{}]*\}|\*(?:\s+as\s+[\w$]+)?)(?:\s*from\s*(['"])[^'"\n]+\1)?[^\S\n]*;?/gm, '')
  .replace(/^\s*export\s+default\s+/gm, 'void ').replace(/^\s*export\s+/gm, '').replace(/\bimport\.meta\b/g, '({})')
// Solo se compila; nunca se ejecuta el código recibido.
function jsError(v, module) {
  try {
    new vm.Script(module ? `async () => {${moduleBody(v)}\n}` : v)
    return null
  } catch (e) {
    return e.message.slice(0, 120)
  }
}
export const toTests = (results) => ({ command: 'comprobaciones estáticas de los archivos', passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, failures: results.filter((r) => !r.ok).map((r) => ({ name: r.name, message: r.message })) })
