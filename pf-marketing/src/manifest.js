// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, APPROVAL, CAMPAIGN_STATUS, DRAFT_STATUS } from './agent.js'
import { CHANNELS, OBJECTIVES } from './briefing.js'
import { AGENT_NAMES, EXISTS } from './integrations/agents.js'

export function manifest(agent) {
  const c = agent.config
  return {
    id: AGENT_ID,
    name: 'PF MARKETING',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    role: 'Departamento de marketing. Prepara estrategias y campañas; NO publica anuncios ni contenidos, NO envía comunicaciones y NO gasta dinero.',
    mission: 'Analiza el briefing, propone estrategia de contenido, SEO local y de contenido, calendario editorial, textos para redes y anuncios e indicadores; compara las métricas aportadas con los objetivos y genera informes que separan hechos, estimaciones e hipótesis.',
    objectives: OBJECTIVES,
    channels: CHANNELS,
    campaignStatuses: CAMPAIGN_STATUS,
    approvalStatuses: APPROVAL,
    draftStatuses: DRAFT_STATUS,
    agentStatuses: AGENT_STATUS,
    worksWith: Object.entries(AGENT_NAMES).map(([id, name]) => ({ id, name, exists: EXISTS[id], configured: agent.integrations?.configured(id) ?? false })),
    workflow: [
      'JARVIS (o PF COMMERCE vía JARVIS) envía cliente y briefing: POST /v1/clients · POST /v1/campaigns {clientId, briefing}',
      'PF MARKETING analiza el briefing, prepara estrategia, SEO, KPI, calendario y los primeros borradores (plantillas; modelo solo si se activa y hay presupuesto)',
      'Deja encargos para PF DESIGN (creatividades) y el agente de Investigación (competidores): GET /v1/handoffs?agent=',
      'Los borradores se revisan con PF QUALITY (directamente) y se pide la aprobación de la persona responsable',
      'Con la aprobación, una persona (o JARVIS con su permiso) publica y lo registra: POST /v1/drafts/{id}/published',
      'Las métricas reales se aportan (manual o CSV) y se comparan con los objetivos: GET /v1/campaigns/{id}/report',
    ],
    capabilities: [
      { id: 'clients', endpoint: 'POST /v1/clients {name, sector?, location?, website?} · POST /v1/clients/import-commerce {opportunityId, name}' },
      { id: 'create_campaign', endpoint: 'POST /v1/campaigns {clientId, briefing, title?, startDate?, endDate?, budgetEur?, drafts?, jarvisTaskId?}' },
      { id: 'drafts', endpoint: 'POST /v1/calendar/{id}/draft · PATCH /v1/drafts/{id} · POST /v1/drafts/{id}/review · POST /v1/drafts/{id}/request-approval' },
      { id: 'competitors', endpoint: 'POST /v1/campaigns/{id}/competitors {name, website?, findings:[{text, type, source}]} · POST /v1/campaigns/{id}/competitors/web {url}' },
      { id: 'metrics', endpoint: 'POST /v1/campaigns/{id}/metrics {items:[{date, channel, metric, value, source}]} · POST /v1/campaigns/{id}/metrics/csv (text/csv)' },
      { id: 'report', endpoint: 'GET /v1/campaigns/{id}/report (JSON) · GET /v1/campaigns/{id}/report.txt' },
      { id: 'handoffs', description: 'Encargos para PF DESIGN y el agente de Investigación', endpoint: 'GET /v1/handoffs?agent=&status= · POST /v1/handoffs/{id}/complete' },
      { id: 'authorizations', description: 'Exige la clave de la persona responsable', endpoint: 'POST /v1/authorizations/{id}/approve|reject' },
      { id: 'status_events', description: 'Eventos para JARVIS HQ (agent_id, task_id = id de la campaña, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
      { id: 'export', endpoint: 'GET /v1/export/campaigns.json|campaigns.csv|drafts.csv|calendar.csv|metrics.csv' },
    ],
    currentStatus: agent.currentStatus(),
    limits: {
      doesNot: ['Publicar contenidos o anuncios', 'Enviar comunicaciones', 'Gastar dinero', 'Inventar métricas, testimonios, resultados, volúmenes de búsqueda ni datos de clientes', 'Rastrear webs enteras o leer páginas que su robots.txt no permita', 'Guardar datos personales innecesarios'],
      models: { useModels: c.models.useModels, dailyUsd: c.models.budgetDailyUsd, monthlyUsd: c.models.budgetMonthlyUsd, perTaskUsd: c.models.budgetTaskUsd, maxCallsPerTask: c.models.maxCallsTask },
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
