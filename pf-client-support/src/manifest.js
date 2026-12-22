// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, DRAFT_STATUS } from './agent.js'
import { AGENT_NAMES, AGENT_NOTES, ASSIGNABLE_AGENTS } from './integrations/agents.js'
import { CATEGORIES, CHANNELS, PRIORITIES, STATUSES } from './rules.js'

export function manifest(agent) {
  return {
    id: AGENT_ID,
    name: 'PF CLIENT SUPPORT',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    role: 'Atención al cliente de PF Digital: organiza consultas e incidencias, prepara borradores de respuesta y coordina a los responsables. NO envía respuestas: cada una la aprueba una persona con su clave y la envía ella misma.',
    mission: 'Registrar y clasificar consultas por cliente, proyecto, categoría y prioridad; consultar la documentación autorizada; detectar la información que falta; asignar al agente o persona responsable; preparar borradores claros sin inventar soluciones, plazos ni compromisos; medir tiempos; detectar consultas repetidas y proponer mejoras de documentación.',
    categories: CATEGORIES, priorities: PRIORITIES, statuses: STATUSES, channels: CHANNELS, draftStatuses: DRAFT_STATUS, agentStatuses: AGENT_STATUS,
    assignableAgents: ASSIGNABLE_AGENTS,
    worksWith: Object.entries(AGENT_NAMES).map(([id, name]) => ({ id, name, configured: agent.integrations?.configured(id) ?? false, note: AGENT_NOTES[id] })),
    workflow: [
      'JARVIS o una persona registra la consulta: POST /v1/tickets {clientId, projectId?, subject, message, channel}',
      'PF CLIENT SUPPORT oculta datos personales innecesarios, clasifica, detecta lo que falta y las consultas repetidas, y asigna al responsable del proyecto',
      'El responsable (agente vía JARVIS: GET /v1/assignments) confirma hechos con POST /v1/tickets/{id}/updates',
      'Se prepara el borrador (POST /v1/tickets/{id}/draft) con documentación autorizada y lo confirmado; opcionalmente PF EMAIL WRITER le da forma de correo (POST /v1/drafts/{id}/writer) y PF QUALITY lo revisa',
      'Una persona lo aprueba con su clave (POST /v1/drafts/{id}/approve), lo envía ella misma y registra el envío (POST /v1/drafts/{id}/sent)',
    ],
    capabilities: [
      { id: 'tickets', endpoint: 'POST /v1/tickets · GET /v1/tickets?client=&status=&priority=&open=1 · PATCH /v1/tickets/{id} · POST /v1/tickets/{id}/status|assign|messages|notes|updates' },
      { id: 'drafts', endpoint: 'POST /v1/tickets/{id}/draft · PATCH /v1/drafts/{id} · POST /v1/drafts/{id}/request-approval|writer|quality|approve|reject|discard|sent · GET /v1/outbox' },
      { id: 'docs', endpoint: 'POST /v1/docs · PATCH /v1/docs/{id} · POST /v1/docs/{id}/authorize {passphrase}' },
      { id: 'summary', endpoint: 'GET /v1/summary.txt · GET /v1/stats · GET /v1/doc-suggestions' },
      { id: 'status_events', description: 'Eventos para JARVIS HQ (agent_id, task_id, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', endpoint: 'GET /v1/export/all.json|tickets.json|tickets.csv|drafts.json · GET /v1/clients/{id}/export.json' },
    ],
    currentStatus: agent.currentStatus(),
    limits: {
      doesNot: ['Enviar respuestas o cualquier comunicación externa', 'Aprobar sus propios borradores', 'Inventar soluciones, causas, plazos, precios ni compromisos', 'Pedir contraseñas', 'Mezclar datos de distintos clientes', 'Usar documentación no autorizada', 'Contratar servicios ni gastar en IA sin presupuesto configurado'],
      privacy: 'Oculta emails, teléfonos, documentos, tarjetas, IBAN y contraseñas de los mensajes al guardarlos. Del cliente solo guarda el nombre del negocio y, opcional, el nombre de pila del contacto.',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
