// PF DEV: definición del agente (identidad, tipos de encargo, conexiones).
import { parseReviewForm, parseWeb, runReview, runWeb } from './dev.js'

export const def = {
  id: 'programming-agent', folder: 'pf-dev', name: 'PF DEV', version: '0.1.0', port: 8803,
  tagline: 'Construye webs estáticas y comprueba que no tengan fallos',
  role: 'Agente de Desarrollo web de PF Digital: construye webs estáticas completas (páginas, textos legales de base, sitemap, modo sin conexión) con el diseño de PF DESIGN, las comprueba y revisa los archivos de webs ya hechas.',
  capabilities: ['desarrollo_web', 'pruebas', 'correcciones'],
  doesNot: ['No publica ni contrata alojamiento: entrega un ZIP que sube una persona', 'No hace aplicaciones con servidor, base de datos, pagos ni inicio de sesión', 'No inventa datos del negocio: lo que falta bloquea la aprobación', 'No ejecuta el código que recibe: solo lo analiza'],
  notes: () => ['Construye con plantillas y reglas, sin IA: no tiene coste', 'Alcance: webs estáticas y PWA sencillas'],
  integrations: {
    'pf-design': { name: 'PF DESIGN', env: 'DESIGN', role: 'Colores, letra y textos de la maqueta' },
    'pf-quality': { name: 'PF QUALITY', env: 'QUALITY', role: 'Revisa las webs' },
    jarvis: { name: 'JARVIS', env: 'JARVIS', role: 'Coordinador (todavía sin conectar)' },
  },
  types: {
    web: {
      label: 'Construir una web', help: 'Rellena lo que sepas: lo que falte queda marcado y no se podrá aprobar hasta completarlo.',
      input: '{business: {name, sector?, city?, address?, phone?, email?, hours?: [], mapUrl?}, designWorkId?, color?, pages?: [inicio, servicios, nosotros, contacto], headline?, intro?, about?, cta?, services?: [{name, description?, price?}], whatsapp?, pwa?, domain?, legal?: {holder, nif, address, email, registry?}}',
      fields: [
        { path: 'business.name', label: 'Negocio', required: true }, { path: 'business.city', label: 'Municipio' }, { path: 'business.address', label: 'Dirección' }, { path: 'business.phone', label: 'Teléfono' }, { path: 'business.email', label: 'Correo' },
        { path: 'designWorkId', label: 'Diseño de PF DESIGN', placeholder: 'work_…', help: 'Identificador del trabajo. Aporta colores, letra y textos.' }, { path: 'color', label: 'O un color de marca', placeholder: '#c2410c' }, { path: 'domain', label: 'Dominio', placeholder: 'www.ejemplo.es' },
        { path: 'headline', label: 'Titular principal', wide: true }, { path: 'intro', label: 'Frase de presentación', wide: true }, { path: 'cta', label: 'Texto del botón' }, { path: 'services', label: 'Servicios (nombre | descripción | precio), uno por línea', type: 'rows', cols: ['name', 'description', 'price'] }, { path: 'about', label: 'Sobre el negocio', type: 'textarea' }, { path: 'business.hours', label: 'Horario, una línea por día o tramo', type: 'lines' },
        { path: 'legal.holder', label: 'Titular legal' }, { path: 'legal.nif', label: 'NIF' }, { path: 'legal.address', label: 'Domicilio legal' }, { path: 'legal.email', label: 'Correo legal' },
        { path: 'whatsapp', label: 'El teléfono atiende WhatsApp', type: 'check' }, { path: 'pwa', label: 'Que se pueda instalar y abrir sin conexión', type: 'check' },
      ],
      sample: { business: { name: 'Panadería Ficticia', sector: 'panadería', city: 'Villa Ejemplo', address: 'Calle Inventada 1', email: 'hola@panaderia.example', hours: ['Lunes a sábado: 8:00–14:00', 'Domingo: cerrado'] }, color: '#b45309', headline: 'Pan de masa madre, hecho cada mañana', intro: 'Horneamos en el barrio desde primera hora.', about: 'Somos una panadería inventada para enseñar cómo queda la web.', services: [{ name: 'Pan del día', description: 'Barra, hogaza y pan de centeno.' }, { name: 'Bollería', description: 'Hecha en el obrador.' }, { name: 'Encargos', description: 'Tartas y pan para celebraciones.' }], pwa: true, domain: 'panaderia.example', legal: { holder: 'Panadería Ficticia (ejemplo)' } },
      parse: parseWeb, run: runWeb,
      quality: (input, out) => ({ workType: 'web', request: { text: `Web para ${input.business.name}, adaptable a móviles, con las páginas: ${out.data.pages.join(', ')}${input.pwa ? '. PWA instalable' : ''}` }, result: out.summary, files: out.files, artifacts: { tests: out.tests } }),
    },
    revision: {
      label: 'Revisar una web hecha', help: 'Pega el HTML de una página. Por la API se pueden enviar todos los archivos.', input: '{title?, files: {"index.html": "…", "styles.css": "…"}}',
      fields: [{ path: 'title', label: 'Nombre de la web' }, { path: 'html', label: 'HTML de la página', type: 'textarea', required: true }],
      parse: parseReviewForm, run: runReview,
      quality: (input, out) => ({ workType: 'documento', request: { text: `Revisión técnica de «${input.title}»` }, result: out.markdown }),
    },
  },
}
