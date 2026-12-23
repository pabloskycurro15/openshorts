// PF DESIGN: definición del agente (identidad, tipos de encargo, conexiones y entregas).
import { TaskError } from './core/util.js'
import { parseCreatives, parseIdentity, parseMockup, runCreatives, runIdentity, runMockup } from './design.js'
import { SECTIONS } from './pages.js'

const BRAND_FIELDS = [
  { path: 'color', label: 'Color de marca', placeholder: '#c2410c', help: 'Si lo dejas vacío, se propone uno.' },
  { path: 'style', label: 'Estilo', type: 'select', default: 'moderna', options: [['moderna', 'Moderna'], ['cercana', 'Cercana'], ['elegante', 'Elegante']] },
  { path: 'theme', label: 'Fondo', type: 'select', default: 'claro', options: [['claro', 'Claro'], ['oscuro', 'Oscuro']] },
]
const BIZ = [{ path: 'business.name', label: 'Negocio', required: true }, { path: 'business.sector', label: 'Sector', placeholder: 'panadería' }, { path: 'business.city', label: 'Municipio' }]
const handoffs = async (integrations) => ((await integrations.req('pf-marketing', '/v1/handoffs?agent=pf-design&status=pendiente'))?.items ?? []).filter((h) => h.kind === 'creatividades')
const demoBiz = { name: 'Panadería Ficticia', sector: 'panadería', city: 'Villa Ejemplo' }

