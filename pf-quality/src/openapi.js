// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_VERSION } from './agent.js'
import { FORMATS, WORK_TYPES } from './content.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (properties, required = []) => ({ required: true, content: json({ type: 'object', properties, required }) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto de estado (p. ej. límite de rondas)' }, 413: { description: 'Demasiado grande' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (name, pattern) => ({ name, in: 'path', required: true, schema: { type: 'string', pattern } })
const rev = [id('id', '^rev_')]

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF QUALITY', version: AGENT_VERSION, description: 'Control de calidad de JARVIS. Revisa, puntúa y decide; nunca modifica el trabajo ni ejecuta acciones externas.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Submission: {
          type: 'object',
          properties: {
            chainId: { type: 'string', description: 'Para una versión corregida de un trabajo ya revisado' },
            sourceAgent: { type: 'string', example: 'pf-commerce' },
            sourceTaskId: { type: 'string', description: 'Si no se envía result, PF QUALITY lo pide al agente de origen' },
            workType: { enum: Object.keys(WORK_TYPES) },
            project: { type: 'string' },
            title: { type: 'string' },
            request: { oneOf: [{ type: 'string' }, { type: 'object', properties: { text: { type: 'string' }, requirements: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'object', properties: { text: { type: 'string' }, essential: { type: 'boolean' } } }] } }, constraints: { type: 'array', items: { type: 'string' } }, format: { enum: FORMATS }, demo: { type: 'boolean' } } }] },
            result: { description: 'Texto, HTML o JSON del trabajo' },
            files: { type: 'object', additionalProperties: { type: 'string' }, description: 'ruta → contenido (webs y apps)' },
            artifacts: { type: 'object', properties: { tests: { type: 'object', properties: { passed: { type: 'integer' }, failed: { type: 'integer' }, command: { type: 'string' }, failures: { type: 'array' } } } } },
            meta: { type: 'object', properties: { businessName: { type: 'string' } } },
            depth: { enum: ['basica', 'estandar', 'profunda'] },
          },
        },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'] }, status: { enum: ['disponible', 'recibiendo', 'revisando', 'esperando_correcciones', 'completado', 'error'] }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Estado'), security: [] } },
      '/v1/status': { get: op('Estado, configuración, modelos e integraciones', { parameters: [{ name: 'probe', in: 'query', schema: { enum: ['1'] } }] }) },
      '/v1/status/events': { get: op('Eventos de estado para JARVIS HQ', { parameters: [{ name: 'since', in: 'query', schema: { type: 'integer' } }] }) },
      '/v1/status/stream': { get: { summary: 'Eventos de estado en tiempo real (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/models': { get: op('Modelos, presupuesto y consumo') },
      '/v1/reviews': {
        get: op('Revisiones', { parameters: ['agent', 'project', 'status', 'decision', 'chainStatus', 'q'].map((n) => ({ name: n, in: 'query', schema: { type: 'string' } })) }),
        post: { ...op('Enviar un trabajo (o una versión corregida) a revisión'), requestBody: { required: true, content: json({ $ref: '#/components/schemas/Submission' }) }, responses: { 202: { description: 'Recibido' }, ...errors } },
      },
      '/v1/reviews/{id}': { get: op('Ficha completa de la revisión', { parameters: rev }) },
      '/v1/reviews/{id}/report': { get: op('Informe estructurado (JSON)', { parameters: rev }) },
      '/v1/reviews/{id}/report.txt': { get: { summary: 'Informe legible', parameters: rev, responses: { 200: { description: 'text/plain' } } } },
      '/v1/reviews/{id}/corrections': { get: op('Correcciones por agente responsable', { parameters: rev }) },
      '/v1/reviews/{id}/retry': { post: op('Repetir una revisión que terminó con error', { parameters: rev }) },
      '/v1/chains': { get: op('Trabajos con todas sus versiones') },
      '/v1/chains/{id}': { get: op('Un trabajo y sus versiones', { parameters: [id('id', '^chn_')] }) },
      '/v1/chains/{id}/decision': { post: op('Decisión humana (ronda extra, aceptar o cerrar)', { parameters: [id('id', '^chn_')], requestBody: body({ action: { enum: ['ronda_extra', 'aceptar', 'cerrar'] }, passphrase: { type: 'string' }, note: { type: 'string' } }, ['action', 'passphrase']) }) },
      '/v1/stats': { get: op('Estadísticas') },
      '/v1/export/reviews.json': { get: op('Exportar informes en JSON') },
      '/v1/export/reviews.csv': { get: { summary: 'Exportar en CSV', responses: { 200: { description: 'CSV' } } } },
      '/v1/demo/load': { post: op('Cargar los ejemplos FICTICIOS A–E') },
      '/v1/logs': { get: op('Registro de tareas y errores') },
    },
  }
}
