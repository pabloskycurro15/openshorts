// Especificación OpenAPI 3.1 (GET /openapi.json).
import { ACTION_TYPES, AGENT_VERSION, OPP_STATUS } from './agent.js'
import { SERVICE_IDS } from './catalog.js'
import { PROPOSAL_STATUS } from './pfproposals.js'
import { NEED_SOURCES } from './proposal-doc.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (properties, required = []) => ({ required: true, content: json({ type: 'object', properties, required }) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave de autorización incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto de estado' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (name, pattern) => ({ name, in: 'path', required: true, schema: { type: 'string', pattern } })
const opp = [id('id', '^opp_')]

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF COMMERCE', version: AGENT_VERSION, description: 'Departamento comercial de PF Digital. No contacta con nadie: las acciones externas requieren autorización humana.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'] }, status: { enum: ['disponible', 'trabajando', 'esperando', 'completado', 'error'] }, current_activity: { type: 'string' }, progress: { type: 'integer', minimum: 0, maximum: 100 }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Estado'), security: [] } },
      '/v1/status': { get: op('Estado del agente, fuentes, integraciones, modelos y precios', { parameters: [{ name: 'probe', in: 'query', schema: { enum: ['1'] } }] }) },
      '/v1/status/events': { get: op('Eventos de estado para JARVIS HQ', { parameters: [{ name: 'since', in: 'query', schema: { type: 'integer' } }] }) },
      '/v1/status/stream': { get: { summary: 'Eventos de estado en tiempo real (Server-Sent Events)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/models': { get: op('Modelos, presupuesto y consumo') },
      '/v1/tasks': {
        get: op('Historial de encargos'),
        post: op('Nuevo encargo comercial, o {type: "preparar_propuesta", opportunityId, services?, taskId?} para una propuesta formal (PF PROPOSALS)', { requestBody: body({ type: { enum: ['encargo_comercial', 'preparar_propuesta'] }, opportunityId: { type: 'string' }, taskId: { type: 'string' }, services: { type: 'array', items: { enum: SERVICE_IDS } }, request: { oneOf: [{ type: 'string' }, { type: 'object', properties: { count: { type: 'integer' }, category: { type: 'string' }, municipality: { type: 'string' }, service: { enum: SERVICE_IDS } } }] }, fichas: { type: 'array', items: { type: 'object' } }, requestedBy: { type: 'string' } }) }),
      },
      '/v1/tasks/{id}': { get: op('Estado, pasos y progreso real', { parameters: [id('id', '^task_')] }) },
      '/v1/tasks/{id}/report': { get: op('Informe estructurado', { parameters: [id('id', '^task_')] }) },
      '/v1/tasks/{id}/retry': { post: op('Reintentar un encargo con error (máximo limitado)', { parameters: [id('id', '^task_')] }) },
      '/v1/opportunities': { get: op('Oportunidades', { parameters: ['status', 'service', 'minScore', 'q'].map((n) => ({ name: n, in: 'query', schema: { type: 'string' } })) }) },
      '/v1/opportunities/import': { post: op('Importar fichas o negocios (con deduplicación)', { requestBody: body({ items: { type: 'array' } }, ['items']) }) },
      '/v1/opportunities/{id}': { get: op('Ficha de la oportunidad', { parameters: opp }), delete: op('Borrar todo lo guardado del negocio', { parameters: opp }) },
      '/v1/opportunities/{id}/status': { post: op('Cambiar estado', { parameters: opp, requestBody: body({ status: { enum: OPP_STATUS }, reason: { type: 'string' } }, ['status']) }) },
      '/v1/opportunities/{id}/notes': { post: op('Añadir nota', { parameters: opp, requestBody: body({ text: { type: 'string' } }, ['text']) }) },
      '/v1/opportunities/{id}/next-step': { put: op('Próximo paso', { parameters: opp, requestBody: body({ text: { type: 'string' }, dueAt: { type: 'string', format: 'date-time' } }) }) },
      '/v1/opportunities/{id}/rescore': { post: op('Recalcular puntuación', { parameters: opp }) },
      '/v1/opportunities/{id}/proposals': { post: op('Preparar propuesta (nueva versión)', { parameters: opp, requestBody: body({ useModel: { type: 'boolean' } }) }) },
      '/v1/opportunities/{id}/actions': { post: op('Pedir una acción externa (queda pendiente de autorización)', { parameters: opp, requestBody: body({ type: { enum: Object.keys(ACTION_TYPES) }, detail: { type: 'string' } }, ['type']) }) },
      '/v1/proposals': { get: op('Últimas propuestas') },
      '/v1/actions': { get: op('Acciones', { parameters: [{ name: 'status', in: 'query', schema: { type: 'string' } }] }) },
      '/v1/actions/{id}/authorize': { post: op('Autorizar (clave personal del autorizador; uso humano)', { parameters: [id('id', '^act_')], requestBody: body({ passphrase: { type: 'string' } }, ['passphrase']) }) },
      '/v1/actions/{id}/reject': { post: op('Rechazar una acción', { parameters: [id('id', '^act_')] }) },
      '/v1/summary/daily': { get: op('Resumen diario', { parameters: [{ name: 'date', in: 'query', schema: { type: 'string', format: 'date' } }] }) },
      '/v1/stats': { get: op('Estadísticas comerciales') },
      '/v1/export/opportunities.json': { get: op('Exportar JSON') },
      '/v1/export/opportunities.csv': { get: { summary: 'Exportar CSV', responses: { 200: { description: 'CSV', content: { 'text/csv': { schema: { type: 'string' } } } } } } },
      '/v1/logs': { get: op('Registro de tareas y errores') },
      // ---------- PF PROPOSALS ----------
      '/v1/formal-proposals': { get: op('Propuestas formales (PF PROPOSALS) con su estado', { parameters: [{ name: 'status', in: 'query', schema: { enum: Object.keys(PROPOSAL_STATUS) } }, { name: 'q', in: 'query', schema: { type: 'string' } }] }) },
      '/v1/opportunities/{id}/needs': {
        get: op('Necesidades del negocio', { parameters: opp }),
        post: op('Añadir una necesidad (verificada solo si la confirmó el propio negocio)', { parameters: opp, requestBody: body({ text: { type: 'string' }, source: { enum: Object.keys(NEED_SOURCES) }, service: { enum: SERVICE_IDS }, verified: { type: 'boolean' }, verifiedBy: { type: 'string' } }, ['text', 'source']) }),
      },
      '/v1/needs/{id}/verify': { post: op('Marcar una necesidad como confirmada por el negocio', { parameters: [id('id', '^need_')], requestBody: body({ verifiedBy: { type: 'string' }, source: { enum: Object.keys(NEED_SOURCES) } }, ['verifiedBy']) }) },
      '/v1/needs/{id}': { delete: op('Borrar una necesidad', { parameters: [id('id', '^need_')] }) },
      '/v1/opportunities/{id}/proposal/recommendation': { get: op('Servicios recomendados con sus motivos', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal': {
        get: op('Propuesta formal (versión actual o ?version=)', { parameters: [...opp, { name: 'version', in: 'query', schema: { type: 'integer' } }] }),
        post: op('Generar versión (201) o devolver la actual si nada cambia (200)', { parameters: opp, requestBody: body({ services: { type: 'array', items: { enum: SERVICE_IDS } }, intro: { type: 'string' }, overrides: { type: 'object', description: '{servicio: {deliverables[], excluded[], weeks:{min,max}, revisions, items[], price:{min,max,unit,reason}}}' } }) }),
      },
      '/v1/opportunities/{id}/proposal/versions': { get: op('Versiones', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal/history': { get: op('Historial', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal/quality': { post: op('Pedir revisión a PF QUALITY', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal/quality/refresh': { post: op('Consultar el resultado de PF QUALITY', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal/request-approval': { post: op('Pedir aprobación (evento para JARVIS)', { parameters: opp }) },
      '/v1/opportunities/{id}/proposal/approve': { post: op('Aprobar la versión actual (clave del autorizador; uso humano). No envía nada.', { parameters: opp, requestBody: body({ passphrase: { type: 'string' }, version: { type: 'integer' }, acknowledgeWarnings: { type: 'boolean' }, note: { type: 'string' } }, ['passphrase', 'version']) }) },
      '/v1/opportunities/{id}/proposal/back-to-draft': { post: op('Devolver a borrador', { parameters: opp, requestBody: body({ reason: { type: 'string' } }, ['reason']) }) },
      '/v1/opportunities/{id}/proposal/sent': { post: op('Registrar que una persona envió la versión aprobada (clave)', { parameters: opp, requestBody: body({ passphrase: { type: 'string' }, version: { type: 'integer' }, channel: { enum: ['correo', 'en_persona', 'otro'] }, note: { type: 'string' } }, ['passphrase', 'version', 'channel']) }) },
      '/v1/opportunities/{id}/proposal/decision': { post: op('Registrar la decisión del cliente (clave)', { parameters: opp, requestBody: body({ passphrase: { type: 'string' }, decision: { enum: ['aceptada', 'rechazada'] }, note: { type: 'string' } }, ['passphrase', 'decision']) }) },
      '/v1/opportunities/{id}/proposal/withdraw': { post: op('Retirar la propuesta', { parameters: opp, requestBody: body({ reason: { type: 'string' } }, ['reason']) }) },
      '/v1/opportunities/{id}/proposal/pm-project': { post: op('Crear el proyecto en PF PROJECT MANAGER (propuesta aceptada; clave)', { parameters: opp, requestBody: body({ passphrase: { type: 'string' } }, ['passphrase']) }) },
      '/v1/opportunities/{id}/proposal/export.{format}': { get: op('Exportar (md, json, html, pdf si hay navegador; si no, 501)', { parameters: [...opp, { name: 'format', in: 'path', required: true, schema: { enum: ['md', 'json', 'html', 'pdf'] } }, { name: 'variant', in: 'query', schema: { enum: ['breve', 'detallada'] } }, { name: 'version', in: 'query', schema: { type: 'integer' } }] }) },
      '/v1/opportunities/{id}/proposal/deliverable': { get: op('Solo la versión aprobada', { parameters: [...opp, { name: 'format', in: 'query', schema: { enum: ['md', 'json', 'html', 'pdf'] } }, { name: 'variant', in: 'query', schema: { enum: ['breve', 'detallada'] } }] }) },
    },
  }
}
