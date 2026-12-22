// Especificación OpenAPI 3.1 (GET /openapi.json).
import { AGENT_VERSION } from './agent.js'
import { CATEGORIES } from './ledger.js'
import { VAT_RATES } from './money.js'

const json = (schema) => ({ 'application/json': { schema } })
const body = (ref) => ({ required: true, content: json(typeof ref === 'string' ? { $ref: `#/components/schemas/${ref}` } : ref) })
const errors = { 400: { description: 'Entrada no válida' }, 401: { description: 'Token ausente o incorrecto' }, 403: { description: 'Clave incorrecta' }, 404: { description: 'No encontrado' }, 409: { description: 'Conflicto (mes cerrado, versión, ya importado…)' }, 413: { description: 'Demasiado grande' }, 429: { description: 'Límite de peticiones o bloqueo por intentos' }, 502: { description: 'Otro agente no responde' } }
const op = (summary, extra = {}) => ({ summary, responses: { 200: { description: 'Correcto', content: json({ type: 'object' }) }, ...errors }, ...extra })
const id = (pattern) => [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern } }]
const q = (...names) => names.map((n) => ({ name: n, in: 'query', schema: { type: 'string' } }))
const file = (s, type = 'text/csv (separador ;, BOM UTF-8, importes con coma decimal)') => ({ get: { summary: s, responses: { 200: { description: type } } } })
const amount = { oneOf: [{ type: 'string', example: '1.234,56' }, { type: 'number', example: 1234.56 }], description: 'Base imponible en euros, sin IVA, positiva, como mucho 2 decimales' }

