// Descripción del agente para JARVIS (GET /agent). Es el «contrato» que JARVIS podrá leer
// para saber qué hace este agente, qué acepta y qué devuelve.
import { AGENT_ID, AGENT_VERSION } from './research.js'
import { TASK_STATUS } from './agent.js'
import { FIELDS, FIELD_STATUS, FIELD_LABEL } from './verify.js'

export function manifest(agent) {
  return {
    id: AGENT_ID,
    name: 'PF CONTACT RESEARCHER',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    mission: 'Investigar los datos comerciales públicos de negocios recibidos de CITYPULSE (o importados) y entregar una ficha verificada por negocio, con fuentes y fecha de consulta.',
    capabilities: [
      { id: 'import_businesses', description: 'Recibir negocios desde CITYPULSE (API v1 /v1/prospects), CSV o JSON', endpoint: 'POST /v1/businesses/import' },
      { id: 'research_contacts', description: 'Investigar un lote de negocios (uno o cientos) en segundo plano', endpoint: 'POST /v1/tasks' },
      { id: 'task_control', description: 'Consultar progreso, pausar, reanudar y reintentar solo los fallidos', endpoint: 'GET /v1/tasks/{id} · POST /v1/tasks/{id}/pause|resume|retry' },
      { id: 'results', description: 'Fichas en JSON o CSV', endpoint: 'GET /v1/tasks/{id}/results · GET /v1/tasks/{id}/results.csv · GET /v1/fichas' },
      { id: 'forget_business', description: 'Borrar todo lo guardado de un negocio y no volver a investigarlo (derecho de supresión)', endpoint: 'DELETE /v1/businesses/{id}' },
    ],
    openapi: '/openapi.json',
    fields: FIELDS.map(([key, , label]) => ({ key, label })),
    fieldStatuses: FIELD_STATUS.map((s) => ({ code: s, label: FIELD_LABEL[s] })),
    taskStatuses: TASK_STATUS,
    sources: agent.sourcesStatus(),
    limits: {
      doesNot: [
        'Enviar emails', 'Realizar llamadas', 'Enviar mensajes comerciales', 'Crear propuestas comerciales', 'Crear páginas web',
        'Modificar CITYPULSE', 'Modificar PF Business', 'Buscar datos privados de personas', 'Contratar servicios de pago sin autorización',
      ],
      maxBusinessesPerTask: 500,
      apiRateLimitPerMinute: agent.config.apiRateLimit,
      retention: agent.config.retention,
      privacy: 'Solo datos comerciales publicados por el propio negocio o por fuentes públicas. Los correos que parecen personales se descartan sin guardarse.',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN> (obligatorio si el agente no escucha solo en local)',
  }
}
