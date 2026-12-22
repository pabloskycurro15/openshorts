// Proyectos de DEMOSTRACIÓN. Todo es ficticio y está marcado con [DEMO]: el cliente «peluquería Rizos»
// no existe y los avances de los agentes y la revisión de PF QUALITY están SIMULADOS (actor «… (simulado)»).
// Sirven para ver el panel con proyectos en distintos estados, no como resultados reales.
const SIM = (agent) => `${agent} (simulado)`

const day = (today, delta) => {
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

async function step(agent, project, key, body, by) {
  const t = agent.tasksOf(project.id).find((x) => x.key === key)
  if (!t) throw new Error(`Tarea ${key} no encontrada`)
  return agent.reportTask(t.id, body, SIM(by ?? t.agent))
}

export async function loadDemo(agent) {
  const existing = agent.db.prepare('select id from projects where example = 1').all()
  if (existing.length) return existing.map((p) => agent.getProject(p.id))
  const today = agent.today()
  const out = []

  // 1) Web completa hasta la publicación, con una ronda de correcciones de PF QUALITY (simulada).
  let p = await agent.createProject({
    title: '[DEMO] Web para la peluquería Rizos',
    request: '[DEMO] Desarrolla una web para una peluquería (peluquería Rizos, ficticia) con inicio, servicios, galería y contacto. Debe tener botón de reservar. Fecha límite en 30 días. Presupuesto máximo 600 €.',
    planner: 'plantilla', example: true,
  }, SIM('jarvis'))
  await step(agent, p, 'confirmar', { status: 'completada', note: 'Requisitos revisados con el cliente (simulado)', requirements: ['Inicio', 'Servicios con precios', 'Galería de fotos', 'Contacto con mapa', 'Botón de reservar visible en móvil'] }, 'persona')
  for (const k of ['estructura', 'textos', 'estilo']) await step(agent, p, k, { status: 'completada', result: `[DEMO] ${k}: entregable simulado`, actualHours: 2 })
  await step(agent, p, 'maquetacion', { status: 'completada', files: { 'index.html': '<!doctype html><html lang="es"><head><title>[DEMO] Rizos</title></head><body><h1>Peluquería Rizos (DEMO)</h1></body></html>' }, actualHours: 9 })
  await step(agent, p, 'funciones', { status: 'en_curso', progress: 60, note: 'Formulario de reserva a medias' })
  await step(agent, p, 'funciones', { status: 'completada', files: { 'reservar.html': '<!doctype html><html lang="es"><body><form><button>Reservar</button></form></body></html>' }, actualHours: 5 })
  await step(agent, p, 'legales', { status: 'completada', files: { 'aviso-legal.html': '<!doctype html><html lang="es"><body>[DEMO] Aviso legal pendiente de los datos reales del titular</body></html>' }, actualHours: 2 })
  // Si PF QUALITY está conectado, la revisión se ha enviado de verdad; en la demo se informa una decisión simulada.
  await step(agent, p, 'revision', { decision: 'NEEDS_REVISION', score: 62, corrections: [{ agent: 'programming-agent', severity: 'alto', description: 'Falta la galería de fotos', fix: 'Añadir galeria.html y enlazarla desde el menú' }, { agent: 'programming-agent', severity: 'medio', description: 'El botón de reservar no se ve en móvil', fix: 'Fijarlo en la parte inferior en pantallas pequeñas' }] }, 'pf-quality')
  await step(agent, p, 'correcciones', { status: 'completada', files: { 'index.html': '<!doctype html><html lang="es"><body><h1>Peluquería Rizos (DEMO)</h1><a href="galeria.html">Galería</a><a class="reservar" href="reservar.html">Reservar</a></body></html>', 'galeria.html': '<!doctype html><html lang="es"><body>[DEMO] Galería</body></html>' }, actualHours: 3 })
  await step(agent, p, 'revision', { decision: 'APPROVED_WITH_NOTES', score: 86, corrections: [] }, 'pf-quality')
  out.push(agent.getProject(p.id))

  // 2) Captación con un agente sin conectar: tarea bloqueada.
  p = await agent.createProject({
    title: '[DEMO] Captación de clínicas dentales',
    request: '[DEMO] Busca clínicas dentales en un municipio de prueba, verifica sus contactos públicos, puntúa oportunidades y prepara correos de presentación. Fecha límite en 21 días.',
    planner: 'plantilla', example: true,
  }, SIM('jarvis'))
  await step(agent, p, 'confirmar', { status: 'completada', note: 'Municipio y sector confirmados (simulado)' }, 'persona')
  await step(agent, p, 'buscar', { status: 'completada', result: '[DEMO] Lista simulada: no son negocios reales', actualHours: 2 })
  await step(agent, p, 'contactos', { status: 'bloqueada', note: 'PF CONTACT RESEARCHER no está conectado (CR_URL sin configurar) (simulado)' })
  out.push(agent.getProject(p.id))

  // 3) Análisis que empezó hace semanas: retrasado y con una tarea que ha fallado 2 de 3 intentos.
  p = await agent.createProject({
    title: '[DEMO] Informe de reseñas de un restaurante',
    request: '[DEMO] Analiza las reseñas públicas de un restaurante ficticio y prepara un informe con los temas que más se repiten.',
    planner: 'plantilla', startDate: day(today, -25), deadline: day(today, -3), example: true,
  }, SIM('jarvis'))
  await step(agent, p, 'confirmar', { status: 'completada' }, 'persona')
  await step(agent, p, 'datos', { status: 'completada', result: '[DEMO] 120 reseñas simuladas', actualHours: 5 })
  await step(agent, p, 'analizar', { status: 'fallida', note: 'El agente no pudo leer el archivo (simulado)' })
  await step(agent, p, 'analizar', { status: 'fallida', note: 'Tiempo de espera agotado (simulado)' })
  out.push(agent.getProject(p.id))
  return out
}
