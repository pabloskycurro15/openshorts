// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, PROJECT_STATUS, TASK_STATUS } from './agent.js'
import { AGENTS, CAPABILITIES } from './catalog.js'
import { PROJECT_TYPES } from './planner.js'

export function manifest(agent) {
  const c = agent.config
  return {
    id: AGENT_ID,
    name: 'PF PROJECT MANAGER',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    role: 'Director de proyectos. NO es un coordinador global: JARVIS sigue siendo el coordinador principal. Este agente planifica y hace el seguimiento de cada proyecto.',
    mission: 'Convierte encargos complejos en proyectos con tareas, dependencias, responsables, prioridades, fechas y costes estimados; supervisa el avance, detecta bloqueos y retrasos, pide la revisión a PF QUALITY y la autorización humana para gastos, publicaciones y acciones externas.',
    projectTypes: Object.entries(PROJECT_TYPES).map(([id, name]) => ({ id, name })),
    taskStatuses: TASK_STATUS,
    projectStatuses: PROJECT_STATUS,
    agentStatuses: AGENT_STATUS,
    delegatesTo: Object.entries(AGENTS).filter(([id]) => !['pf-project-manager'].includes(id)).map(([id, a]) => ({ id, name: a.name, exists: a.implemented, capabilities: a.capabilities.map((k) => CAPABILITIES[k]) })),
    workflow: [
      'JARVIS envía el encargo: POST /v1/projects {request}',
      'PF PROJECT MANAGER crea el plan y publica las tareas listas: GET /v1/assignments?agent=',
      'JARVIS reparte cada tarea al agente indicado y este (o JARVIS) informa: POST /v1/tasks/{id}/report',
      'Al terminar el trabajo, PF PROJECT MANAGER pide la revisión a PF QUALITY (directamente) y gestiona las rondas de corrección',
      'Gastos, publicaciones y acciones externas esperan la autorización de la persona responsable',
      'Con la aprobación de PF QUALITY se prepara la entrega y se informa a JARVIS (GET /v1/projects/{id}/report)',
    ],
    capabilities: [
      { id: 'create_project', endpoint: 'POST /v1/projects {request, deadline?, budgetEur?, priority?, planner?, jarvisTaskId?}' },
      { id: 'assignments', description: 'Tareas listas para repartir, con instrucciones y entradas', endpoint: 'GET /v1/assignments?agent=' },
      { id: 'report_progress', endpoint: 'POST /v1/tasks/{id}/report {status: en_curso|completada|fallida|bloqueada, progress?, result?, files?, artifacts?, note?, actualHours?, actualCostEur?}' },
      { id: 'scope_change', endpoint: 'POST /v1/projects/{id}/scope {add, remove, reason}' },
      { id: 'decisions', endpoint: 'POST /v1/projects/{id}/decisions {title, detail}' },
      { id: 'authorizations', description: 'Exige la clave de la persona responsable', endpoint: 'POST /v1/authorizations/{id}/approve|reject' },
      { id: 'project_report', endpoint: 'GET /v1/projects/{id}/report' },
      { id: 'status_events', description: 'Eventos para JARVIS HQ (agent_id, task_id = id del proyecto, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', endpoint: 'GET /v1/export/projects.json|projects.csv|tasks.csv' },
    ],
    currentStatus: agent.currentStatus(),
    limits: {
      maxAttempts: c.maxAttempts,
      maxReviewRounds: c.maxReviewRounds,
      defaultBudgetEur: c.defaultBudgetEur,
      doesNot: ['Coordinar a JARVIS ni a otros coordinadores', 'Ejecutar el trabajo de otros agentes', 'Dar un proyecto por terminado sin PF QUALITY (salvo decisión de una persona con su clave)', 'Gastar, publicar o actuar fuera sin autorización', 'Inventar tarifas o costes'],
      modelBudget: { dailyUsd: c.models.budgetDailyUsd, monthlyUsd: c.models.budgetMonthlyUsd, perProjectUsd: c.models.budgetTaskUsd, planner: c.models.planner },
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
