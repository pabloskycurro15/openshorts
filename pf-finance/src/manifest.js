// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, PROJECT_STATUS, REPORT_STATUS } from './agent.js'
import { AGENT_NAMES } from './integrations/agents.js'
import { CATEGORIES, KINDS, STATUS } from './ledger.js'

export function manifest(agent) {
  const c = agent.config
  return {
    id: AGENT_ID,
    name: 'PF FINANCE',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    role: 'Control financiero interno. Registra y analiza ingresos, gastos y costes operativos; NO mueve dinero: no paga, no compra, no invierte, no presenta impuestos y no se conecta a bancos.',
    mission: 'Ingresos previstos/facturados/cobrados y gastos previstos/pagados por proyecto y cliente; margen y resultado por proyecto; costes de modelos de IA y herramientas; presupuestos frente a reales; evolución mensual; duplicados y desviaciones; informes para revisión humana.',
    kinds: KINDS, statuses: STATUS, categories: CATEGORIES, projectStatuses: PROJECT_STATUS, reportStatuses: REPORT_STATUS, agentStatuses: AGENT_STATUS,
    calculations: 'Deterministas, en céntimos enteros. Ningún modelo de IA hace operaciones. Hechos (cobrado/pagado), previsiones y estimaciones siempre por separado.',
    worksWith: [
      ...Object.entries(AGENT_NAMES).map(([id, name]) => ({ id, name, configured: agent.integrations?.configured(id) ?? false, mode: id === 'jarvis' ? 'avisos (suposición) + eventos' : 'lectura' })),
      { id: 'model-usage', name: 'Registros de consumo de modelos', configured: c.usageSources.length > 0, sources: c.usageSources.map((s) => s.id), mode: 'lectura de GET /v1/models de cada agente o envío a POST /v1/ai-usage' },
    ],
    workflow: [
      'JARVIS o una persona registra movimientos: POST /v1/movements {kind, status, amount, date, concept, projectId?, …} (o CSV)',
      'Los proyectos llegan de PF PROJECT MANAGER (POST /v1/projects/import-pm) o se crean aquí; los clientes ganados, de PF COMMERCE',
      'Los consumos de modelos se leen de cada agente (POST /v1/ai-usage/sync) o se envían (POST /v1/ai-usage): siempre como estimación',
      'PF FINANCE calcula resultado, margen, presupuesto frente a real, evolución mensual, duplicados y desviaciones',
      'Genera informes (POST /v1/reports) que revisa una persona con su clave (POST /v1/reports/{id}/review)',
    ],
    capabilities: [
      { id: 'movements', endpoint: 'POST /v1/movements · PATCH /v1/movements/{id} (con reason si cambia el importe) · POST /v1/movements/{id}/void {reason} · POST /v1/movements/csv (text/csv)' },
      { id: 'projects', endpoint: 'POST /v1/projects {name, clientId?, budgetIncome?, budgetCost?} · GET /v1/projects/{id}' },
      { id: 'ai_costs', endpoint: 'POST /v1/ai-usage {items:[{agent, model, date, costUsd, ref}]} · POST /v1/ai-usage/sync · GET /v1/ai-costs' },
      { id: 'analysis', endpoint: 'GET /v1/summary · GET /v1/monthly · GET /v1/alerts · GET /v1/duplicates · GET /v1/budgets' },
      { id: 'reports', endpoint: 'POST /v1/reports {period?, projectId?} · GET /v1/reports/{id}(.txt) · POST /v1/reports/{id}/review {passphrase}' },
      { id: 'status_events', description: 'Eventos para JARVIS HQ (agent_id, task_id, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', endpoint: 'GET /v1/export/all.json|movements.json|movements.csv|projects.csv|monthly.csv|ai-usage.csv' },
    ],
    currentStatus: agent.currentStatus(),
    limits: {
      doesNot: ['Realizar pagos, cobros, transferencias o compras', 'Invertir', 'Presentar declaraciones o liquidaciones de impuestos', 'Conectarse a bancos', 'Inventar importes cuando no hay datos', 'Usar modelos de IA para hacer cuentas', 'Contar dos veces el mismo gasto (duplicados señalados; estimaciones de IA sustituidas por la factura real)'],
      currency: 'EUR (los costes de modelos llegan en USD y solo se convierten con el tipo de cambio fijado por la persona)',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
