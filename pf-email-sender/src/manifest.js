// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_VERSION, CONSENT_TYPES, SEND_STATUS } from './agent.js'

export function manifest(agent) {
  const acc = agent.account()
  return {
    id: AGENT_ID,
    name: 'PF EMAIL SENDER',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    mission: 'Enviar correos redactados por PF EMAIL WRITER y aprobados expresamente por el usuario y por un adulto responsable, comprobando antes destinatario, contenido, permiso, bajas, duplicados y cuenta.',
    capabilities: [
      { id: 'prepare_sends', description: 'Preparar solicitudes de envío a partir de borradores aprobados (quedan pendientes de aprobación humana)', endpoint: 'POST /v1/tasks {type: preparar_envios, drafts}' },
      { id: 'status', description: 'Consultar el estado y el resultado de cada envío', endpoint: 'GET /v1/sends/{id} · GET /v1/tasks/{id}' },
      { id: 'suppress', description: 'Registrar una baja (siempre permitido)', endpoint: 'POST /v1/suppressions' },
      { id: 'history', description: 'Historial en JSON o CSV', endpoint: 'GET /v1/history.json · GET /v1/history.csv' },
    ],
    humanOnly: [
      'Aprobar un envío (POST /v1/sends/{id}/approve) exige la clave personal del usuario y, aparte, la del adulto responsable. El token de la API no basta.',
      'Registrar un permiso exige la clave del usuario. Autorizar la cuenta o quitar una baja exige las dos.',
      'Los aprobadores solo se configuran en la consola del servidor.',
    ],
    sendStatuses: SEND_STATUS,
    consentTypes: CONSENT_TYPES,
    account: { provider: acc.provider, simulated: acc.simulated, ready: acc.ready, authorized: acc.authorized },
    limits: {
      doesNot: ['Buscar destinatarios', 'Redactar o modificar mensajes', 'Enviar publicidad sin permiso registrado', 'Enviar a listas sin revisión individual', 'Reintentar envíos inciertos sin comprobarlos', 'Contratar servicios de pago sin autorización'],
      maxRealSendsPerDay: agent.config.maxPerDay,
      meaningOfSent: '«enviado» = aceptado por el proveedor. No significa entregado ni leído.',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
