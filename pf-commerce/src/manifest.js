// Descripción del agente para JARVIS (GET /agent).
import { ACTION_TYPES, AGENT_ID, AGENT_STATUS, AGENT_VERSION, OPP_STATUS, STEPS } from './agent.js'
import { SERVICES } from './catalog.js'
import { PROPOSAL_STATUS } from './pfproposals.js'

export function manifest(agent) {
  return {
    id: AGENT_ID,
    name: 'PF COMMERCE',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    mission: 'Departamento comercial de PF Digital: encontrar oportunidades de negocio, calificarlas con una puntuación explicada, recomendar el servicio adecuado, preparar propuestas y llevar el seguimiento comercial.',
    services: Object.entries(SERVICES).map(([id, s]) => ({ id, name: s.name })),
    capabilities: [
      { id: 'commercial_task', description: 'Encargo en lenguaje natural o estructurado («Busca 20 peluquerías de Nerja que puedan necesitar una web») o con fichas ya investigadas', endpoint: 'POST /v1/tasks {request, fichas?}', result: 'GET /v1/tasks/{id}/report' },
      { id: 'opportunities', description: 'Oportunidades con puntuación 0–100, motivos (hecho / estimación / hipótesis) y servicio recomendado', endpoint: 'GET /v1/opportunities · GET /v1/opportunities/{id}' },
      { id: 'proposals', description: 'Propuesta personalizada, argumentos, objeciones, guion de llamada y presupuesto orientativo configurable', endpoint: 'POST /v1/opportunities/{id}/proposals' },
      { id: 'follow_up', description: 'Estados, notas y próximos pasos', endpoint: 'POST /v1/opportunities/{id}/status|notes · PUT /v1/opportunities/{id}/next-step' },
      { id: 'request_action', description: 'Pedir una acción externa (llamada, correo, propuesta, automatización): queda pendiente de autorización humana', endpoint: 'POST /v1/opportunities/{id}/actions' },
      { id: 'daily_summary', description: 'Resumen diario de oportunidades', endpoint: 'GET /v1/summary/daily' },
      { id: 'status_events', description: 'Eventos de estado para JARVIS HQ (agent_id, task_id, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', description: 'Oportunidades en JSON o CSV', endpoint: 'GET /v1/export/opportunities.json|csv' },
      { id: 'formal_proposal', module: 'PF PROPOSALS', description: 'Propuesta formal de una oportunidad cualificada: necesidades verificadas, servicios y alcance, entregables, plazos y revisiones, presupuesto orientativo con tarifas configurables, versiones breve y detallada, revisión de PF QUALITY y aprobación humana', endpoint: 'POST /v1/tasks {type:"preparar_propuesta", opportunityId, taskId?} · POST /v1/opportunities/{id}/proposal', result: 'GET /v1/opportunities/{id}/proposal · /proposal/deliverable?format=md|json|html|pdf (solo aprobada)' },
    ],
    taskSteps: STEPS.map(([key, label]) => ({ key, label })),
    opportunityStatuses: OPP_STATUS,
    agentStatuses: AGENT_STATUS,
    actionTypes: ACTION_TYPES,
    proposalStatuses: Object.keys(PROPOSAL_STATUS),
    humanOnly: ['Autorizar acciones externas: exige la clave personal del autorizador (POST /v1/actions/{id}/authorize). El token de la API no basta.', 'Configurar el autorizador: solo en la consola del servidor (npm run autorizador).', 'Aprobar una propuesta formal, registrar su envío y registrar la decisión del cliente: clave personal del autorizador.'],
    currentStatus: agent.currentStatus(),
    research: { id: agent.research.id, configured: agent.research.configured() },
    limits: {
      doesNot: ['Enviar propuestas o aceptar compromisos comerciales', 'Prometer resultados garantizados (bloquea la aprobación)', 'Enviar correos o mensajes', 'Realizar llamadas', 'Ejecutar acciones externas sin autorización', 'Inventar negocios, contactos o cifras', 'Rastrear webs saltándose sus condiciones (la investigación la hacen otros agentes)', 'Contratar servicios o gastar sin límite configurado'],
      modelBudget: { dailyUsd: agent.config.models.budgetDailyUsd, monthlyUsd: agent.config.models.budgetMonthlyUsd },
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
