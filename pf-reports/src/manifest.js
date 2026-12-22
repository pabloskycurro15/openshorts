// Descripción del agente para JARVIS (GET /agent).
import { AGENT_ID, AGENT_STATUS, AGENT_VERSION, REPORT_STATUS, TASK_TYPES } from './agent.js'
import { KNOWN_AGENTS } from './integrations/agents.js'
import { BASIS, ITEM_SECTIONS } from './results.js'
import { REPORT_TYPES, SECTIONS } from './templates.js'

export function manifest(agent) {
  return {
    id: AGENT_ID,
    name: 'PF REPORTS',
    version: AGENT_VERSION,
    ecosystem: 'PF Digital',
    role: 'Informes de PF Digital: reúne los resultados estructurados de otros agentes y los convierte en informes claros, verificables y reutilizables. NO publica ni envía informes: una persona aprueba cada versión con su clave y JARVIS solo puede recoger las aprobadas.',
    mission: 'Recibir y leer resultados de los agentes; unificar los de un mismo proyecto; generar informes diarios, semanales y por proyecto con resumen ejecutivo, resultados, decisiones, problemas y próximos pasos; citar fuentes, fechas y agentes responsables; detectar datos contradictorios o incompletos; mostrar tablas y gráficos solo con datos suficientes; exportar a Markdown, JSON, CSV y PDF (si hay un navegador headless compatible); mantener versiones e historial. No recalcula cifras de otros agentes ni inventa datos para completar informes.',
    reportTypes: REPORT_TYPES, reportStatuses: REPORT_STATUS, sections: SECTIONS, itemSections: ITEM_SECTIONS, basis: BASIS, agentStatuses: AGENT_STATUS, taskTypes: TASK_TYPES,
    worksWith: Object.entries(KNOWN_AGENTS).filter(([id]) => agent.config.integrations[id]).map(([id, a]) => ({ id, name: a.name, configured: agent.integrations?.configured(id) ?? false, reads: a.pull, note: a.note ?? null })),
    acceptsResultsFrom: Object.keys(KNOWN_AGENTS),
    workflow: [
      'Los agentes envían resultados (POST /v1/results) o PF REPORTS los lee de PF PROJECT MANAGER, PF FINANCE, PF COMMERCE y PF QUALITY (POST /v1/sync, solo lectura)',
      'Cada resultado se asocia a su proyecto (referencia del agente, referencia de PF PROJECT MANAGER o nombre exacto); los dudosos quedan sin asignar para una persona',
      'JARVIS pide un informe: POST /v1/tasks {type: "sincronizar_y_generar", input: {type: "diario"|"semanal"|"proyecto", project?, date?, from?, to?}, task_id?}',
      'PF REPORTS genera un borrador versionado y marca contradicciones, huecos y datos desactualizados',
      'Una persona lo revisa y lo aprueba con su clave (POST /v1/reports/{id}/approve {version, passphrase, acknowledgeWarnings})',
      'JARVIS recoge la versión aprobada (GET /v1/reports/{id}/deliverable?format=md|json|csv|pdf). El envío a terceros lo decide JARVIS o una persona, no PF REPORTS',
    ],
    capabilities: [
      { id: 'results', endpoint: 'POST /v1/results · GET /v1/results?project=&agent=&unassigned=1 · POST /v1/results/{id}/project · POST /v1/sync' },
      { id: 'projects', endpoint: 'GET /v1/projects · GET /v1/projects/{id} · PATCH /v1/projects/{id} · POST /v1/projects/{id}/merge {into}' },
      { id: 'reports', endpoint: 'POST /v1/reports {type, project?, date?, from?, to?, templateId?} · GET /v1/reports?type=&project=&from=&to=&status= · GET /v1/reports/{id}?version= · POST /v1/reports/{id}/regenerate|request-approval|approve|reject|archive · GET /v1/reports/{id}/versions|history' },
      { id: 'export', endpoint: 'GET /v1/reports/{id}/export.md|json|csv|html|pdf?version= (borradores marcados) · GET /v1/reports/{id}/deliverable?format= (solo aprobados)' },
      { id: 'templates', endpoint: 'GET /v1/templates · POST /v1/templates · PUT /v1/templates/{id}' },
      { id: 'tasks', endpoint: 'POST /v1/tasks · GET /v1/tasks/{id}' },
      { id: 'status_events', description: 'Eventos para JARVIS HQ (agent_id, task_id, status, current_activity, progress, started_at, updated_at)', endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)' },
    ],
    resultFormat: {
      required: ['sourceAgent', 'kind', 'title', 'producedAt', 'sources[]'],
      optional: ['externalRef', 'project {ref, name, pmRef}', 'period {from, to}', 'facts[] {key, label, value, unit, basis: hecho|estimacion|hipotesis, at, note}', 'items[] {section: resultado|decision|problema|proximo_paso, text, at, due, severity, owner}', 'tables[] {title, columns, rows}', 'series[] {title, unit, basis, points [{label, value}]}', 'notes[]', 'example'],
      rules: 'Cada dato necesita su base (hecho, estimación o hipótesis). Los puntos sin dato se omiten (no se envían como 0). Los datos personales se ocultan al recibirlos.',
    },
    currentStatus: agent.currentStatus(),
    limits: {
      doesNot: ['Publicar o enviar informes', 'Aprobar sus propios informes', 'Recalcular importes, márgenes, puntuaciones o estadísticas de otros agentes', 'Inventar datos para completar un informe', 'Escribir en otros agentes (solo lectura)', 'Contratar servicios'],
      analysis: 'El agente de Análisis aún no existe. Cuando exista, sus resultados se incluirán tal cual (POST /v1/results con sourceAgent "analysis-agent"); hasta entonces los informes avisan de que no hay análisis.',
      privacy: 'Oculta emails, teléfonos, documentos, tarjetas, IBAN y contraseñas al recibir resultados. No lee datos de contacto de oportunidades ni clientes.',
    },
    auth: 'Authorization: Bearer <AGENT_TOKEN>',
    openapi: '/openapi.json',
  }
}