export const def = {
  id: 'pf-design', folder: 'pf-design', name: 'PF DESIGN', version: '0.1.0', port: 8802,
  tagline: 'Diseña guías de estilo, maquetas y piezas para redes con el contraste comprobado',
  role: 'Agente de Diseño de PF Digital: guía de estilo con contraste comprobado, maquetas de página y creatividades en SVG con huecos para fotos reales del negocio.',
  capabilities: ['diseno_web', 'creatividades', 'identidad_visual'],
  doesNot: ['No genera imágenes que parezcan fotos del cliente: deja un hueco marcado', 'No hace vídeos ni logotipos', 'No publica nada', 'No inventa textos del negocio: lo que falta queda como [PENDIENTE: …]'],
  notes: () => ['Diseña con reglas y cálculos, sin IA ni bancos de imágenes: no tiene coste'],
  integrations: {
    'pf-quality': { name: 'PF QUALITY', env: 'QUALITY', role: 'Revisa los diseños' },
    'pf-marketing': { name: 'PF MARKETING', env: 'MARKETING', role: 'Pide las creatividades de sus campañas y las recibe' },
    jarvis: { name: 'JARVIS', env: 'JARVIS', role: 'Coordinador (todavía sin conectar)' },
  },
  types: {
    identidad: {
      label: 'Guía de estilo', help: 'Colores, letra y botones listos para usar en la web y en las redes.', input: '{business: {name, sector?, city?}, color?, style?: moderna|cercana|elegante, theme?: claro|oscuro}',
      fields: [...BIZ, ...BRAND_FIELDS], sample: { business: demoBiz, style: 'cercana' }, parse: parseIdentity, run: runIdentity,
      quality: (input, out) => ({ workType: 'diseno', request: { text: `Guía de estilo para ${input.business.name} con colores legibles, letra y botones` }, result: out.summary, files: out.files, artifacts: { tests: out.tests } }),
    },
    maqueta: {
      label: 'Maqueta de una web', help: 'Página de muestra con los textos que indiques. Lo que falte queda marcado.', input: '{business: {name, sector?, city?, address?, phone?, email?, hours?: []}, headline?, intro?, about?, cta?, services?: [{name, description?, price?}], sections?: [portada, servicios, nosotros, fotos, horario, contacto], color?, style?, theme?}',
      fields: [...BIZ, { path: 'business.address', label: 'Dirección' }, { path: 'business.phone', label: 'Teléfono' }, { path: 'business.email', label: 'Correo' }, { path: 'headline', label: 'Titular principal', wide: true }, { path: 'intro', label: 'Frase de presentación', wide: true }, { path: 'about', label: 'Sobre el negocio', type: 'textarea' }, { path: 'services', label: 'Servicios (nombre | descripción | precio), uno por línea', type: 'rows', cols: ['name', 'description', 'price'] }, { path: 'business.hours', label: 'Horario, una línea por día o tramo', type: 'lines' }, { path: 'sections', label: 'Apartados, uno por línea', type: 'lines', help: 'portada, servicios, nosotros, fotos, horario, contacto. Vacío: los habituales.' }, ...BRAND_FIELDS],
      sample: { business: { ...demoBiz, address: 'Calle Inventada 1', hours: ['Lunes a sábado: 8:00–14:00'] }, headline: 'Pan de masa madre, hecho cada mañana', intro: 'Horneamos en el barrio desde primera hora.', services: [{ name: 'Pan del día', description: 'Barra, hogaza y pan de centeno.' }, { name: 'Bollería', description: 'Hecha en el obrador.' }, { name: 'Encargos', description: 'Tartas y pan para celebraciones.' }], style: 'cercana' },
      parse: parseMockup, run: runMockup,
      quality: (input, out) => ({ workType: 'diseno', request: { text: `Maqueta de página para ${input.business.name}, adaptable a móviles, con los apartados: ${input.sections.map((s) => SECTIONS[s].toLowerCase()).join(', ')}` }, result: out.summary, files: out.files, artifacts: { tests: out.tests } }),
    },
    creatividades: {
      label: 'Piezas para redes', help: 'Una imagen por línea: canal | formato | titular | detalle | botón.', input: '{business: {name, sector?}, items: [{channel?, format?, headline? | topic, detail?, cta?, date?}], color?, style?, theme?, handoffId?}',
      fields: [...BIZ, { path: 'items', label: 'Piezas (canal | formato | titular | detalle | botón), una por línea', type: 'rows', cols: ['channel', 'format', 'headline', 'detail', 'cta', 'topic', 'date'], help: 'Formatos: post, carrusel, historia, reel, cuadrado, horizontal, evento.' }, ...BRAND_FIELDS, { path: 'handoffId', label: 'Encargo de PF MARKETING', help: 'Se rellena solo al preparar un encargo pendiente.' }],
      sample: { business: demoBiz, style: 'cercana', items: [{ channel: 'instagram', format: 'post', headline: 'El pan de hoy ya está en el horno', detail: 'Masa madre y fermentación lenta', cta: 'Ven a por el tuyo' }, { channel: 'instagram', format: 'historia', headline: '¿Barra u hogaza?', cta: 'Vota' }, { channel: 'google_business', format: 'publicacion_google', headline: 'Encargos para celebraciones', detail: 'Pregunta en el mostrador' }] },
      parse: parseCreatives, run: runCreatives,
      quality: (input, out) => ({ workType: 'diseno', request: { text: `Piezas para redes de ${input.business.name}. No inventar datos.` }, result: { resumen: out.summary, piezas: out.data.pieces.map((p) => ({ canal: p.channel, formato: p.size ?? p.format, titular: p.headline ?? p.topic, archivo: p.file })) }, artifacts: { tests: out.tests } }),
    },
  },
  inbox: async (integrations) => {
    if (!integrations.configured('pf-marketing')) return []
    return (await handoffs(integrations)).map((h) => ({ id: h.id, from: 'pf-marketing', type: 'creatividades', title: `Creatividades para «${h.campaignTitle}»`, detail: `${h.payload?.items?.length ?? 0} pieza(s)`, example: h.example, input: { business: h.payload?.business ?? {}, items: h.payload?.items ?? [], handoffId: h.id } }))
  },
  actions: {
    'entregar-marketing': {
      label: 'Entregar a PF MARKETING', types: ['creatividades'],
      run: async ({ work, version, integrations }) => {
        const id = version.input.handoffId
        if (!id) throw new TaskError(409, 'Este trabajo no viene de un encargo de PF MARKETING (handoffId)')
        const h = (await handoffs(integrations)).find((x) => x.id === id)
        if (!h) throw new TaskError(409, 'Ese encargo ya no está pendiente en PF MARKETING')
        if (Boolean(h.example) !== work.example) throw new TaskError(409, 'No se mezclan datos ficticios con una campaña real (ni al revés)')
        await integrations.req('pf-marketing', `/v1/handoffs/${encodeURIComponent(id)}/complete`, { method: 'POST', body: { result: { agent: 'pf-design', workId: work.id, version: work.version, approved: work.approvedVersion === work.version, zip: `GET /v1/works/${work.id}/export.zip`, pieces: version.output.data.pieces, warnings: version.output.warnings } } })
        return `Entregado a PF MARKETING: ${version.output.files ? Object.keys(version.output.files).length : 0} pieza(s)`
      },
    },
  },
}
