// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_VERSION, PRIORITIES, TASK_STATUS } from './agent.js'
import { CAPABILITIES } from './catalog.js'
import { PROJECT_TYPES } from './planner.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (properties, required = []) => ({ required: true, content: json({ type: 'object', properties, required }) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto de estado o presupuesto' }, 413: { description: 'Demasiado grande' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (pattern) => ({ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern } })
const prj = [id('^prj_')]
const tsk = [id('^tsk_')]
const pass = { passphrase: { type: 'string' }, note: { type: 'string' } }
const q = (...names) => names.map((n) => ({ name: n, in: 'query', schema: { type: 'string' } }))

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF PROJECT MANAGER', version: AGENT_VERSION, description: 'Planificación y seguimiento de proyectos de PF Digital. JARVIS sigue siendo el coordinador principal.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        NewProject: { type: 'object', required: ['request'], properties: { request: { type: 'string', minLength: 10, maxLength: 8000 }, title: { type: 'string' }, type: { enum: Object.keys(PROJECT_TYPES) }, client: { type: 'string' }, deadline: { type: 'string', format: 'date' }, startDate: { type: 'string', format: 'date' }, budgetEur: { type: 'number' }, priority: { enum: PRIORITIES }, planner: { enum: ['plantilla', 'auto', 'modelo'] }, jarvisTaskId: { type: 'string' } } },
        Report: { type: 'object', required: ['status'], properties: { status: { enum: ['en_curso', 'completada', 'fallida', 'bloqueada'] }, progress: { type: 'integer' }, result: {}, files: { type: 'object', additionalProperties: { type: 'string' } }, artifacts: { type: 'object' }, note: { type: 'string' }, actualHours: { type: 'number' }, actualCostEur: { type: 'number' }, requirements: { type: 'array', items: { type: 'string' } }, decision: { enum: ['APPROVED', 'APPROVED_WITH_NOTES', 'NEEDS_REVISION', 'REJECTED', 'INSUFFICIENT_EVIDENCE'], description: 'Solo en la tarea de revisión, si PF QUALITY no está conectado' }, corrections: { type: 'array' } } },
        NewTask: { type: 'object', required: ['title', 'capability', 'hours'], properties: { key: { type: 'string', pattern: '^[a-z][a-z0-9_]{1,30}$' }, title: { type: 'string' }, capability: { enum: Object.keys(CAPABILITIES) }, hours: { type: 'number' }, deps: { type: 'array', items: { type: 'string' } }, agent: { type: 'string' }, requiresAuth: { enum: ['gasto', 'publicacion', 'externa'] }, workType: { type: 'string' }, externalCostKey: { type: 'string' } } },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'], description: 'Id del proyecto' }, status: { enum: ['disponible', 'planificando', 'supervisando', 'esperando', 'completado', 'error'] }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
        TaskStatus: { enum: Object.keys(TASK_STATUS) },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Estado'), security: [] } },
      '/v1/status': { get: op('Estado, configuración, modelos e integraciones', { parameters: [{ name: 'probe', in: 'query', schema: { enum: ['1'] } }] }) },
      '/v1/status/events': { get: op('Eventos de estado para JARVIS HQ', { parameters: [{ name: 'since', in: 'query', schema: { type: 'integer' } }] }) },
      '/v1/status/stream': { get: { summary: 'Eventos en tiempo real (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/models': { get: op('Modelos, presupuesto y consumo') },
      '/v1/agents': { get: op('Agentes, capacidades y carga') },
      '/v1/projects': { get: op('Proyectos', { parameters: q('status', 'health', 'q') }), post: { ...op('Crear un proyecto a partir de un encargo'), requestBody: { required: true, content: json({ $ref: '#/components/schemas/NewProject' }) }, responses: { 201: { description: 'Creado' }, ...errors } } },
      '/v1/projects/{id}': { get: op('Ficha completa del proyecto', { parameters: prj }) },
      '/v1/projects/{id}/report': { get: op('Informe del proyecto para JARVIS', { parameters: prj }) },
      '/v1/projects/{id}/decisions': { post: op('Registrar una decisión', { parameters: prj, requestBody: body({ title: { type: 'string' }, detail: { type: 'string' } }, ['title']) }) },
      '/v1/projects/{id}/scope': { post: op('Cambio de alcance (con impacto en horas, coste y fechas)', { parameters: prj, requestBody: body({ add: { type: 'array', items: { $ref: '#/components/schemas/NewTask' } }, remove: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' } }, ['reason']) }) },
      '/v1/projects/{id}/budget': { post: op('Fijar el presupuesto máximo (clave)', { parameters: prj, requestBody: body({ amountEur: { type: 'number' }, reason: { type: 'string' }, ...pass }, ['amountEur', 'passphrase']) }) },
      '/v1/projects/{id}/close': { post: op('Cerrar o cancelar el proyecto (clave)', { parameters: prj, requestBody: body({ action: { enum: ['completar', 'cancelar'] }, ...pass }, ['action', 'passphrase']) }) },
      '/v1/tasks': { get: op('Tareas', { parameters: q('project', 'agent', 'status', 'open') }) },
      '/v1/tasks/{id}': { get: op('Una tarea', { parameters: tsk }) },
      '/v1/tasks/{id}/report': { post: op('Informe de avance del agente (o de JARVIS)', { parameters: tsk, requestBody: { required: true, content: json({ $ref: '#/components/schemas/Report' }) } }) },
      '/v1/tasks/{id}/retry': { post: op('Reintentar (bloqueada) o conceder otro intento (fallida, clave)', { parameters: tsk, requestBody: body(pass) }) },
      '/v1/tasks/{id}/reassign': { post: op('Reasignar a otro agente', { parameters: tsk, requestBody: body({ agent: { type: 'string' }, reason: { type: 'string' } }, ['agent']) }) },
      '/v1/tasks/{id}/update': { post: op('Cambiar prioridad o estimación', { parameters: tsk, requestBody: body({ priority: { enum: PRIORITIES }, hours: { type: 'number' } }) }) },
      '/v1/assignments': { get: op('Tareas listas para repartir (para JARVIS)', { parameters: q('agent') }) },
      '/v1/calendar': { get: op('Calendario', { parameters: q('from', 'to') }) },
      '/v1/authorizations': { get: op('Autorizaciones', { parameters: q('status') }) },
      '/v1/authorizations/{id}/approve': { post: op('Autorizar (clave)', { parameters: [id('^aut_')], requestBody: body(pass, ['passphrase']) }) },
      '/v1/authorizations/{id}/reject': { post: op('Rechazar (clave)', { parameters: [id('^aut_')], requestBody: body(pass, ['passphrase']) }) },
      '/v1/stats': { get: op('Estadísticas') },
      '/v1/export/projects.json': { get: op('Exportar proyectos (JSON)') },
      '/v1/export/projects.csv': { get: { summary: 'Exportar proyectos (CSV)', responses: { 200: { description: 'text/csv' } } } },
      '/v1/export/tasks.csv': { get: { summary: 'Exportar tareas (CSV)', responses: { 200: { description: 'text/csv' } } } },
      '/v1/demo/load': { post: op('Cargar proyectos de demostración [DEMO]') },
      '/v1/logs': { get: op('Registro técnico') },
    },
  }
}
