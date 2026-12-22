// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_STATUS, AGENT_VERSION, TASK_TYPES } from './agent.js'
import { KNOWN_AGENTS } from './integrations/agents.js'
import { BASIS, ITEM_SECTIONS, SEVERITIES } from './results.js'
import { REPORT_TYPES, SECTIONS } from './templates.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (ref) => ({ required: true, content: json(typeof ref === 'string' ? { $ref: `#/components/schemas/${ref}` } : ref) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto (estado, versión, avisos sin revisar, informe no aprobado…)' }, 413: { description: 'Demasiado grande' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' }, 501: { description: 'Sin herramienta compatible (PDF)' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (pattern) => [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern } }]
const q = (...names) => names.map((n) => ({ name: n, in: 'query', schema: { type: 'string' } }))
const R = id('^rep_')
const P = id('^prj_')

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF REPORTS', version: AGENT_VERSION, description: 'Informes de PF Digital a partir de resultados de otros agentes. No publica ni envía: una persona aprueba cada versión y JARVIS recoge solo las aprobadas.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Result: {
          type: 'object', required: ['sourceAgent', 'kind', 'title', 'producedAt', 'sources'],
          properties: {
            sourceAgent: { enum: Object.keys(KNOWN_AGENTS) }, kind: { type: 'string', pattern: '^[a-z0-9][a-z0-9_.-]{1,59}$' }, externalRef: { type: 'string', description: 'Identificador del resultado en el agente de origen; una versión nueva con la misma referencia sustituye a la anterior' },
            project: { type: 'object', properties: { ref: { type: 'string' }, name: { type: 'string' }, pmRef: { type: 'string', description: 'Id del proyecto en PF PROJECT MANAGER, si se conoce' } } },
            title: { type: 'string' }, producedAt: { type: 'string', description: 'Fecha de origen del dato (ISO 8601)' }, period: { type: 'object', properties: { from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' } } },
            facts: { type: 'array', items: { type: 'object', required: ['key', 'basis'], properties: { key: { type: 'string' }, label: { type: 'string' }, value: { type: ['number', 'string', 'boolean', 'null'] }, unit: { type: 'string', description: 'EUR, EUR_cents, USD, %, /100, fecha…' }, basis: { enum: Object.keys(BASIS) }, at: { type: 'string' }, note: { type: 'string' } } } },
            items: { type: 'array', items: { type: 'object', required: ['section', 'text'], properties: { section: { enum: Object.keys(ITEM_SECTIONS) }, text: { type: 'string' }, at: { type: 'string' }, due: { type: 'string' }, severity: { enum: SEVERITIES }, owner: { type: 'string' }, basis: { enum: Object.keys(BASIS) } } } },
            tables: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, columns: { type: 'array', items: { type: 'string' } }, rows: { type: 'array', items: { type: 'array' } } } } },
            series: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, unit: { type: 'string' }, basis: { enum: Object.keys(BASIS) }, points: { type: 'array', items: { type: 'object', required: ['label', 'value'], properties: { label: { type: 'string' }, value: { type: 'number' } } } } } } },
            sources: { type: 'array', minItems: 1, items: { type: 'object', required: ['label'], properties: { label: { type: 'string' }, ref: { type: 'string' }, url: { type: 'string' }, at: { type: 'string' } } } },
            notes: { type: 'array', items: { type: 'string' } }, example: { type: 'boolean' },
          },
        },
        ReportRequest: { type: 'object', required: ['type'], properties: { type: { enum: Object.keys(REPORT_TYPES) }, project: { type: 'string', description: 'Obligatorio en informes de proyecto; opcional en diarios y semanales' }, date: { type: 'string', format: 'date' }, from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' }, templateId: { type: 'string' } } },
        Template: { type: 'object', required: ['name', 'type', 'title', 'sections'], properties: { name: { type: 'string' }, type: { enum: Object.keys(REPORT_TYPES) }, title: { type: 'string', description: 'Admite {fecha}, {desde}, {hasta}, {proyecto}' }, sections: { type: 'array', items: { enum: Object.keys(SECTIONS) } }, options: { type: 'object', properties: { expectedAgents: { type: 'array', items: { type: 'string' } }, keyFacts: { type: 'array', items: { type: 'string' } }, maxItems: { type: 'integer' }, charts: { type: 'boolean' } } } } },
        Approve: { type: 'object', required: ['passphrase', 'version'], properties: { passphrase: { type: 'string', description: 'Clave de la persona responsable (npm run autorizador)' }, version: { type: 'integer', description: 'Versión revisada: debe ser la actual' }, acknowledgeWarnings: { type: 'boolean', description: 'Obligatorio si hay contradicciones, huecos o datos desactualizados' }, note: { type: 'string' } } },
        Task: { type: 'object', required: ['type'], properties: { type: { enum: Object.keys(TASK_TYPES) }, task_id: { type: 'string', description: 'Id de JARVIS; se usa en los eventos' }, input: { $ref: '#/components/schemas/ReportRequest' } } },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'] }, status: { enum: Object.keys(AGENT_STATUS) }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: op('Manifiesto del agente', { security: [] }) },
      '/health': { get: op('Salud', { security: [] }) },
      '/v1/status': { get: op('Estado, catálogos, conexiones y resumen', { parameters: q('probe') }) },
      '/v1/status/events': { get: op('Eventos para JARVIS HQ', { parameters: q('since') }) },
      '/v1/status/stream': { get: { summary: 'Eventos en directo (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/agents': { get: op('Conexiones con otros agentes y últimas lecturas', { parameters: q('probe') }) },
      '/v1/results': { post: op('Recibir un resultado estructurado', { requestBody: body('Result'), responses: { 201: { description: 'Guardado' }, 200: { description: 'Sin cambios' }, ...errors } }), get: op('Resultados vigentes', { parameters: q('project', 'agent', 'unassigned', 'history') }) },
      '/v1/results/{id}': { get: op('Un resultado', { parameters: id('^res_') }) },
      '/v1/results/{id}/project': { post: op('Asignar (o quitar) el proyecto de un resultado', { parameters: id('^res_'), requestBody: body({ type: 'object', properties: { projectId: { type: ['string', 'null'] } } }) }) },
      '/v1/sync': { post: op('Leer ahora los resultados de los agentes configurados (solo GET)', { requestBody: body({ type: 'object', properties: { agents: { type: 'array', items: { type: 'string' } } } }) }) },
      '/v1/projects': { get: op('Proyectos unificados') },
      '/v1/projects/{id}': { get: op('Proyecto con sus resultados y comprobaciones', { parameters: P }), patch: op('Renombrar', { parameters: P, requestBody: body({ type: 'object', properties: { name: { type: 'string' } } }) }) },
      '/v1/projects/{id}/merge': { post: op('Unir con otro proyecto', { parameters: P, requestBody: body({ type: 'object', required: ['into'], properties: { into: { type: 'string' } } }) }) },
      '/v1/templates': { get: op('Plantillas'), post: op('Crear plantilla', { requestBody: body('Template') }) },
      '/v1/templates/{id}': { put: op('Modificar plantilla (sube su versión)', { parameters: id('^tpl_'), requestBody: body('Template') }) },
      '/v1/reports': { post: op('Generar (o regenerar) un informe en borrador', { requestBody: body('ReportRequest') }), get: op('Informes', { parameters: q('type', 'project', 'status', 'from', 'to', 'q') }) },
      '/v1/reports/{id}': { get: op('Informe (versión actual o ?version=)', { parameters: [...R, ...q('version')] }) },
      '/v1/reports/{id}/versions': { get: op('Versiones', { parameters: R }) },
      '/v1/reports/{id}/history': { get: op('Historial', { parameters: R }) },
      '/v1/reports/{id}/regenerate': { post: op('Regenerar con los datos actuales', { parameters: R }) },
      '/v1/reports/{id}/request-approval': { post: op('Pedir aprobación humana', { parameters: R }) },
      '/v1/reports/{id}/approve': { post: op('Aprobar una versión (persona con clave)', { parameters: R, requestBody: body('Approve') }) },
      '/v1/reports/{id}/reject': { post: op('Rechazar (persona con clave)', { parameters: R, requestBody: body({ type: 'object', required: ['passphrase'], properties: { passphrase: { type: 'string' }, note: { type: 'string' } } }) }) },
      '/v1/reports/{id}/archive': { post: op('Archivar', { parameters: R }) },
      '/v1/reports/{id}/export.{format}': { get: { summary: 'Exportar (los borradores salen marcados)', parameters: [...R, { name: 'format', in: 'path', required: true, schema: { enum: ['md', 'json', 'csv', 'html', 'pdf'] } }, ...q('version', 'inline')], responses: { 200: { description: 'Archivo' }, ...errors } } },
      '/v1/reports/{id}/deliverable': { get: { summary: 'Versión aprobada para entregar (409 si no hay aprobación)', parameters: [...R, ...q('format')], responses: { 200: { description: 'Archivo' }, ...errors } } },
      '/v1/tasks': { post: op('Encargo de JARVIS (asíncrono)', { requestBody: body('Task'), responses: { 202: { description: 'Aceptado' }, ...errors } }), get: op('Encargos') },
      '/v1/tasks/{id}': { get: op('Estado del encargo', { parameters: id('^task_') }) },
      '/v1/demo/load': { post: op('Cargar datos FICTICIOS de demostración') },
      '/v1/demo/clear': { post: op('Borrar los datos de demostración') },
      '/v1/logs': { get: op('Registro') },
      '/v1/export/reports.csv': { get: { summary: 'Lista de informes (CSV)', responses: { 200: { description: 'text/csv' } } } },
    },
  }
}
