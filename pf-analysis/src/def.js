// PF ANALYSIS: definición del agente (identidad, tipos de encargo, conexiones y entregas).
import { DATASETS, parseAnalysis, runAnalysis, toReports } from './analysis.js'

export const def = {
  id: 'analysis-agent', folder: 'pf-analysis', name: 'PF ANALYSIS', version: '0.1.0', port: 8801,
  tagline: 'Analiza tablas: calcula, no adivina, y dice qué datos faltan',
  role: 'Agente de Análisis de PF Digital: recibe tablas (CSV, filas o exportaciones de otros agentes), calcula totales, medias, repartos, evolución y valores raros, separa hechos, estimaciones e hipótesis y entrega el resultado a PF REPORTS.',
  capabilities: ['analisis_datos'],
  doesNot: ['No rellena huecos ni inventa cifras: lo que falta se cuenta y se dice', 'No hace previsiones: describe lo que ha pasado', 'No afirma causas a partir de correlaciones', 'No analiza columnas con datos personales'],
  notes: () => ['Los cálculos no usan IA: las mismas filas dan siempre el mismo resultado'],
  integrations: {
    'pf-quality': { name: 'PF QUALITY', env: 'QUALITY', role: 'Revisa los análisis' },
    'pf-reports': { name: 'PF REPORTS', env: 'REPORTS', role: 'Recibe los resultados para los informes' },
    'pf-finance': { name: 'PF FINANCE', env: 'FINANCE', role: 'Movimientos (solo lectura)' },
    'pf-commerce': { name: 'PF COMMERCE', env: 'COMMERCE', role: 'Oportunidades (solo lectura)' },
    'pf-marketing': { name: 'PF MARKETING', env: 'MARKETING', role: 'Métricas de campañas (solo lectura)' },
    'pf-client-support': { name: 'PF CLIENT SUPPORT', env: 'SUPPORT', role: 'Consultas de clientes (solo lectura)' },
    jarvis: { name: 'JARVIS', env: 'JARVIS', role: 'Coordinador (todavía sin conectar)' },
  },
  types: {
    analisis: {
      label: 'Analizar datos', help: 'Pega una tabla en CSV o elige los datos de otro agente.',
      input: '{question, source: {label, url?, date?}, csv | rows: [{columna: valor}] | dataset, dateColumn?, measures?: [], groupBy?: [], separateBy?: []}',
      fields: [
        { path: 'question', label: 'Qué quieres saber', required: true, wide: true, placeholder: '¿Qué servicio vende más y cómo evoluciona?' },
        { path: 'dataset', label: 'Datos de otro agente', type: 'select', options: [['', 'Ninguno: pego los datos abajo'], ...Object.entries(DATASETS).map(([k, d]) => [k, d.label])] },
        { path: 'source.label', label: 'De dónde salen los datos', placeholder: 'Exportación del programa de caja' }, { path: 'source.date', label: 'Fecha de los datos', type: 'date' },
        { path: 'csv', label: 'Tabla en CSV (la primera fila son los nombres de las columnas)', type: 'textarea' },
        { path: 'dateColumn', label: 'Columna de fecha', help: 'Opcional: si no, se detecta sola.' }, { path: 'measures', label: 'Columnas que se miden (una por línea)', type: 'lines' }, { path: 'groupBy', label: 'Agrupar por (una por línea)', type: 'lines' },
        { path: 'separateBy', label: 'No mezclar (una por línea)', type: 'lines', help: 'Por ejemplo «tipo», para no sumar ingresos con gastos.' },
      ],
      sample: { question: '¿Qué servicio tiene más importe y cómo evoluciona cada mes?', source: { label: 'Ventas FICTICIAS de demostración', date: '2026-06-30' }, csv: 'fecha;servicio;importe;unidades\n2026-01-15;Web;1200,00;1\n2026-01-20;Mantenimiento;90,00;2\n2026-02-10;Web;1500,00;1\n2026-02-18;Marketing;400,00;1\n2026-03-05;Mantenimiento;135,00;3\n2026-03-22;Web;2100,00;2\n2026-04-12;Marketing;650,00;2\n2026-04-28;Web;1300,00;1\n2026-05-14;Mantenimiento;180,00;4\n2026-06-02;Marketing;;1\n2026-06-19;Web;2400,00;2' },
      parse: parseAnalysis, run: runAnalysis,
      quality: (input, out) => ({ workType: 'analisis', request: { text: `Análisis de datos: ${input.question}` }, result: { fuente: `Fuente: ${out.data.source.label}`, periodo: out.data.period, resumen: out.data.resumen, hallazgos: out.data.hallazgos.map((f) => `Según los datos (${f.basis}): ${f.text}`), grupos: out.data.grupos, medidas: out.data.medidas.map(({ column, segment, n, mean, median }) => ({ column, segment, n, mean, median })), limites: out.data.limites, proximosPasos: out.data.proximosPasos } }),
    },
  },
  actions: {
    'enviar-reports': {
      label: 'Enviar a PF REPORTS',
      run: async ({ work, version, integrations }) => {
        const r = await integrations.req('pf-reports', '/v1/results', { method: 'POST', body: toReports(work, version) })
        return `Enviado a PF REPORTS${r?.id ? ` (${r.id})` : ''}: estará disponible para los informes`
      },
    },
  },
}
