// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_STATUS, AGENT_VERSION } from './agent.js'
import { CATEGORIES, CHANNELS, PRIORITIES, STATUSES } from './rules.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (ref) => ({ required: true, content: json(typeof ref === 'string' ? { $ref: `#/components/schemas/${ref}` } : ref) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto (estado, versión, compromisos sin confirmar…)' }, 413: { description: 'Demasiado grande' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' }, 502: { description: 'Otro agente no responde' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (pattern) => [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern } }]
const q = (...names) => names.map((n) => ({ name: n, in: 'query', schema: { type: 'string' } }))
const file = (s, type) => ({ get: { summary: s, responses: { 200: { description: type } } } })
const pass = { type: 'object', required: ['passphrase'], properties: { passphrase: { type: 'string', description: 'Clave de la persona responsable (npm run autorizador)' } } }
const T = id('^tkt_')
const D = id('^drf_')

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF CLIENT SUPPORT', version: AGENT_VERSION, description: 'Atención al cliente de PF Digital. Prepara borradores; no envía nada: aprueba y envía una persona.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Ticket: { type: 'object', required: ['clientId', 'subject', 'message'], properties: { clientId: { type: 'string' }, projectId: { type: 'string', description: 'Debe pertenecer al cliente' }, subject: { type: 'string', minLength: 3 }, message: { type: 'string', description: 'Los datos personales se ocultan al guardar' }, channel: { enum: Object.keys(CHANNELS) }, category: { enum: Object.keys(CATEGORIES), description: 'Opcional: si falta, se clasifica con reglas' }, priority: { enum: Object.keys(PRIORITIES) }, assignee: { type: 'string' }, assigneeType: { enum: ['agente', 'persona'] } } },
        Update: { type: 'object', required: ['text'], properties: { text: { type: 'string', description: 'Hecho comprobado por el responsable' }, author: { type: 'string' }, shareable: { type: 'boolean', default: true, description: 'false = informe interno, no se usa en la respuesta' } } },
        Approve: { type: 'object', required: ['passphrase'], properties: { passphrase: { type: 'string' }, hash: { type: 'string', description: 'Hash del texto revisado (evita aprobar una versión distinta)' }, confirmCommitments: { type: 'boolean', description: 'La persona asume expresamente plazos o compromisos que no están en las fuentes' }, note: { type: 'string' } } },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'] }, status: { enum: Object.keys(AGENT_STATUS) }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Salud'), security: [] } },
      '/v1/status': { get: op('Estado, catálogos, integraciones y modelos', { parameters: q('probe') }) },
      '/v1/status/events': { get: op('Eventos para JARVIS HQ', { parameters: q('since') }) },
      '/v1/status/stream': { get: { summary: 'Eventos en tiempo real (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/stats': { get: op('Cifras: abiertas, prioridades, tiempos de respuesta y resolución') },
      '/v1/summary.txt': file('Resumen en texto para la persona', 'text/plain'),
      '/v1/doc-suggestions': { get: op('Temas repetidos y mejoras de documentación propuestas') },
      '/v1/clients': { get: op('Clientes'), post: op('Nuevo cliente (solo nombre del negocio y, opcional, nombre de pila del contacto)', { requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string' }, sector: { type: 'string' }, contactName: { type: 'string' }, notes: { type: 'string' } } }) }) },
      '/v1/clients/{id}': { get: op('Cliente', { parameters: id('^cli_') }), patch: op('Cambiar cliente', { parameters: id('^cli_'), requestBody: body({ type: 'object' }) }) },
      '/v1/clients/{id}/export.json': file('Todos los datos de un solo cliente', 'application/json'),
      '/v1/projects': { get: op('Proyectos', { parameters: q('client') }), post: op('Nuevo proyecto', { requestBody: body({ type: 'object', required: ['clientId', 'name'], properties: { clientId: { type: 'string' }, name: { type: 'string' }, responsibleType: { enum: ['agente', 'persona'] }, responsible: { type: 'string' } } }) }) },
      '/v1/projects/import-pm': { post: op('Importar proyectos de PF PROJECT MANAGER') },
      '/v1/projects/{id}': { patch: op('Cambiar proyecto o responsable', { parameters: id('^prj_'), requestBody: body({ type: 'object' }) }) },
      '/v1/docs': { get: op('Documentación', { parameters: q('client', 'project', 'authorized') }), post: op('Añadir documento (queda sin autorizar)', { requestBody: body({ type: 'object', required: ['title', 'body'], properties: { title: { type: 'string' }, body: { type: 'string' }, clientId: { type: 'string' }, projectId: { type: 'string' } } }) }) },
      '/v1/docs/{id}': { get: op('Documento', { parameters: id('^doc_') }), patch: op('Cambiar documento (retira la autorización)', { parameters: id('^doc_'), requestBody: body({ type: 'object' }) }) },
      '/v1/docs/{id}/authorize': { post: op('Autorizar (o retirar con authorize:false) con la clave', { parameters: id('^doc_'), requestBody: body(pass) }) },
      '/v1/tickets': { get: op('Consultas', { parameters: q('client', 'status', 'priority', 'category', 'assignee', 'q', 'open') }), post: op('Registrar consulta', { requestBody: body('Ticket') }) },
      '/v1/tickets/{id}': { get: op('Consulta con mensajes, borradores e historial', { parameters: T }), patch: op('Cambiar categoría, prioridad, proyecto o asunto', { parameters: T, requestBody: body({ type: 'object', properties: { category: { type: 'string' }, priority: { type: 'string' }, projectId: { type: 'string' }, subject: { type: 'string' }, version: { type: 'integer' } } }) }) },
      '/v1/tickets/{id}/status': { post: op(`Cambiar estado (${Object.keys(STATUSES).join(', ')}); resolver exige resolution y reabrir, reason`, { parameters: T, requestBody: body({ type: 'object', required: ['status'] }) }) },
      '/v1/tickets/{id}/assign': { post: op('Asignar a un agente o persona', { parameters: T, requestBody: body({ type: 'object', properties: { assignee: { type: 'string' }, assigneeType: { enum: ['agente', 'persona'] }, note: { type: 'string' } } }) }) },
      '/v1/tickets/{id}/messages': { post: op('Añadir respuesta del cliente', { parameters: T, requestBody: body({ type: 'object', required: ['message'] }) }) },
      '/v1/tickets/{id}/notes': { post: op('Nota interna', { parameters: T, requestBody: body({ type: 'object', required: ['note'] }) }) },
      '/v1/tickets/{id}/updates': { post: op('Lo que confirma el responsable (única fuente para soluciones y plazos)', { parameters: T, requestBody: body('Update') }) },
      '/v1/tickets/{id}/draft': { post: op('Preparar borrador (plantilla o modelo con controles)', { parameters: T, requestBody: body({ type: 'object', properties: { useModel: { type: 'boolean' } } }) }) },
      '/v1/assignments': { get: op('Consultas asignadas a agentes o personas (para JARVIS)', { parameters: q('assignee') }) },
      '/v1/drafts': { get: op('Borradores', { parameters: q('status', 'client') }) },
      '/v1/outbox': { get: op('Respuestas aprobadas que una persona tiene que enviar') },
      '/v1/drafts/{id}': { get: op('Borrador con versiones', { parameters: D }), patch: op('Editar borrador (anula una aprobación previa)', { parameters: D, requestBody: body({ type: 'object', required: ['body'], properties: { body: { type: 'string' }, reason: { type: 'string' }, version: { type: 'integer' } } }) }) },
      '/v1/drafts/{id}/request-approval': { post: op('Pedir aprobación humana', { parameters: D }) },
      '/v1/drafts/{id}/writer': { post: op('Dar forma de correo con PF EMAIL WRITER (modo soporte): asunto «Re: …» y firma; entra como versión nueva y anula una aprobación previa', { parameters: D, requestBody: body({ type: 'object', properties: { useModel: { type: 'boolean', description: 'Que el Writer reescriba con su modelo (si lo tiene); si añade compromisos, se descarta' } } }) }) },
      '/v1/drafts/{id}/quality': { post: op('Enviar a PF QUALITY (opcional)', { parameters: D }) },
      '/v1/drafts/{id}/approve': { post: op('Aprobar con la clave (no envía nada)', { parameters: D, requestBody: body('Approve') }) },
      '/v1/drafts/{id}/reject': { post: op('Rechazar con la clave y una nota', { parameters: D, requestBody: body({ ...pass, required: ['passphrase', 'note'], properties: { ...pass.properties, note: { type: 'string' } } }) }) },
      '/v1/drafts/{id}/discard': { post: op('Descartar', { parameters: D }) },
      '/v1/drafts/{id}/sent': { post: op('Registrar que una persona envió la respuesta aprobada', { parameters: D, requestBody: body({ type: 'object', properties: { sentBy: { type: 'string' }, channel: { type: 'string' } } }) }) },
      '/v1/models': { get: op('Modelos de IA, presupuesto y consumo') },
      '/v1/export/all.json': file('Todo', 'application/json'),
      '/v1/export/tickets.json': file('Consultas', 'application/json'),
      '/v1/export/tickets.csv': file('Consultas', 'text/csv (separador ;, BOM UTF-8)'),
      '/v1/export/drafts.json': file('Borradores', 'application/json'),
      '/v1/demo/load': { post: op('Cargar datos FICTICIOS [DEMO]') },
      '/v1/logs': { get: op('Registro') },
    },
  }
}
