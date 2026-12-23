// Genera una web estática completa (sin dependencias, sin cookies y sin rastreadores) a partir del encargo.
import { pending } from './core/business.js'
import { esc } from './core/util.js'

const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
export const PAGES = { inicio: ['index.html', 'Inicio'], servicios: ['servicios.html', 'Servicios'], nosotros: ['nosotros.html', 'Quiénes somos'], contacto: ['contacto.html', 'Contacto'] }
const LEGAL = [['aviso-legal.html', 'Aviso legal'], ['privacidad.html', 'Política de privacidad'], ['cookies.html', 'Política de cookies']]
const tel = (p) => `tel:${p.replace(/[^\d+]/g, '')}`

const css = (t) => `:root {
${Object.entries(t.colors).map(([k, v]) => `  --${kebab(k)}: ${v};`).join('\n')}
  --font-heading: ${t.fonts.heading};
  --font-body: ${t.fonts.body};
  --radius: ${t.radius};
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-body); font-size: 1.0625rem; line-height: 1.6; min-height: 100vh; display: flex; flex-direction: column; }
main { flex: 1; }
h1, h2, h3 { font-family: var(--font-heading); line-height: 1.15; margin: 0 0 1rem; text-wrap: balance; }
h1 { font-size: clamp(2rem, 6vw, 3.4rem); }
h2 { font-size: clamp(1.4rem, 3vw, 2rem); }
h3 { font-size: 1.2rem; margin-bottom: 0.4rem; }
p { margin: 0 0 1rem; max-width: 65ch; }
a { color: var(--primary); text-underline-offset: 0.2em; }
:focus-visible { outline: 3px solid var(--primary); outline-offset: 3px; }
.wrap { width: min(1080px, 100% - 2.5rem); margin-inline: auto; }
.skip { position: absolute; left: -999px; }
.skip:focus { left: 1rem; top: 1rem; background: var(--bg); padding: 0.5rem 1rem; }
.top { border-bottom: 1px solid var(--border); }
.top .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 1.25rem; padding-block: 0.9rem; }
.brand { font-family: var(--font-heading); font-weight: 700; font-size: 1.25rem; margin-right: auto; color: var(--text); text-decoration: none; }
.top nav { display: flex; flex-wrap: wrap; gap: 0 1.25rem; }
.top nav a { color: var(--text); text-decoration: none; padding: 0.55rem 0; border-bottom: 2px solid transparent; }
.top nav a:hover, .top nav a[aria-current] { border-bottom-color: var(--primary); }
.hero { padding: clamp(3rem, 10vw, 7rem) 0; background: var(--surface); }
.hero p { font-size: 1.2rem; }
.block { padding: clamp(2.5rem, 7vw, 5rem) 0; }
.btn { display: inline-block; background: var(--primary); color: var(--on-primary); padding: 0.85rem 1.5rem; border-radius: var(--radius); text-decoration: none; font-weight: 600; margin: 0 0.6rem 0.6rem 0; }
.list { list-style: none; padding: 0; margin: 0 0 2rem; display: grid; gap: 2rem; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.list li { border-top: 3px solid var(--primary); padding-top: 1rem; }
.price { font-weight: 700; }
.cols { display: grid; gap: 2rem; }
.muted { color: var(--muted); }
.bottom { background: var(--dark); color: var(--on-dark); padding: 2rem 0; }
.bottom .wrap { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; }
.bottom p { margin: 0 auto 0 0; }
.bottom a { color: var(--on-dark); }
@media (min-width: 760px) { .cols { grid-template-columns: 1fr 1fr; } }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
`

export function buildSite(s) {
  const { business: b, tokens, pages, services, legal, domain } = s
  const place = [b.address, b.city].filter(Boolean).join(', ')
  const nav = pages.map((p) => PAGES[p])
  const page = (file, title, description, body, extra = '') => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description.slice(0, 160))}">
