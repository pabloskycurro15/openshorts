// Guía de estilo y maqueta de página en HTML/CSS, a partir de los mismos valores que usará el desarrollo.
import { esc } from './core/util.js'
import { pending } from './core/business.js'
import { COLOR_USE } from './brand.js'

const BASE = `* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-body); font-size: var(--size-body); line-height: 1.6; }
h1, h2, h3 { font-family: var(--font-heading); line-height: 1.15; margin: 0 0 var(--space-s); text-wrap: balance; }
h1 { font-size: var(--size-h1); } h2 { font-size: var(--size-h2); } h3 { font-size: var(--size-h3); }
p { margin: 0 0 var(--space-s); max-width: 65ch; }
.wrap { width: min(1100px, 100% - 2.5rem); margin-inline: auto; }
.btn { display: inline-block; background: var(--primary); color: var(--on-primary); padding: 0.8rem 1.4rem; border-radius: var(--radius); text-decoration: none; font-weight: 600; }
.muted { color: var(--muted); }
`
const head = (title, description, extra = '') => `<!doctype html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<meta name="description" content="${esc(description)}">\n<link rel="stylesheet" href="tokens.css">\n<style>\n${BASE}${extra}</style>\n</head>\n<body>\n`

export function styleGuide({ business, tokens, contrast }) {
  const css = `.sw { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 1rem; margin-bottom: var(--space-l); }
.sw div { border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.sw i { display: block; height: 84px; }
.sw span { display: block; padding: 0.6rem 0.8rem; font-size: var(--size-small); }
section { padding: var(--space-m) 0; }
table { border-collapse: collapse; width: 100%; } td, th { text-align: left; padding: 0.5rem; border-bottom: 1px solid var(--border); }
.scroll { overflow-x: auto; }
@media (min-width: 700px) { section { padding: var(--space-l) 0; } }
`
  return `${head(`Guía de estilo · ${business.name}`, `Colores, letra y botones propuestos para ${business.name}`, css)}<main class="wrap">
<section><h1>Guía de estilo de ${esc(business.name)}</h1><p class="muted">Propuesta de diseño. Los colores ya tienen comprobado que el texto se lee bien.</p></section>
<section><h2>Colores</h2><div class="sw">${Object.entries(tokens.colors).map(([k, v]) => `<div><i style="background:${v}"></i><span>${esc(COLOR_USE[k])}<br>${v}</span></div>`).join('')}</div></section>
<section><h2>Letra</h2><h3>Así se ven los títulos</h3><p>Así se ve el texto normal, pensado para leerse con comodidad en un móvil y en un ordenador.</p><p class="muted">Así se ve el texto secundario.</p><p><a class="btn" href="#contraste">Así se ve un botón</a></p></section>
<section id="contraste"><h2>Contraste comprobado</h2><div class="scroll"><table><thead><tr><th>Texto</th><th>Fondo</th><th>Contraste</th><th>Mínimo</th></tr></thead><tbody>${contrast.map((c) => `<tr><td>${esc(COLOR_USE[c.fg])}</td><td>${esc(COLOR_USE[c.bg])}</td><td>${String(c.ratio).replace('.', ',')}:1</td><td>${String(c.min).replace('.', ',')}:1</td></tr>`).join('')}</tbody></table></div></section>
</main>\n</body>\n</html>\n`
}

export const SECTIONS = { portada: 'Portada', servicios: 'Servicios', nosotros: 'Quiénes somos', fotos: 'Fotos', horario: 'Horario y dirección', contacto: 'Contacto' }
export function mockup({ business: b, tokens, headline, intro, about, services, sections, cta }) {
  const css = `header.top { padding: var(--space-s) 0; border-bottom: 1px solid var(--border); }
header.top .wrap { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; align-items: center; }
header.top strong { font-family: var(--font-heading); font-size: 1.2rem; margin-right: auto; }
header.top a { color: var(--text); text-decoration: none; }
section { padding: var(--space-l) 0; }
section:nth-of-type(even) { background: var(--surface); }
.hero { display: grid; gap: var(--space-m); align-items: center; }
.photo { background: var(--dark); color: var(--on-dark); min-height: 260px; border-radius: var(--radius); display: grid; place-items: center; text-align: center; padding: 1rem; outline: 2px dashed currentColor; outline-offset: -14px; }
.list { display: grid; gap: var(--space-m); grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); padding: 0; list-style: none; margin: 0; }
.list li { border-top: 3px solid var(--primary); padding-top: var(--space-s); }
footer { background: var(--dark); color: var(--on-dark); padding: var(--space-m) 0; }
footer p { margin: 0; }
@media (min-width: 800px) { .hero { grid-template-columns: 1.1fr 1fr; } .photo { min-height: 380px; } section { padding: var(--space-xl) 0; } }
`
  const photo = (t) => `<div class="photo" role="img" aria-label="Hueco para una foto real: ${esc(t)}">Foto real del negocio:<br>${esc(t)}</div>`
  const S = {
    portada: () => `<section id="portada"><div class="wrap hero"><div><h1>${esc(headline ?? pending('titular principal'))}</h1><p>${esc(intro ?? pending('frase de presentación'))}</p><a class="btn" href="#${sections.includes('contacto') ? 'contacto' : sections.at(-1)}">${esc(cta)}</a></div>${photo('fachada o interior')}</div></section>`,
    servicios: () => `<section id="servicios"><div class="wrap"><h2>Servicios</h2><ul class="list">${(services.length ? services : [{ name: pending('servicios'), description: null, price: null }]).map((s) => `<li><h3>${esc(s.name)}</h3>${s.description ? `<p>${esc(s.description)}</p>` : ''}${s.price ? `<p><strong>${esc(s.price)}</strong></p>` : ''}</li>`).join('')}</ul></div></section>`,
    nosotros: () => `<section id="nosotros"><div class="wrap"><h2>Quiénes somos</h2><p>${esc(about ?? pending('texto sobre el negocio'))}</p></div></section>`,
    fotos: () => `<section id="fotos"><div class="wrap"><h2>Fotos</h2><div class="list">${['producto o servicio', 'equipo', 'local'].map(photo).join('')}</div></div></section>`,
    horario: () => `<section id="horario"><div class="wrap"><h2>Horario y dirección</h2><p>${b.hours.length ? b.hours.map(esc).join('<br>') : esc(pending('horario'))}</p><p>${esc([b.address, b.city].filter(Boolean).join(', ') || pending('dirección'))}</p></div></section>`,
    contacto: () => `<section id="contacto"><div class="wrap"><h2>Contacto</h2><p>${b.phone ? `Teléfono: ${esc(b.phone)}` : esc(pending('teléfono'))}</p><p>${b.email ? `Correo: ${esc(b.email)}` : esc(pending('correo'))}</p></div></section>`,
  }
  return `${head(`${b.name}${b.city ? ` · ${b.city}` : ''}`, intro ?? `Maqueta de la web de ${b.name}`, css)}<header class="top"><div class="wrap"><strong>${esc(b.name)}</strong>${sections.filter((s) => s !== 'portada').map((s) => `<a href="#${s}">${SECTIONS[s]}</a>`).join('')}</div></header>\n<main>\n${sections.map((s) => S[s]()).join('\n')}\n</main>\n<footer><div class="wrap"><p>${esc(b.name)}</p></div></footer>\n</body>\n</html>\n`
}
