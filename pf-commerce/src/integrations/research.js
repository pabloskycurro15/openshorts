// Fuentes de investigación. PF COMMERCE no rastrea webs por su cuenta: pide la investigación a otros agentes.
//   contact-researcher → PF CONTACT RESEARCHER (que obtiene los candidatos de CITYPULSE y verifica contactos)
//   demo               → negocios FICTICIOS de demostración (fixtures/negocios-demo.json)
//   ninguna            → sin fuente: la tarea termina explicando que no se pudo investigar
import fs from 'node:fs'
import { IntegrationError, agentRequest } from './http.js'
import { norm } from '../business.js'

const DEMO_FILE = new URL('../../fixtures/negocios-demo.json', import.meta.url)

export class ContactResearcherSource {
  constructor(cfg, { fetchImpl, pollMs = 3000, timeoutMs = 30 * 60_000, retries = 2, sleep } = {}) {
    Object.assign(this, { cfg, fetchImpl, pollMs, timeoutMs, retries, sleep: sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))) })
    this.id = 'contact-researcher'
    this.label = 'PF CONTACT RESEARCHER (candidatos de CITYPULSE)'
  }
  configured() {
    return Boolean(this.cfg.url)
  }
  req(path, opts = {}) {
    return agentRequest(this.cfg, path, { fetchImpl: this.fetchImpl, retries: this.retries, label: 'PF CONTACT RESEARCHER', sleep: this.sleep, ...opts })
  }
  // onProgress(fraction 0..1, texto) informa del avance REAL de la tarea del Contact Researcher.
  async search({ category, municipality, count }, onProgress = () => {}) {
    onProgress(0, `Pidiendo a CITYPULSE (vía Contact Researcher) ${category} en ${municipality}`)
    const imp = await this.req('/v1/businesses/import', { method: 'POST', body: { source: 'citypulse', query: { cities: municipality, sector: category, limit: count } } })
    const ids = imp?.businessIds ?? []
    if (!ids.length) return { fichas: [], note: `CITYPULSE no devolvió candidatos para «${category}» en ${municipality}${imp?.excluded ? ` (${imp.excluded} excluidos por petición de supresión)` : ''}. Que no haya datos no significa que no existan negocios.`, externalRef: null }
    const task = await this.req('/v1/tasks', { method: 'POST', body: { businessIds: ids, requestedBy: 'pf-commerce' } })
    const start = Date.now()
    for (;;) {
      const t = await this.req(`/v1/tasks/${encodeURIComponent(task.id)}`)
      onProgress((t.progress?.percent ?? 0) / 100, `Contact Researcher: ${t.progress?.done ?? 0} de ${t.progress?.total ?? ids.length} negocios investigados`, task.id)
      if (['completado', 'parcial', 'error'].includes(t.status)) break
      if (Date.now() - start > this.timeoutMs) throw new IntegrationError(`El Contact Researcher no terminó a tiempo (tarea ${task.id}); se puede reintentar más tarde`)
      await this.sleep(this.pollMs)
    }
    const r = await this.req(`/v1/tasks/${encodeURIComponent(task.id)}/results`)
    return { fichas: r?.fichas ?? [], note: imp.candidates ? `CITYPULSE indicó ${imp.candidates} candidato(s) en total` : null, externalRef: task.id }
  }
}

export class DemoSource {
  constructor() {
    this.id = 'demo'
    this.label = 'Demostración (negocios FICTICIOS)'
  }
  configured() {
    return true
  }
  async search({ category, count }, onProgress = () => {}) {
    onProgress(0, 'Cargando negocios ficticios de demostración')
    const all = JSON.parse(fs.readFileSync(DEMO_FILE, 'utf8')).fichas
    const words = norm(category).split(' ').filter((w) => w.length > 3).map((w) => w.replace(/(es|s)$/, ''))
    const match = all.filter((f) => !words.length || words.some((w) => norm(`${f.input?.sector} ${f.input?.name}`).includes(w)))
    onProgress(1, `${match.length} negocio(s) ficticio(s) encontrados`)
    return { fichas: match.slice(0, count), note: 'DEMOSTRACIÓN: negocios ficticios del municipio inventado «Villaficticia». No se ha buscado en ningún municipio real.', externalRef: null }
  }
}

export class NoSource {
  constructor() {
    this.id = 'ninguna'
    this.label = 'Sin fuente de investigación'
  }
  configured() {
    return false
  }
  async search() {
    throw new IntegrationError('No hay fuente de investigación configurada (CR_URL para PF CONTACT RESEARCHER, o RESEARCH_SOURCE=demo). No se ha inventado ningún negocio.')
  }
}

export function createResearchSource(config, { fetchImpl, sleep } = {}) {
  if (config.research === 'demo') return new DemoSource()
  if (config.research === 'contact-researcher') return new ContactResearcherSource(config.integrations.contactResearcher, { fetchImpl, sleep, pollMs: config.researchPollMs, timeoutMs: config.researchTimeoutMs, retries: config.retries })
  return new NoSource()
}