<meta name="theme-color" content="${tokens.colors.primary}">
${domain && file !== '404.html' ? `<link rel="canonical" href="${esc(`${domain}/${file === 'index.html' ? '' : file}`)}">\n` : ''}<link rel="icon" href="icon.svg" type="image/svg+xml">
${s.pwa ? '<link rel="manifest" href="manifest.webmanifest">\n' : ''}<link rel="stylesheet" href="styles.css">
${extra}</head>
<body>
<a class="skip" href="#contenido">Saltar al contenido</a>
<header class="top"><div class="wrap"><a class="brand" href="index.html">${esc(b.name)}</a><nav aria-label="Principal">${nav.map(([f, l]) => `<a href="${f}"${f === file ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav></div></header>
<main id="contenido">
${body}
</main>
<footer class="bottom"><div class="wrap"><p>${esc(b.name)}${b.city ? ` · ${esc(b.city)}` : ''}</p>${LEGAL.map(([f, l]) => `<a href="${f}">${l}</a>`).join('')}</div></footer>
${s.pwa ? '<script src="app.js" defer></script>\n' : ''}</body>
</html>
`
  const block = (inner) => `<section class="block"><div class="wrap">${inner}</div></section>`
  const list = (items) => `<ul class="list">${items.map((x) => `<li><h3>${esc(x.name)}</h3>${x.description ? `<p>${esc(x.description)}</p>` : ''}${x.price ? `<p class="price">${esc(x.price)}</p>` : ''}</li>`).join('')}</ul>`
  const offer = services.length ? services : [{ name: pending('servicios') }]
  const contactLinks = [b.phone && `<a class="btn" href="${esc(tel(b.phone))}">Llamar al ${esc(b.phone)}</a>`, b.phone && s.whatsapp && `<a class="btn" href="https://wa.me/${b.phone.replace(/\D/g, '').replace(/^00/, '').replace(/^(?=[67]\d{8}$)/, '34')}">Escribir por WhatsApp</a>`, b.email && `<a class="btn" href="mailto:${esc(b.email)}">Escribir un correo</a>`].filter(Boolean)
  const contact = contactLinks.length ? `<p>${contactLinks.join('')}</p>` : `<p>${esc(pending('teléfono o correo de contacto'))}</p>`
  const hours = b.hours.length ? `<p>${b.hours.map(esc).join('<br>')}</p>` : null
  const heroHref = pages.includes('contacto') ? 'contacto.html' : b.phone ? esc(tel(b.phone)) : b.email ? `mailto:${esc(b.email)}` : '#contenido'
  const intro = s.intro ?? pending('frase de presentación')
  const ld = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name: b.name, ...(b.phone ? { telephone: b.phone } : {}), ...(b.email ? { email: b.email } : {}), ...(domain ? { url: domain } : {}), ...(place ? { address: { '@type': 'PostalAddress', ...(b.address ? { streetAddress: b.address } : {}), ...(b.city ? { addressLocality: b.city } : {}), addressCountry: 'ES' } } : {}) }
  const files = { 'styles.css': css(tokens) }
  const title = (t) => `${t} · ${b.name}`
  files['index.html'] = page('index.html', b.city ? `${b.name} · ${b.city}` : b.name, intro, `<section class="hero"><div class="wrap"><h1>${esc(s.headline ?? pending('titular principal'))}</h1><p>${esc(intro)}</p><p><a class="btn" href="${heroHref}">${esc(s.cta)}</a></p></div></section>
${block(`<h2>Servicios</h2>${list(offer.slice(0, 6).map((x) => (pages.includes('servicios') ? { name: x.name, description: x.description } : x)))}${pages.includes('servicios') ? '<p><a href="servicios.html">Ver todos los servicios</a></p>' : ''}`)}${pages.includes('contacto') ? '' : `\n${block(`<h2>Contacto</h2>${contact}${hours ?? ''}${place ? `<p>${esc(place)}</p>` : ''}`)}`}`, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n`)
  if (pages.includes('servicios')) files['servicios.html'] = page('servicios.html', title('Servicios'), `Servicios de ${b.name}${b.city ? ` en ${b.city}` : ''}: ${offer.map((x) => x.name).join(', ')}`, block(`<h1>Servicios</h1>${list(offer)}${contact}`))
  if (pages.includes('nosotros')) files['nosotros.html'] = page('nosotros.html', title('Quiénes somos'), `Conoce ${b.name}${b.city ? `, en ${b.city}` : ''}`, block(`<h1>Quiénes somos</h1>${(s.about ?? pending('texto sobre el negocio')).split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}`))
  if (pages.includes('contacto')) files['contacto.html'] = page('contacto.html', title('Contacto'), `Cómo contactar con ${b.name}${place ? `: ${place}` : ''}`, block(`<h1>Contacto</h1>${contact}<div class="cols"><div><h2>Dirección</h2><p>${esc(place || pending('dirección'))}</p>${b.mapUrl ? `<p><a href="${esc(b.mapUrl)}" rel="noopener">Cómo llegar</a></p>` : ''}</div><div><h2>Horario</h2>${hours ?? `<p>${esc(pending('horario'))}</p>`}</div></div>`))

  const holder = legal.holder ?? pending('titular de la web (nombre o razón social)')
  const nif = legal.nif ?? pending('NIF')
  const addr = legal.address ?? (place || pending('domicilio del titular'))
  const mail = legal.email ?? b.email ?? pending('correo del titular')
  const who = `<p>Titular: ${esc(holder)}<br>NIF: ${esc(nif)}<br>Domicilio: ${esc(addr)}<br>Correo: ${esc(mail)}${b.phone ? `<br>Teléfono: ${esc(b.phone)}` : ''}${legal.registry ? `<br>Datos registrales: ${esc(legal.registry)}` : ''}</p>`
  files['aviso-legal.html'] = page('aviso-legal.html', title('Aviso legal'), `Datos del titular y condiciones de uso de la web de ${b.name}`, block(`<h1>Aviso legal</h1><h2>Titular de la web</h2>${who}<h2>Uso de la web</h2><p>Esta web informa sobre los servicios de ${esc(b.name)}. La información puede cambiar sin aviso previo.</p><h2>Contenidos</h2><p>Los textos y el diseño pertenecen a su titular o se usan con permiso. No se pueden copiar con fines comerciales sin autorización.</p><h2>Enlaces</h2><p>El titular no controla el contenido de las webs de terceros a las que se enlace.</p>`))
  files['privacidad.html'] = page('privacidad.html', title('Política de privacidad'), `Cómo trata ${b.name} los datos personales de quien contacta`, block(`<h1>Política de privacidad</h1><h2>Responsable</h2>${who}<h2>Qué datos se tratan</h2><p>Esta web no tiene formularios ni cuentas de usuario. Solo se tratan los datos que nos des al llamar o escribir, para atender tu consulta o prestarte el servicio.</p><h2>Base legal</h2><p>Tu consentimiento al contactar y, si contratas, la ejecución del contrato.</p><h2>Cuánto se guardan</h2><p>El tiempo necesario para atenderte y los plazos que exija la ley.</p><h2>A quién se ceden</h2><p>A nadie, salvo obligación legal o proveedores necesarios para prestar el servicio.</p><h2>Tus derechos</h2><p>Puedes pedir el acceso, la rectificación, la supresión, la limitación, la portabilidad o la oposición escribiendo a ${esc(mail)}. También puedes reclamar ante la <a href="https://www.aepd.es/">Agencia Española de Protección de Datos</a>.</p>`))
  files['cookies.html'] = page('cookies.html', title('Política de cookies'), `Uso de cookies en la web de ${b.name}`, block(`<h1>Política de cookies</h1><p>Esta web no usa cookies propias ni de terceros, ni herramientas de medición.</p>${s.pwa ? '<p>Para poder abrirse sin conexión, guarda en tu dispositivo una copia de sus páginas. No contiene datos personales y puedes borrarla desde el navegador.</p>' : ''}<p>Si en el futuro se añadieran, se pedirá antes tu consentimiento y se actualizará esta página.</p>`))
  files['404.html'] = page('404.html', title('Página no encontrada'), `La página que buscas no existe en la web de ${b.name}`, block('<h1>Esta página no existe</h1><p>Puede que la dirección haya cambiado.</p><p><a class="btn" href="index.html">Ir al inicio</a></p>'))

  const initial = [...b.name].find((c) => /[\p{L}\p{N}]/u.test(c))?.toUpperCase() ?? 'W'
  files['icon.svg'] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="${tokens.colors.primary}"/><text x="256" y="350" text-anchor="middle" font-family="system-ui, sans-serif" font-size="270" font-weight="700" fill="${tokens.colors.onPrimary}">${esc(initial)}</text></svg>\n`
  const htmls = Object.keys(files).filter((f) => f.endsWith('.html') && f !== '404.html')
  files['robots.txt'] = `User-agent: *\nAllow: /\n${domain ? `\nSitemap: ${domain}/sitemap.xml\n` : ''}`
  if (domain) files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${htmls.map((f) => `  <url><loc>${esc(`${domain}/${f === 'index.html' ? '' : f}`)}</loc></url>`).join('\n')}\n</urlset>\n`
  if (s.pwa) {
    files['manifest.webmanifest'] = `${JSON.stringify({ name: b.name, short_name: b.name.slice(0, 12).trim(), lang: 'es', start_url: 'index.html', display: 'standalone', background_color: tokens.colors.bg, theme_color: tokens.colors.primary, icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] }, null, 2)}\n`
    files['app.js'] = "if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {})\n"
    files['sw.js'] = `// Primero la red (contenido al día); sin conexión, la copia guardada.
const CACHE = 'web-v1'
const FILES = ${JSON.stringify([...htmls, 'styles.css', 'icon.svg'])}
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) {
      const copy = r.clone()
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)))
    }
    return r
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
})
`
  }
  return files
}
