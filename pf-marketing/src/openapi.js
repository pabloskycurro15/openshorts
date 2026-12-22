// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_VERSION } from './agent.js'
import { CHANNELS } from './briefing.js'
import { METRICS } from './metrics.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (properties, required = []) => ({ required: true, content: json({ type: 'object', properties, required }) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto de estado' }, 413: { description: 'Demasiado grande' }, 422: { description: 'No permitido por la fuente (robots.txt) o URL no válida' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' }, 502: { description: 'Otro agente o web no responde' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (pattern) => [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern } }]
const pass = { passphrase: { type: 'string' }, note: { type: 'string' } }
const q = (...names) => names.map((n) => ({ name: n, in: 'query', schema: { type: 'string' } }))
const csv = (s) => ({ get: { summary: s, responses: { 200: { description: 'text/csv (separador ;)' } } } })

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF MARKETING', version: AGENT_VERSION, description: 'Estrategias y campañas de marketing de PF Digital. Prepara; nunca publica, envía ni gasta.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        NewCampaign: { type: 'object', required: ['clientId', 'briefing'], properties: { clientId: { type: 'string' }, briefing: { type: 'string', minLength: 20, maxLength: 12000 }, title: { type: 'string' }, startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' }, budgetEur: { type: 'number' }, drafts: { type: 'integer', maximum: 30 }, jarvisTaskId: { type: 'string' } } },
        Metric: { type: 'object', required: ['date', 'metric', 'value'], properties: { date: { type: 'string', format: 'date' }, channel: { type: 'string' }, metric: { enum: Object.keys(METRICS) }, value: { type: 'number', minimum: 0 }, source: { type: 'string', description: 'Plataforma o informe de donde sale el dato' } } },
        Finding: { type: 'object', required: ['text', 'type'], properties: { text: { type: 'string' }, type: { enum: ['hecho', 'estimación', 'hipótesis'] }, source: { type: 'string', description: 'Obligatoria si type = hecho' } } },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'], description: 'Id de la campaña' }, status: { enum: ['disponible', 'preparando', 'revisando', 'esperando', 'analizando', 'completado', 'error'] }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
        Channel: { enum: Object.keys(CHANNELS) },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Estado'), security: [] } },
      '/v1/status': { get: op('Estado, modelos e integraciones', { parameters: [{ name: 'probe', in: 'query', schema: { enum: ['1'] } }] }) },
      '/v1/status/events': { get: op('Eventos de estado para JARVIS HQ', { parameters: [{ name: 'since', in: 'query', schema: { type: 'integer' } }] }) },
      '/v1/status/stream': { get: { summary: 'Eventos en tiempo real (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/models': { get: op('Modelos, presupuesto y consumo') },
      '/v1/clients': { get: op('Clientes'), post: op('Alta de cliente (solo datos del negocio)', { requestBody: body({ name: { type: 'string' }, sector: { type: 'string' }, location: { type: 'string' }, website: { type: 'string' }, notes: { type: 'string' } }, ['name']) }) },
      '/v1/clients/import-commerce': { post: op('Importar un cliente desde una oportunidad de PF COMMERCE', { requestBody: body({ opportunityId: { type: 'string' }, name: { type: 'string' } }, ['opportunityId', 'name']) }) },
      '/v1/clients/{id}': { get: op('Ficha de cliente', { parameters: id('^cli_') }) },
      '/v1/campaigns': { get: op('Campañas', { parameters: q('status', 'client', 'q') }), post: { ...op('Crear campaña desde un briefing'), requestBody: { required: true, content: json({ $ref: '#/components/schemas/NewCampaign' }) } } },
      '/v1/campaigns/{id}': { get: op('Ficha completa', { parameters: id('^cmp_') }) },
      '/v1/campaigns/{id}/report': { get: op('Informe (hechos, estimaciones, hipótesis)', { parameters: id('^cmp_') }) },
      '/v1/campaigns/{id}/report.txt': { get: { summary: 'Informe en texto', parameters: id('^cmp_'), responses: { 200: { description: 'text/plain' } } } },
      '/v1/campaigns/{id}/kpis': { post: op('Fijar el objetivo de un indicador', { parameters: id('^cmp_'), requestBody: body({ key: { type: 'string' }, target: { type: ['number', 'null'] } }, ['key']) }) },
      '/v1/campaigns/{id}/metrics': { post: op('Aportar métricas', { parameters: id('^cmp_'), requestBody: body({ items: { type: 'array', items: { $ref: '#/components/schemas/Metric' } } }, ['items']) }) },
      '/v1/campaigns/{id}/metrics/csv': { post: { ...op('Importar métricas desde CSV (fecha;canal;metrica;valor;fuente)', { parameters: id('^cmp_') }), requestBody: { required: true, content: { 'text/csv': { schema: { type: 'string' } } } } } },
      '/v1/campaigns/{id}/results': { get: op('Resultados frente a objetivos', { parameters: id('^cmp_') }) },
      '/v1/campaigns/{id}/competitors': { post: op('Añadir competidor con datos y fuentes', { parameters: id('^cmp_'), requestBody: body({ name: { type: 'string' }, website: { type: 'string' }, findings: { type: 'array', items: { $ref: '#/components/schemas/Finding' } } }, ['name']) }) },
      '/v1/campaigns/{id}/competitors/web': { post: op('Leer la página pública indicada (respeta robots.txt)', { parameters: id('^cmp_'), requestBody: body({ url: { type: 'string' }, name: { type: 'string' } }, ['url']) }) },
      '/v1/campaigns/{id}/ads': { post: op('Crear borrador de anuncio', { parameters: id('^cmp_'), requestBody: body({ channel: { enum: ['google_ads', 'meta_ads'] } }, ['channel']) }) },
      '/v1/campaigns/{id}/request-approval': { post: op('Pedir la aprobación de la campaña', { parameters: id('^cmp_') }) },
      '/v1/campaigns/{id}/status': { post: op('Empezar, finalizar o cancelar (cancelar: clave)', { parameters: id('^cmp_'), requestBody: body({ status: { enum: ['en_curso', 'finalizada', 'cancelada'] }, ...pass }, ['status']) }) },
      '/v1/campaigns/{id}/pm-project': { post: op('Crear el proyecto de producción en PF PROJECT MANAGER', { parameters: id('^cmp_') }) },
      '/v1/calendar': { get: op('Calendario editorial', { parameters: q('from', 'to', 'campaign') }) },
      '/v1/calendar/{id}/draft': { post: op('Generar borrador para una publicación', { parameters: id('^cal_'), requestBody: body({ useModel: { type: 'boolean' } }) }) },
      '/v1/drafts': { get: op('Borradores', { parameters: q('campaign', 'status', 'channel') }) },
      '/v1/drafts/{id}': { get: op('Un borrador', { parameters: id('^drf_') }), patch: op('Editar (nueva versión; anula aprobaciones pendientes)', { parameters: id('^drf_'), requestBody: body({ content: { type: 'object' } }, ['content']) }) },
      '/v1/drafts/{id}/review': { post: op('Enviar a PF QUALITY', { parameters: id('^drf_') }) },
      '/v1/drafts/{id}/review-result': { post: op('Registrar el resultado de una revisión (si PF QUALITY no está conectado)', { parameters: id('^drf_'), requestBody: body({ decision: { enum: ['APPROVED', 'APPROVED_WITH_NOTES', 'NEEDS_REVISION', 'REJECTED', 'INSUFFICIENT_EVIDENCE'] }, score: { type: 'number' }, issues: { type: 'array' } }, ['decision']) }) },
      '/v1/drafts/{id}/request-approval': { post: op('Pedir autorización para publicar, enviar o gastar', { parameters: id('^drf_') }) },
      '/v1/drafts/{id}/published': { post: op('Registrar que una persona lo publicó', { parameters: id('^drf_'), requestBody: body({ url: { type: 'string' } }) }) },
      '/v1/handoffs': { get: op('Encargos para otros agentes', { parameters: q('agent', 'status') }) },
      '/v1/handoffs/{id}/complete': { post: op('Completar o rechazar un encargo', { parameters: id('^hof_'), requestBody: body({ status: { enum: ['completado', 'rechazado'] }, result: { type: 'object' } }) }) },
      '/v1/authorizations': { get: op('Autorizaciones', { parameters: q('status') }) },
      '/v1/authorizations/{id}/approve': { post: op('Autorizar (clave)', { parameters: id('^aut_'), requestBody: body(pass, ['passphrase']) }) },
      '/v1/authorizations/{id}/reject': { post: op('Rechazar (clave)', { parameters: id('^aut_'), requestBody: body(pass, ['passphrase']) }) },
      '/v1/stats': { get: op('Estadísticas') },
      '/v1/export/campaigns.json': { get: op('Exportar campañas (JSON)') },
      '/v1/export/campaigns.csv': csv('Exportar campañas (CSV)'),
      '/v1/export/drafts.csv': csv('Exportar borradores (CSV)'),
      '/v1/export/calendar.csv': csv('Exportar calendario (CSV)'),
      '/v1/export/metrics.csv': csv('Exportar métricas (CSV)'),
      '/v1/demo/load': { post: op('Cargar ejemplos ficticios [DEMO]') },
      '/v1/logs': { get: op('Registro técnico') },
    },
  }
}
