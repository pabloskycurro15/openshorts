// Documento OpenAPI 3.1 (GET /openapi.json, sin token).
import { AGENT_VERSION, DRAFT_STATUS, TASK_STATUS } from './agent.js'

const json = (schema, description = 'OK') => ({ description, content: { 'application/json': { schema } } })
const ref = (n) => ({ $ref: `#/components/schemas/${n}` })
const err = (description) => ({ description, content: { 'application/json': { schema: ref('Error') } } })
const p = (name, description, where = 'path') => ({ name, in: where, required: where === 'path', schema: { type: 'string' }, description })
const body = (schema) => ({ required: true, content: { 'application/json': { schema } } })
const common = { 401: err('Token no válido'), 429: err('Demasiadas peticiones (Retry-After)') }
const op = (summary, responses, extra = {}) => ({ summary, responses: { ...responses, ...common }, ...extra })
const draftId = p('id', 'Id del borrador (draft_…)')
const actor = { actor: { type: 'string', description: 'Quién hace la acción (p. ej. jarvis o el nombre de la persona)' } }

export function openapi(agent) {
  return {
    openapi: '3.1.0',
    info: { title: 'PF EMAIL WRITER', version: AGENT_VERSION, description: 'Redacta borradores de correo a partir de fichas de PF CONTACT RESEARCHER. No envía correos.' },
    servers: [{ url: '/' }],
    security: agent.config.agentToken ? [{ bearer: [] }] : [],
    paths: {
      '/health': { get: { summary: 'Estado', security: [], responses: { 200: json({ type: 'object' }) } } },
      '/agent': { get: { summary: 'Manifiesto del agente', security: [], responses: { 200: json({ type: 'object' }) } } },
      '/v1/status': { get: op('Configuración de PF Digital, servicios y modelos', { 200: json({ type: 'object' }) }) },
      '/v1/businesses': { get: op('Negocios recibidos', { 200: json({ type: 'object' }) }) },
      '/v1/businesses/import': {
        post: op('Recibir negocios', { 200: json({ type: 'object', properties: { imported: { type: 'integer' }, businessIds: { type: 'array', items: { type: 'string' } }, errors: { type: 'array' } } }) }, {
          requestBody: body({ type: 'object', required: ['source'], properties: { source: { enum: ['contact-researcher', 'fichas', 'manual', 'ejemplos'] }, taskId: { type: 'string', description: 'Tarea del Contact Researcher (source=contact-researcher)' }, items: { type: 'array', items: { type: 'object' } } } }),
        }),
      },
      '/v1/businesses/{id}/evidences': {
        put: op('Sustituir las evidencias de la oportunidad (las verificadas necesitan fuente)', { 200: json({ type: 'object' }) }, {
          parameters: [p('id', 'Id del negocio')],
          requestBody: body({ type: 'object', properties: { evidences: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, verified: { type: 'boolean' }, source: { type: 'string' } } } }, ...actor } }),
        }),
      },
      '/v1/businesses/{id}': { delete: op('Borrar un negocio y sus borradores', { 200: json({ type: 'object' }), 404: err('No existe') }, { parameters: [p('id', 'Id del negocio')] }) },
      '/v1/tasks': {
        get: op('Tareas', { 200: json({ type: 'object' }) }),
        post: op('Redactar borradores (uno o un lote) en segundo plano', { 202: json(ref('Task'), 'Aceptada'), 400: err('Petición no válida'), 404: err('Negocios no recibidos') }, {
          requestBody: body({
            type: 'object',
            required: ['serviceId'],
            properties: {
              businessIds: { type: 'array', items: { type: 'string' } },
              businesses: { type: 'array', items: { type: 'object' }, description: 'Fichas o negocios dentro de la propia petición' },
              serviceId: { type: 'string' },
              language: { type: 'string', example: 'es' },
              generator: { enum: ['auto', 'plantilla', 'modelo', 'manual'], default: 'auto' },
              modelId: { type: 'string' },
              force: { type: 'boolean', description: 'Añadir una versión nueva aunque ya exista un borrador activo' },
              requestedBy: { type: 'string', example: 'jarvis' },
            },
          }),
        }),
      },
      '/v1/tasks/{id}': { get: op('Progreso de una tarea', { 200: json(ref('Task')) }, { parameters: [p('id', 'task_…')] }) },
      '/v1/tasks/{id}/results': { get: op('Borradores de la tarea (JSON)', { 200: json(ref('Export')) }, { parameters: [p('id', 'task_…')] }) },
      '/v1/drafts': { get: op('Borradores', { 200: json({ type: 'object' }) }, { parameters: [p('status', DRAFT_STATUS.join(' | '), 'query'), p('businessId', 'Filtrar por negocio', 'query'), p('taskId', 'Filtrar por tarea', 'query')] }) },
      '/v1/drafts/export': { get: op('Exportar borradores en JSON', { 200: json(ref('Export')) }, { parameters: [p('status', 'p. ej. aprobado', 'query'), p('ids', 'Ids separados por comas', 'query')] }) },
      '/v1/drafts/{id}': {
        get: op('Un borrador con su versión actual, comprobaciones y aprobación', { 200: json(ref('Draft')) }, { parameters: [draftId] }),
        patch: op('Editar (crea una versión nueva; si estaba aprobado vuelve a revisión)', { 200: json(ref('Draft')), 409: err('La versión base ya no es la actual o está descartado') }, {
          parameters: [draftId],
          requestBody: body({ type: 'object', properties: { recipient: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' }, baseVersion: { type: 'integer' }, ...actor } }),
        }),
      },
      '/v1/drafts/{id}/versions/{n}': { get: op('Una versión concreta', { 200: json({ type: 'object' }) }, { parameters: [draftId, p('n', 'Número de versión')] }) },
      '/v1/drafts/{id}/submit': { post: op('Pasar a revisión', { 200: json(ref('Draft')) }, { parameters: [draftId] }) },
      '/v1/drafts/{id}/approve': {
        post: op('Aprobar la versión indicada', { 200: json(ref('Draft')), 409: err('Versión no actual, bloqueos o falta confirmar el destinatario') }, {
          parameters: [draftId],
          requestBody: body({ type: 'object', required: ['version'], properties: { version: { type: 'integer' }, confirmUnverifiedRecipient: { type: 'boolean' }, ...actor } }),
        }),
      },
      '/v1/drafts/{id}/discard': { post: op('Descartar', { 200: json(ref('Draft')) }, { parameters: [draftId] }) },
      '/v1/drafts/{id}/reopen': { post: op('Reabrir un descartado', { 200: json(ref('Draft')) }, { parameters: [draftId] }) },
      '/v1/support/emails': {
        post: op('Modo soporte: correo de respuesta a partir del borrador de PF CLIENT SUPPORT (sin destinatario; no se aprueba ni se envía aquí)', { 201: json({ type: 'object' }, 'Correo de soporte'), 400: err('Datos que faltan o destinatario incluido'), 409: err('Falta configurar la agencia') }, {
          requestBody: body({ type: 'object', required: ['sourceAgent', 'ref', 'client', 'ticketSubject', 'reply'], properties: {
            sourceAgent: { type: 'string', example: 'pf-client-support' }, ref: { type: 'string', description: 'Id del borrador o la consulta en el agente de origen' },
            client: { type: 'object', properties: { name: { type: 'string' }, contactName: { type: 'string' } } }, language: { enum: ['es', 'en'] },
            ticketSubject: { type: 'string' }, reply: { type: 'string', description: 'Texto del borrador de soporte' },
            sources: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' } } }, description: 'Documentación autorizada y confirmaciones del responsable' },
            otherClientNames: { type: 'array', items: { type: 'string' } }, generator: { enum: ['plantilla', 'modelo'] }, modelId: { type: 'string' }, example: { type: 'boolean' },
          } }),
        }),
        get: op('Correos de soporte preparados', { 200: json({ type: 'object' }) }, { parameters: [p('ref', 'Filtrar por referencia del agente de origen', 'query')] }),
      },
      '/v1/support/emails/{id}': { get: op('Un correo de soporte', { 200: json({ type: 'object' }), 404: err('No encontrado') }, { parameters: [p('id', 'Id (sup_…)')] }) },
      '/v1/history': { get: op('Historial de acciones', { 200: json({ type: 'object' }) }) },
      '/v1/models': { get: op('Modelos de IA registrados', { 200: json({ type: 'object' }) }) },
      '/v1/models/default': { put: op('Elegir el modelo por defecto (id o null)', { 200: json({ type: 'object' }) }, { requestBody: body({ type: 'object', properties: { id: { type: ['string', 'null'] } } }) }) },
      '/v1/models/{id}': {
        put: op('Registrar o cambiar un modelo', { 200: json({ type: 'object' }) }, {
          parameters: [p('id', 'Id del modelo')],
          requestBody: body({ type: 'object', required: ['endpoint'], properties: { label: { type: 'string' }, endpoint: { type: 'string' }, tokenEnv: { type: 'string', description: 'NOMBRE de la variable de entorno con el token; el token no se envía por la API' } } }),
        }),
        delete: op('Quitar un modelo', { 200: json({ type: 'object' }) }, { parameters: [p('id', 'Id del modelo')] }),
      },
    },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, issues: { type: 'array' } } } } },
        Task: { type: 'object', properties: { id: { type: 'string' }, status: { enum: TASK_STATUS }, progress: { type: 'object' }, items: { type: 'array' } } },
        Draft: {
          type: 'object',
          properties: {
            id: { type: 'string' }, businessId: { type: 'string' }, recipient: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' },
            status: { enum: DRAFT_STATUS }, version: { type: 'integer' }, hash: { type: 'string' }, createdAt: { type: 'string' },
            checks: { type: 'array', items: { type: 'object', properties: { level: { enum: ['bloqueo', 'confirmar', 'aviso'] }, code: { type: 'string' }, message: { type: 'string' } } } },
            approval: { type: ['object', 'null'], properties: { version: { type: 'integer' }, hash: { type: 'string' }, valid: { type: 'boolean' } } },
          },
        },
        Export: { type: 'object', properties: { agent: { type: 'string' }, exportedAt: { type: 'string' }, hashAlgorithm: { type: 'string' }, items: { type: 'array', items: { type: 'object', properties: { draftId: { type: 'string' }, readyToSend: { type: 'boolean' } } } } } },
      },
    },
  }
}