export function openapi() {
  return {
    openapi: '3.1.0',
    info: { title: 'PF FINANCE', version: AGENT_VERSION, description: 'Control financiero interno de PF Digital. Registro y análisis: no mueve dinero.' },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Movement: { type: 'object', required: ['kind', 'amount', 'concept'], properties: { kind: { enum: ['ingreso', 'gasto'] }, status: { type: 'string', description: 'ingreso: previsto|facturado|cobrado · gasto: previsto|pagado' }, amount, vatPct: { enum: [...VAT_RATES, null] }, date: { type: 'string', format: 'date' }, dueDate: { type: 'string', format: 'date' }, paidDate: { type: 'string', format: 'date' }, category: { enum: [...Object.keys(CATEGORIES.ingreso), ...Object.keys(CATEGORIES.gasto)] }, concept: { type: 'string', minLength: 3 }, counterparty: { type: 'string' }, invoiceRef: { type: 'string' }, coversMonth: { type: 'string', description: 'AAAA-MM que cubre una factura (p. ej. de IA)' }, projectId: { type: 'string' }, clientId: { type: 'string' }, estimate: { type: 'boolean', description: 'Solo con status previsto' }, estimateBasis: { type: 'string' } } },
        MovementPatch: { type: 'object', properties: { status: { type: 'string' }, amount, reason: { type: 'string', description: 'Obligatorio si cambia el importe o el tipo' }, version: { type: 'integer', description: 'Versión que se editó (control de concurrencia)' } }, additionalProperties: true },
        Project: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, clientId: { type: 'string' }, budgetIncome: amount, budgetCost: amount, startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' } } },
        AiUsage: { type: 'object', required: ['agent', 'model', 'date', 'costUsd', 'ref'], properties: { agent: { type: 'string' }, model: { type: 'string' }, date: { type: 'string', format: 'date' }, costUsd: { type: 'number', minimum: 0 }, calls: { type: 'integer' }, inputTokens: { type: 'integer' }, outputTokens: { type: 'integer' }, projectId: { type: 'string' }, ref: { type: 'string', description: 'Id único del registro: un ref repetido no se cuenta dos veces' } } },
        StatusEvent: { type: 'object', properties: { agent_id: { type: 'string' }, task_id: { type: ['string', 'null'] }, status: { enum: ['disponible', 'registrando', 'importando', 'analizando', 'esperando_revision', 'completado', 'error'] }, current_activity: { type: 'string' }, progress: { type: 'integer' }, started_at: { type: ['string', 'null'] }, updated_at: { type: 'string' } } },
      },
    },
    security: [{ bearer: [] }],
    paths: {
      '/agent': { get: { ...op('Manifiesto del agente'), security: [] } },
      '/health': { get: { ...op('Salud'), security: [] } },
      '/v1/status': { get: op('Estado, catálogos e integraciones', { parameters: q('probe') }) },
      '/v1/status/events': { get: op('Eventos para JARVIS HQ', { parameters: q('since') }) },
      '/v1/status/stream': { get: { summary: 'Eventos en tiempo real (SSE)', responses: { 200: { description: 'text/event-stream' } } } },
      '/v1/summary': { get: op('Resumen: cobrado, pagado, resultado, IA, avisos y evolución') },
      '/v1/monthly': { get: op('Evolución mensual', { parameters: q('from', 'to') }) },
      '/v1/alerts': { get: op('Desviaciones y avisos') },
      '/v1/clients': { get: op('Clientes'), post: op('Nuevo cliente (solo datos del negocio)', { requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string' }, sector: { type: 'string' }, location: { type: 'string' }, notes: { type: 'string' } } }) }) },
      '/v1/clients/{id}': { get: op('Cliente', { parameters: id('^cli_') }) },
      '/v1/clients/import-commerce': { post: op('Importar clientes ganados de PF COMMERCE') },
      '/v1/projects': { get: op('Proyectos con resultado y presupuesto', { parameters: q('status') }), post: op('Nuevo proyecto', { requestBody: body('Project') }) },
      '/v1/projects/import-pm': { post: op('Importar proyectos de PF PROJECT MANAGER') },
      '/v1/projects/{id}': { get: op('Proyecto', { parameters: id('^prj_') }), patch: op('Cambiar proyecto (reason si cambia el presupuesto)', { parameters: id('^prj_'), requestBody: body({ type: 'object' }) }) },
      '/v1/movements': { get: op('Movimientos', { parameters: q('project', 'client', 'kind', 'status', 'category', 'from', 'to', 'q', 'voided') }), post: op('Registrar movimiento', { requestBody: body('Movement') }) },
      '/v1/movements/csv': { post: { summary: 'Importar CSV (fecha;tipo;estado;importe;iva;concepto;contraparte;categoria;factura;vencimiento;fecha_pago;proyecto;estimado;base_estimacion)', parameters: q('skipExact'), requestBody: { required: true, content: { 'text/csv': { schema: { type: 'string' } } } }, responses: { 200: { description: 'Resumen con filas creadas, omitidas y errores' }, ...errors } } },
      '/v1/movements/{id}': { get: op('Movimiento con historial', { parameters: id('^mov_') }), patch: op('Cambiar movimiento', { parameters: id('^mov_'), requestBody: body('MovementPatch') }) },
      '/v1/movements/{id}/void': { post: op('Anular (no se borra)', { parameters: id('^mov_'), requestBody: body({ type: 'object', required: ['reason'], properties: { reason: { type: 'string' } } }) }) },
      '/v1/movements/{id}/repeat': { post: op('Copiar como previsto del mes siguiente', { parameters: id('^mov_') }) },
      '/v1/duplicates': { get: op('Posibles duplicados') },
      '/v1/duplicates/dismiss': { post: op('Marcar «no es duplicado»', { requestBody: body({ type: 'object', required: ['pair'], properties: { pair: { type: 'string', description: 'idA|idB' }, reason: { type: 'string' } } }) }) },
      '/v1/ai-usage': { get: op('Consumos de modelos (estimaciones)', { parameters: q('month', 'project', 'agent') }), post: op('Enviar consumos', { requestBody: body({ type: 'object', required: ['items'], properties: { items: { type: 'array', items: { $ref: '#/components/schemas/AiUsage' } } } }) }) },
      '/v1/ai-usage/sync': { post: op('Leer GET /v1/models de las fuentes configuradas (solo la diferencia)') },
      '/v1/ai-costs': { get: op('Costes de IA y herramientas: estimados y reales', { parameters: q('month') }) },
      '/v1/budgets': { get: op('Presupuestos frente a reales'), post: op('Presupuesto mensual por categoría', { requestBody: body({ type: 'object', required: ['category', 'month', 'amount'], properties: { category: { enum: Object.keys(CATEGORIES.gasto) }, month: { type: 'string' }, amount } }) }) },
      '/v1/budgets/{id}': { delete: op('Quitar presupuesto', { parameters: id('^bud_') }) },
      '/v1/months/closed': { get: op('Meses cerrados') },
      '/v1/months/close': { post: op('Cerrar mes (clave)', { requestBody: body({ type: 'object', required: ['month', 'passphrase'], properties: { month: { type: 'string' }, passphrase: { type: 'string' } } }) }) },
      '/v1/months/reopen': { post: op('Reabrir mes (clave y motivo)', { requestBody: body({ type: 'object', required: ['month', 'passphrase', 'reason'], properties: { month: { type: 'string' }, passphrase: { type: 'string' }, reason: { type: 'string' } } }) }) },
      '/v1/reports': { get: op('Informes'), post: op('Generar informe para revisión humana', { requestBody: body({ type: 'object', properties: { period: { type: 'string', description: 'AAAA-MM o AAAA; vacío = todo' }, projectId: { type: 'string' } } }) }) },
      '/v1/reports/{id}': { get: op('Informe (con huella SHA-256)', { parameters: id('^rep_') }) },
      '/v1/reports/{id}.txt': { get: { summary: 'Informe en texto', parameters: id('^rep_'), responses: { 200: { description: 'text/plain' } } } },
      '/v1/reports/{id}/review': { post: op('Revisión humana (clave)', { parameters: id('^rep_'), requestBody: body({ type: 'object', required: ['passphrase'], properties: { passphrase: { type: 'string' }, approve: { type: 'boolean' }, note: { type: 'string' } } }) }) },
      '/v1/changes': { get: op('Historial de cambios', { parameters: q('entity', 'id') }) },
      '/v1/jobs': { get: op('Importaciones y sincronizaciones') },
      '/v1/stats': { get: op('Contadores') },
      '/v1/export/all.json': file('Exportación completa', 'application/json'),
      '/v1/export/movements.json': file('Movimientos', 'application/json'),
      '/v1/export/movements.csv': file('Movimientos'),
      '/v1/export/projects.csv': file('Proyectos con resultado'),
      '/v1/export/monthly.csv': file('Evolución mensual'),
      '/v1/export/ai-usage.csv': file('Consumo de modelos'),
      '/v1/demo/load': { post: op('Cargar datos FICTICIOS [DEMO]') },
      '/v1/logs': { get: op('Registro') },
    },
  }
}
