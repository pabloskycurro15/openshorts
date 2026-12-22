// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_VERSION, DRAFT_STATUS, TASK_STATUS } from './agent.js'
import { TEMPLATE_LANGS } from './compose.js'

export function manifest(agent) {
  const { agency, error } = agent.agencySource()
  return {
    id: AGENT_ID,
    name: 'PF EMAIL WRITER',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    mission: 'Redactar correos personalizados (asunto y cuerpo) a partir de las fichas de PF CONTACT RESEARCHER y de los servicios de PF Digital, para que una persona los revise y apruebe. En modo soporte, dar forma de correo a las respuestas que prepara PF CLIENT SUPPORT.',
    capabilities: [
      { id: 'receive_businesses', description: 'Recibir fichas de PF CONTACT RESEARCHER o negocios manuales', endpoint: 'POST /v1/businesses/import' },
      { id: 'write_drafts', description: 'Redactar borradores de uno o muchos negocios en segundo plano', endpoint: 'POST /v1/tasks' },
      { id: 'review', description: 'Editar (cada cambio crea una versión), pasar a revisión, aprobar una versión exacta o descartar', endpoint: 'PATCH /v1/drafts/{id} · POST /v1/drafts/{id}/submit|approve|discard|reopen' },
      { id: 'export', description: 'Borradores en JSON, con hash de la versión aprobada', endpoint: 'GET /v1/drafts/export · GET /v1/tasks/{id}/results' },
      { id: 'support_email', description: 'Modo soporte para PF CLIENT SUPPORT: convierte su borrador de respuesta en un correo (asunto «Re: …» y firma de la agencia), con plantilla o modelo, sin añadir compromisos. Sin destinatario y sin aprobación aquí', endpoint: 'POST /v1/support/emails · GET /v1/support/emails?ref= · GET /v1/support/emails/{id}' },
      { id: 'models', description: 'Asignar modelos de IA (cualquier proveedor detrás de un endpoint HTTP)', endpoint: 'GET /v1/models · PUT /v1/models/{id} · PUT /v1/models/default' },
    ],
    draftStatuses: DRAFT_STATUS,
    taskStatuses: TASK_STATUS,
    languages: { templates: TEMPLATE_LANGS, withModel: 'cualquiera que soporte el modelo' },
    services: agency ? agency.services.map((s) => ({ id: s.id, name: s.name, priceConfigured: Boolean(s.price) })) : [],
    agencyConfigured: Boolean(agency),
    agencyError: error,
    models: agent.listModels().map((m) => ({ id: m.id, label: m.label, default: m.default })),
    limits: {
      doesNot: ['Enviar correos', 'Realizar llamadas', 'Buscar contactos privados', 'Modificar CITYPULSE', 'Contratar servicios de pago sin autorización'],
      approval: 'Cada aprobación queda ligada a una versión y a su hash. Cualquier cambio de texto o destinatario anula la aprobación y vuelve a revisión.',
      sending: 'Solo se deben enviar borradores con readyToSend = true y comprobando que el hash coincide con recipient, subject y body.',
      support: 'Los correos de soporte no tienen destinatario, se aprueban en PF CLIENT SUPPORT y los envía una persona. No aparecen en /v1/drafts/export: PF EMAIL SENDER no los ve. No llevan «Publi:» ni baja porque no son publicidad, y por eso no pueden ofrecer servicios.',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN> (obligatorio si el agente no escucha solo en local)',
    openapi: '/openapi.json',
  }
}
