// Documento OpenAPI 3.1 de la API (GET /openapi.json, sin token).
// Describe las rutas reales del servidor; los esquemas son los mínimos para integrarse (p. ej. JARVIS).
import { AGENT_VERSION } from './research.js'
import { TASK_STATUS } from './agent.js'
import { FIELDS, FIELD_STATUS } from './verify.js'

const json = (schema, description = 'OK') => ({ description, content: { 'application/json': { schema } } })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const err = (description) => ({ description, content: { 'application/json': { schema: ref('Error') } } })
const idParam = (name, description) => ({ name, in: 'path', required: true, schema: { type: 'string' }, description })
const taskId = idParam('id', 'Id de la tarea (task_…)')
const common = { 401: err('Falta o no es válido el token'), 429: err('Demasiadas peticiones (cabecera Retry-After)') }
const op = (summary, responses, extra = {}) => ({ summary, responses: { ...responses, ...common }, ...extra })
const body = (schema) => ({ required: true, content: { 'application/json': { schema } } })

export function openapi(agent) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'PF CONTACT RESEARCHER',
      version: AGENT_VERSION,
      description: 'Agente que investiga datos comerciales públicos de negocios y devuelve fichas verificadas con fuentes. No envía mensajes ni contacta con nadie.',
    },
    servers: [{ url: '/' }],
    security: agent.config.agentToken ? [{ bearer: [] }] : [],
    paths: {
      '/health': { get: { summary: 'Estado del servicio', security: [], responses: { 200: json({ type: 'object' }) } } },
      '/agent': { get: { summary: 'Manifiesto del agente (capacidades, límites, fuentes)', security: [], responses: { 200: json({ type: 'object' }) } } },
      '/v1/businesses': {
        get: op('Negocios importados', { 200: json({ type: 'object', properties: { items: { type: 'array', items: ref('Business') } } }) }, {
          parameters: [{ name: 'state', in: 'query', schema: { enum: ['pendientes', 'todos'] }, description: 'pendientes = sin ficha vigente ni tarea en curso' }],
        }),
      },
      '/v1/businesses/import': {
        post: op('Importar negocios', { 200: json(ref('ImportResult')), 400: err('Datos no válidos') }, {
          requestBody: body({
            type: 'object',
            required: ['source'],
            properties: {
              source: { enum: ['citypulse', 'citypulse-items', 'csv', 'manual', 'ejemplos'] },
              query: { type: 'object', description: 'Con source=citypulse: filtros de /v1/prospects (municipio, sector, limit, offset…)' },
              items: { type: 'array', items: { type: 'object' }, description: 'Con citypulse-items o manual' },
              csv: { type: 'string', description: 'Con source=csv (separador ; o ,)' },
            },
          }),
        }),
      },
      '/v1/businesses/{id}': {
        delete: op('Borrar todo lo guardado de un negocio y excluirlo de futuras importaciones', { 200: json({ type: 'object', properties: { deleted: { type: 'boolean' }, excluded: { type: 'boolean' }, tasksAffected: { type: 'integer' } } }), 404: err('No existe'), 409: err('Se está investigando ahora') }, {
          parameters: [idParam('id', 'Id del negocio'), { name: 'exclude', in: 'query', schema: { type: 'boolean', default: true }, description: 'false = borrar sin excluir' }],
        }),
      },
      '/v1/exclusions': { get: op('Número de negocios excluidos', { 200: json({ type: 'object', properties: { count: { type: 'integer' } } }) }) },
      '/v1/exclusions/{key}': { delete: op('Quitar una exclusión', { 200: json({ type: 'object', properties: { removed: { type: 'boolean' } } }) }, { parameters: [idParam('key', 'Referencia excluida (id, est:…, node/…)')] }) },
      '/v1/tasks': {
        get: op('Tareas', { 200: json({ type: 'object', properties: { items: { type: 'array', items: ref('Task') } } }) }),
        post: op('Crear una tarea de investigación (se procesa en segundo plano)', { 202: json(ref('Task'), 'Aceptada'), 400: err('Petición no válida'), 404: err('Negocios no importados') }, {
          requestBody: body({
            type: 'object',
            properties: {
              businessIds: { type: 'array', items: { type: 'string' } },
              businesses: { type: 'array', items: { type: 'object' }, description: 'Negocios en la propia petición (se importan antes)' },
              format: { enum: ['citypulse', 'manual'], default: 'manual' },
              pendingLimit: { type: 'integer', description: 'Sin ids: investigar los N primeros pendientes' },
              force: { type: 'boolean', default: false, description: 'Repetir aunque haya ficha vigente' },
              requestedBy: { type: 'string', example: 'jarvis' },
            },
          }),
        }),
      },
      '/v1/tasks/{id}': { get: op('Progreso de una tarea', { 200: json(ref('Task')), 404: err('No existe') }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/pause': { post: op('Pausar', { 200: json(ref('Task')) }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/resume': { post: op('Reanudar', { 200: json(ref('Task')) }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/retry': { post: op('Reintentar solo los negocios con error o parciales', { 200: json(ref('Task')) }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/results': { get: op('Fichas de la tarea', { 200: json({ type: 'object' }) }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/results.csv': { get: op('Fichas de la tarea en CSV', { 200: { description: 'CSV (;)', content: { 'text/csv': { schema: { type: 'string' } } } } }, { parameters: [taskId] }) },
      '/v1/tasks/{id}/logs': { get: op('Registro de la tarea', { 200: json({ type: 'object' }) }, { parameters: [taskId] }) },
      '/v1/fichas': { get: op('Todas las fichas', { 200: json({ type: 'object', properties: { items: { type: 'array', items: ref('Ficha') } } }) }) },
      '/v1/fichas.csv': { get: op('Todas las fichas en CSV', { 200: { description: 'CSV (;)', content: { 'text/csv': { schema: { type: 'string' } } } } }) },
      '/v1/fichas/{id}': { get: op('Ficha de un negocio', { 200: json(ref('Ficha')), 404: err('No existe') }, { parameters: [idParam('id', 'Id del negocio')] }) },
      '/v1/logs': { get: op('Registro general', { 200: json({ type: 'object' }) }) },
      '/v1/status': { get: op('Fuentes, consumo y configuración', { 200: json({ type: 'object' }) }) },
      '/v1/maintenance/purge': { post: op('Ejecutar ahora la limpieza por retención', { 200: json({ type: 'object' }) }) },
    },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'AGENT_TOKEN' } },
      schemas: {
        Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } } } },
        Business: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, city: { type: ['string', 'null'] }, sector: { type: ['string', 'null'] }, example: { type: 'boolean' } } },
        ImportResult: { type: 'object', properties: { imported: { type: 'integer' }, businessIds: { type: 'array', items: { type: 'string' } }, excluded: { type: 'integer' }, errors: { type: 'array' } } },
        Task: { type: 'object', properties: { id: { type: 'string' }, status: { enum: TASK_STATUS }, paused: { type: 'boolean' }, total: { type: 'integer' }, items: { type: 'array' } } },
        Field: { type: 'object', properties: { status: { enum: FIELD_STATUS }, value: {}, sources: { type: 'array' } } },
        Ficha: {
          type: 'object',
          description: 'Cada campo lleva estado y fuentes. Un campo sin confirmar queda pendiente: nunca se rellena con suposiciones.',
          properties: { businessId: { type: 'string' }, researchedAt: { type: 'string' }, expiresAt: { type: 'string' }, fields: { type: 'object', properties: Object.fromEntries(FIELDS.map(([k]) => [k, ref('Field')])) } },
        },
      },
    },
  }
}
