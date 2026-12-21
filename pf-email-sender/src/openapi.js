// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_VERSION, CONSENT_TYPES, SEND_STATUS } from './agent.js'

const json = (schema) => ({ 'application/json': { schema } })
const ok = (description, schema = { type: 'object' }) => ({ description, content: json(schema) })
const body = (properties, required = []) => ({ required: true, content: json({ type: 'object', properties, required }) })
const sendId = { name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^send_' } }
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave de aprobador incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Estado no permite la acción (incluye motivos de bloqueo)' }, 429: { description: 'Límite de peticiones o aprobador bloqueado' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: ok('Correcto'), ...errors }, ...extra })
const passBoth = { passUsuario: { type: 'string' }, passAdulto: { type: 'string' } }

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF EMAIL SENDER', version: AGENT_VERSION, description: 'Envía correos de PF EMAIL WRITER solo con la aprobación expresa del usuario y de un adulto responsable. El token de la API NO permite aprobar.' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } }, schemas: { SendStatus: { type: 'string', enum: SEND_STATUS }, ConsentType: { type: 'string', enum: Object.keys(CONSENT_TYPES) } } },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Estado'), security: [] } },
      '/v1/tasks': { post: op('Tarea preparar_envios (solo prepara; nunca envía ni aprueba)', { requestBody: body({ type: { const: 'preparar_envios' }, drafts: { type: 'array', items: { type: 'object' } }, requestedBy: { type: 'string' } }, ['drafts']) }) },
      '/v1/tasks/{id}': { get: op('Resultado de una tarea', { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }) },
      '/v1/sends': {
        get: op('Lista de envíos', { parameters: [{ name: 'status', in: 'query', schema: { type: 'string', description: 'Estados separados por comas' } }] }),
        post: op('Preparar un envío a partir de un borrador aprobado del Writer', { requestBody: body({ draft: { type: 'object' } }, ['draft']) }),
      },
      '/v1/sends/import': { post: op('Importar borradores aprobados', { requestBody: body({ source: { enum: ['writer', 'json', 'ejemplos'] }, drafts: { type: 'array' } }, ['source']) }) },
      '/v1/sends/{id}': { get: op('Detalle: destinatario, asunto, mensaje completo, permiso, aprobaciones, motivos', { parameters: [sendId] }) },
      '/v1/sends/{id}/approve': { post: op('Aprobación de UNA persona con su clave personal (uso humano, desde la interfaz)', { parameters: [sendId], requestBody: body({ role: { enum: ['usuario', 'adulto'] }, passphrase: { type: 'string' }, sendHash: { type: 'string' } }, ['role', 'passphrase', 'sendHash']) }) },
      '/v1/sends/{id}/cancel-approvals': { post: op('Retirar aprobaciones', { parameters: [sendId] }) },
      '/v1/sends/{id}/send': { post: op('Enviar (solo si está «aprobado» y pasa todas las comprobaciones de nuevo)', { parameters: [sendId] }) },
      '/v1/sends/{id}/verify': { post: op('Comprobar un envío de resultado incierto (no reenvía)', { parameters: [sendId] }) },
      '/v1/sends/{id}/retry': { post: op('Volver a preparar tras un rechazo (exige aprobar otra vez)', { parameters: [sendId] }) },
      '/v1/sends/{id}/refresh': { post: op('Consultar el último evento en el proveedor (no significa leído)', { parameters: [sendId] }) },
      '/v1/history.json': { get: op('Historial JSON (sin cuerpo del mensaje)') },
      '/v1/history.csv': { get: { summary: 'Historial CSV (sin cuerpo del mensaje)', responses: { 200: { description: 'CSV', content: { 'text/csv': { schema: { type: 'string' } } } } } } },
      '/v1/events': { get: op('Registro de actividad') },
      '/v1/account': { get: op('Cuenta de envío, aprobadores y límites') },
      '/v1/account/authorize': { post: op('Autorizar la cuenta (claves de las dos personas)', { requestBody: body(passBoth, ['passUsuario', 'passAdulto']) }) },
      '/v1/account/revoke': { post: op('Retirar la autorización de la cuenta') },
      '/v1/approvers': { get: op('Aprobadores configurados (solo nombres; se configuran en la consola)') },
      '/v1/consents': {
        get: op('Permisos registrados'),
        post: op('Registrar la constancia de un permiso (clave del usuario)', { requestBody: body({ email: { type: 'string' }, businessId: { type: 'string' }, type: { $ref: '#/components/schemas/ConsentType' }, evidence: { type: 'string' }, obtainedAt: { type: 'string', format: 'date-time' }, passphrase: { type: 'string' } }, ['email', 'type', 'evidence', 'obtainedAt', 'passphrase']) }),
      },
      '/v1/consents/{id}/withdraw': { post: op('Retirar un permiso', { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }) },
      '/v1/suppressions': { get: op('Número de bajas'), post: op('Registrar una baja (cualquiera puede)', { requestBody: body({ email: { type: 'string' }, reason: { type: 'string' } }, ['email']) }) },
      '/v1/suppressions/remove': { post: op('Quitar una baja (claves de las dos personas)', { requestBody: body({ email: { type: 'string' }, ...passBoth }, ['email', 'passUsuario', 'passAdulto']) }) },
    },
  }
}
