// Utilidades de prueba: agente en memoria, agencia de prueba y modelo falso (solo en pruebas).
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { validateAgency } from '../src/agency.js'
import { parseBusinesses } from '../src/business.js'
import { exampleFichas } from '../src/importers.js'
import { createAgent } from '../src/server.js'

// Agencia completa de prueba (inventada) para negocios «reales» de las pruebas.
export const TEST_AGENCY = {
  name: 'Agencia de Pruebas',
  senderName: 'Pat Prueba',
  email: 'hola@agencia-pruebas.test',
  website: 'https://agencia-pruebas.test',
  services: [
    { id: 'web', name: { es: 'Página web', en: 'Website' }, description: { es: 'Hacemos páginas web para negocios locales.', en: 'We build websites for local businesses.' }, price: null },
    { id: 'seo', name: { es: 'Posicionamiento local', en: 'Local SEO' }, description: { es: 'Mejoramos la ficha del negocio en buscadores.', en: 'We improve the business listing.' }, price: '300 € al mes' },
  ],
}

export function makeAgent({ agency = TEST_AGENCY, env = {}, db, fetchImpl, now } = {}) {
  const config = { ...loadConfig({ ...env }), dataDir: ':memory:', concurrency: 2 }
  const agencyFn = typeof agency === 'function' ? agency : () => (agency ? { agency: validateAgency(agency, 'prueba'), error: null } : { agency: null, error: 'No existe agencia.json.' })
  const agent = createAgent({ config, db: db ?? openDb(':memory:'), agency: agencyFn, fetchImpl, now })
  return { agent, config }
}

export function loadExamples(agent) {
  return agent.importBusinesses(parseBusinesses(exampleFichas()).ok)
}

export const realBusiness = (over = {}) => ({ id: 'est:real-1', name: 'Taller Real', city: 'Nerja', email: 'info@taller-real.test', emailVerified: true, ...over })

export async function runTask(agent, params) {
  if (!agent.running) agent.start()
  const t = agent.createTask(params)
  await agent.idle()
  return agent.getTask(t.id)
}

// Modelo falso: responde con lo que se le indique y guarda las peticiones.
export function fakeModel(reply) {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) })
    const r = typeof reply === 'function' ? reply(JSON.parse(init.body)) : reply
    return new Response(JSON.stringify('status' in r ? r.json : r), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  impl.calls = calls
  return impl
}
