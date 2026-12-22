// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, CHAIN_STATUS } from './agent.js'
import { WORK_TYPES } from './content.js'
import { CRITERIA, DECISIONS } from './scoring.js'

export function manifest(agent) {
  const c = agent.config
  return {
    id: AGENT_ID,
    name: 'PF QUALITY',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    mission: 'Departamento de control de calidad de JARVIS: revisa el trabajo de los demás agentes antes de entregarlo o de hacer acciones externas, detecta problemas con evidencia, puntúa, decide y gestiona las rondas de corrección.',
    workTypes: Object.entries(WORK_TYPES).map(([id, name]) => ({ id, name })),
    decisions: DECISIONS,
    criteria: CRITERIA,
    severities: { critico: 'Impide usar el resultado o incumple una condición esencial', alto: 'Afecta mucho al funcionamiento o la fiabilidad', medio: 'Afecta parcialmente a la calidad', bajo: 'Presentación, claridad o detalles' },
    capabilities: [
      { id: 'review', description: 'Revisar un trabajo de cualquier agente: encargo original + resultado (texto, JSON, HTML o archivos) + pruebas', endpoint: 'POST /v1/reviews {sourceAgent, workType, request, result | files | sourceTaskId}', result: 'GET /v1/reviews/{id}/report' },
      { id: 'revision_round', description: `Revisar la versión corregida (máximo ${c.maxRounds} rondas; después decide una persona)`, endpoint: 'POST /v1/reviews {chainId, result}' },
      { id: 'corrections', description: 'Lista de correcciones agrupada por agente responsable', endpoint: 'GET /v1/reviews/{id}/corrections' },
      { id: 'human_decision', description: 'Al agotar las rondas: ronda extra, aceptar o cerrar (exige la clave de la persona responsable)', endpoint: 'POST /v1/chains/{id}/decision' },
      { id: 'status_events', description: 'Eventos de estado para JARVIS HQ (agent_id, task_id, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', description: 'Informes en JSON y CSV', endpoint: 'GET /v1/export/reviews.json|csv · GET /v1/reviews/{id}/report.txt' },
    ],
    fetchFrom: ['pf-commerce (sourceTaskId = task_…)', 'pf-contact-researcher (task_…)', 'pf-email-writer (sourceTaskId = id del borrador)', 'otros agentes: GET /v1/tasks/{id}/results'],
    agentStatuses: AGENT_STATUS,
    chainStatuses: CHAIN_STATUS,
    currentStatus: agent.currentStatus(),
    limits: {
      maxRounds: c.maxRounds,
      doesNot: ['Modificar el trabajo original', 'Enviar correos o ejecutar acciones externas', 'Aprobar con problemas críticos sin resolver', 'Dar por comprobado lo que no ha podido verificar', 'Gastar en modelos de IA sin presupuesto configurado'],
      modelBudget: { dailyUsd: c.models.budgetDailyUsd, monthlyUsd: c.models.budgetMonthlyUsd, perReviewUsd: c.models.budgetTaskUsd, maxCallsPerReview: c.models.maxCallsTask, depth: c.models.depth },
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
