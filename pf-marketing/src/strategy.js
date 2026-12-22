// Estrategia, SEO local y de contenido, indicadores y calendario editorial con plantillas deterministas.
// Cada recomendación lleva su porqué y su tipo: «recomendación» (criterio profesional), «hipótesis» (hay que
// validarla con datos) o «hecho» (dato aportado). No se dan volúmenes de búsqueda ni cifras de mercado inventadas.
import { CHANNELS, OBJECTIVES, addDays } from './briefing.js'

// Pilares de contenido por sector: temas que se repiten en el calendario.
const PILLARS = {
  peluqueria: [['Antes y después', 'Muestra el resultado del servicio; necesita fotos reales y permiso escrito de cada cliente.'], ['Consejos de cuidado', 'Aporta valor sin vender y genera guardados y compartidos.'], ['El equipo y el salón', 'Humaniza el negocio y da confianza antes de la primera visita.'], ['Tendencias de temporada', 'Da motivos para cambiar de look y para volver.'], ['Reserva fácil', 'Recuerda cómo y cuándo reservar; es el pilar que convierte.']],
  restaurante: [['Platos y producto', 'La comida es el motivo de la visita; necesita fotos reales del plato.'], ['Detrás de la barra', 'Muestra la cocina y al equipo; genera cercanía.'], ['Planes y ocasiones', 'Conecta con momentos concretos: menú del día, cenas de grupo, celebraciones.'], ['Opiniones reales', 'Solo reseñas públicas reales, citadas con permiso o enlazadas.'], ['Reserva y horarios', 'Elimina dudas prácticas: horario, cómo reservar, cómo llegar.']],
  clinica: [['Divulgación', 'Resuelve dudas frecuentes con rigor; sin prometer resultados de salud.'], ['Conoce al equipo', 'La confianza en el profesional decide la elección.'], ['Tratamientos explicados', 'Explica en qué consiste cada tratamiento, sin garantías ni casos inventados.'], ['Prevención y hábitos', 'Contenido útil que se comparte.'], ['Pide tu cita', 'Recordatorio claro de cómo pedir cita.']],
  gimnasio: [['Ejercicios y técnica', 'Contenido útil que demuestra conocimiento.'], ['Clases y horarios', 'Información práctica que lleva a probar.'], ['Comunidad', 'Socios reales (con permiso) y ambiente del centro.'], ['Bienestar y hábitos', 'Amplía el público más allá del entrenamiento.'], ['Prueba una clase', 'Llamada a la acción para captar.']],
  tienda: [['Producto destacado', 'Muestra qué se vende y para quién es.'], ['Novedades', 'Da motivos para volver a la tienda.'], ['Usos e ideas', 'Ayuda a imaginar el producto en la vida del cliente.'], ['La tienda por dentro', 'Humaniza y diferencia del comercio online grande.'], ['Cómo comprar', 'Horario, envío, recogida, pago.']],
  servicios: [['Dudas frecuentes', 'Responde lo que el cliente busca antes de contratar.'], ['Casos tipo', 'Ejemplos genéricos de problemas resueltos, sin datos de clientes reales.'], ['Quiénes somos', 'Experiencia y forma de trabajar del equipo.'], ['Actualidad del sector', 'Cambios normativos o novedades que afectan al cliente.'], ['Consulta inicial', 'Cómo empezar a trabajar juntos.']],
  formacion: [['Contenido de muestra', 'Una pequeña lección demuestra la calidad.'], ['Profesorado', 'La confianza en quien enseña decide la matrícula.'], ['Salidas y utilidad', 'Para qué sirve lo que se aprende (sin prometer empleo).'], ['Vida en el centro', 'Ambiente y alumnado real (con permiso).'], ['Matrícula abierta', 'Fechas, plazas y cómo apuntarse.']],
  hosteleria: [['El alojamiento', 'Habitaciones y espacios con fotos reales.'], ['El entorno', 'Planes cerca: el motivo del viaje.'], ['Experiencias', 'Qué se puede vivir durante la estancia.'], ['Opiniones reales', 'Solo reseñas públicas reales.'], ['Reserva directa', 'Ventajas de reservar sin intermediarios, si existen.']],
  general: [['Lo que hacemos', 'Explica el servicio o producto principal.'], ['Consejos útiles', 'Aporta valor y genera confianza.'], ['El equipo', 'Humaniza la marca.'], ['Preguntas frecuentes', 'Resuelve las objeciones habituales.'], ['Llamada a la acción', 'Recuerda cómo contratar o comprar.']],
}

// Papel de cada canal según el objetivo y frecuencia semanal orientativa.
const CHANNEL_PLAYBOOK = {
  instagram: { freq: 3, formats: ['reel', 'carrusel', 'post', 'historia'], why: 'Canal visual con mucha audiencia local; los reels amplían alcance y los carruseles se guardan.' },
  facebook: { freq: 2, formats: ['post', 'evento'], why: 'Útil para públicos de más edad y para eventos locales.' },
  tiktok: { freq: 3, formats: ['video'], why: 'Alcance orgánico alto con vídeo corto; exige constancia y caras visibles.' },
  linkedin: { freq: 2, formats: ['post', 'articulo'], why: 'Adecuado para servicios a empresas y profesionales.' },
  x: { freq: 3, formats: ['post'], why: 'Actualidad y conversación; poco relevante para negocio local.' },
  youtube: { freq: 1, formats: ['video'], why: 'Contenido largo que posiciona en búsquedas; requiere más producción.' },
  google_business: { freq: 1, formats: ['publicacion_google'], why: 'Aparece en Google Maps cuando alguien busca el servicio cerca: clave para negocio local.' },
  google_ads: { freq: 0, formats: ['anuncio_busqueda'], why: 'Capta a quien ya busca el servicio; pago por clic con control de presupuesto.' },
  meta_ads: { freq: 0, formats: ['anuncio_social'], why: 'Llega a público por zona e intereses; útil para dar a conocer y para ofertas.' },
  email: { freq: 0.5, formats: ['newsletter'], why: 'Canal propio para fidelizar; solo con personas que hayan dado su consentimiento.' },
  blog: { freq: 0.5, formats: ['articulo'], why: 'Contenido que posiciona en Google a medio plazo (SEO).' },
}
const OBJECTIVE_CHANNELS = {
  reservas: ['google_business', 'instagram', 'google_ads'], leads: ['google_ads', 'google_business', 'blog', 'linkedin'], ventas: ['instagram', 'meta_ads', 'email'],
  trafico: ['blog', 'google_ads', 'instagram'], reconocimiento: ['instagram', 'meta_ads', 'google_business'], comunidad: ['instagram', 'tiktok'], fidelizacion: ['email', 'instagram', 'google_business'],
}
const CTA = { reservas: 'Reserva tu cita', leads: 'Pide información', ventas: 'Compra ahora', trafico: 'Lee más en la web', reconocimiento: 'Síguenos', comunidad: 'Síguenos y comenta', fidelizacion: 'Vuelve a visitarnos' }

export function buildStrategy(a, client) {
  const pillars = (PILLARS[a.sector] ?? PILLARS.general).map(([name, why]) => ({ name, why, type: 'recomendación' }))
  const paid = Boolean(a.budget && a.budget.amount > 0)
  const wanted = [...new Set([...(a.channelsRequested ?? []), ...a.objectives.flatMap((o) => OBJECTIVE_CHANNELS[o] ?? [])])]
  const channels = wanted
    .filter((c) => paid || !['google_ads', 'meta_ads'].includes(c))
    .filter((c) => c !== 'linkedin' || (a.channelsRequested ?? []).includes(c) || ['servicios', 'formacion'].includes(a.sector))
    .slice(0, 5)
    .map((c) => ({ channel: c, name: CHANNELS[c], frequencyPerWeek: CHANNEL_PLAYBOOK[c].freq, formats: CHANNEL_PLAYBOOK[c].formats, why: `${CHANNEL_PLAYBOOK[c].why}${(a.channelsRequested ?? []).includes(c) ? ' Pedido en el briefing.' : ''}`, type: 'recomendación' }))
  const dropped = wanted.filter((c) => !paid && ['google_ads', 'meta_ads'].includes(c))
  const split = paid ? paidSplit(a, channels) : []
  const audience = a.audience ? [a.audience.description, a.audience.ages, a.audience.groups?.join(', ')].filter(Boolean).join(' · ') : null
  return {
    summary: `${OBJECTIVES[a.primaryObjective]} para ${client.name}${a.location ? ` en ${a.location}` : ''}, con ${channels.map((c) => c.name).join(', ')}${paid ? ` y ${a.budget.amount} €${a.budget.monthly ? '/mes' : ''} de publicidad` : ' sin gasto en publicidad'}.`,
    objective: { key: a.primaryObjective, label: OBJECTIVES[a.primaryObjective], source: a.objectivesSource },
    audience: audience ? { text: audience, type: 'hecho', source: 'deducido del briefing' } : { text: 'Por definir con el cliente', type: 'hipótesis', source: 'el briefing no lo indica' },
    positioning: { text: `Negocio ${a.location ? `de ${a.location} ` : ''}cercano y de confianza${a.services.length ? `, especializado en ${a.services.slice(0, 3).join(', ')}` : ''}.`, type: 'hipótesis', why: 'Propuesta de partida: hay que validarla con el cliente y con lo que dicen sus reseñas reales.' },
    pillars,
    channels,
    discarded: dropped.map((c) => ({ channel: c, name: CHANNELS[c], why: 'Sin presupuesto de publicidad indicado: no se proponen anuncios de pago.' })),
    budgetSplit: split,
    funnel: [
      { stage: 'Descubrir', how: 'Contenido útil y visual en redes; perfil de Google completo.', type: 'recomendación' },
      { stage: 'Considerar', how: 'Pruebas de confianza reales: equipo, local, reseñas públicas, resultados con permiso.', type: 'recomendación' },
      { stage: 'Decidir', how: `Llamada a la acción clara: «${CTA[a.primaryObjective]}», con un solo paso.`, type: 'recomendación' },
      { stage: 'Repetir', how: 'Recordatorios a clientes con consentimiento y petición de reseña tras el servicio.', type: 'recomendación' },
    ],
    cta: CTA[a.primaryObjective],
    tone: a.sector === 'clinica' || a.sector === 'servicios' ? 'Cercano y riguroso, sin promesas de resultados.' : 'Cercano, local y directo.',
    risks: [
      'Sin fotos y vídeos reales el contenido pierde credibilidad: no se usarán imágenes que aparenten ser del negocio sin serlo.',
      'Las personas que aparezcan deben dar permiso por escrito (RGPD).',
      ...(a.sector === 'clinica' ? ['La publicidad sanitaria tiene normas específicas: no prometer resultados ni usar testimonios de pacientes sin cumplirlas.'] : []),
      ...(a.objectives.includes('fidelizacion') || (a.channelsRequested ?? []).includes('email') ? ['Email: solo a personas con consentimiento; identificar al remitente y ofrecer la baja (LSSI arts. 20 y 21).'] : []),
    ],
    assumptions: [
      { text: 'Las frecuencias de publicación son orientativas y se ajustarán según los resultados reales.', type: 'estimación' },
      ...(paid ? [{ text: 'El reparto del presupuesto es un punto de partida; se mueve hacia el canal con mejor coste por resultado.', type: 'estimación' }] : []),
    ],
    pendingQuestions: a.questions,
  }
}

function paidSplit(a, channels) {
  const ads = channels.filter((c) => ['google_ads', 'meta_ads'].includes(c.channel)).map((c) => c.channel)
  if (!ads.length) return [{ channel: 'meta_ads', name: CHANNELS.meta_ads, share: 100, amountEur: a.budget.amount, why: 'Hay presupuesto pero no se ha elegido canal de pago: se propone Meta por su segmentación local.', type: 'recomendación' }]
  const searchFirst = ['reservas', 'leads', 'trafico'].includes(a.primaryObjective)
  return ads.map((c) => {
    const share = ads.length === 1 ? 100 : (c === 'google_ads') === searchFirst ? 60 : 40
    return { channel: c, name: CHANNELS[c], share, amountEur: Math.round((a.budget.amount * share) / 100), why: c === 'google_ads' ? 'Captura demanda existente (gente que ya busca el servicio).' : 'Genera demanda en la zona.', type: 'estimación' }
  })
}

export function buildSeo(a, client) {
  const where = a.location ?? '[ciudad]'
  const services = a.services.length ? a.services : [client.sector || 'servicio principal']
  const modifiers = ['', 'cerca de mí', 'precio', 'mejor valorado', 'abierto ahora']
  const keywords = services.slice(0, 4).flatMap((s) => modifiers.slice(0, 3).map((m) => `${s} ${m === 'cerca de mí' ? m : `${where}${m ? ` ${m}` : ''}`}`.replace(/\s+/g, ' ').trim()))
  return {
    local: [
      { action: 'Completar el Perfil de Empresa de Google: categoría principal y secundarias, horario, servicios, fotos reales, enlace de reserva.', why: 'Es lo primero que se ve al buscar el servicio en la zona.', priority: 'alta', type: 'recomendación' },
      { action: 'Mantener nombre, dirección y teléfono idénticos en la web, Google, redes y directorios.', why: 'La coherencia de estos datos ayuda a Google a confiar en la ficha.', priority: 'alta', type: 'recomendación' },
      { action: 'Pedir reseña a cada cliente satisfecho tras el servicio, sin ofrecer nada a cambio, y responder a todas.', why: 'Las reseñas influyen en la decisión y en la visibilidad; incentivarlas incumple las normas de Google.', priority: 'alta', type: 'recomendación' },
      { action: 'Publicar en el Perfil de Empresa una vez por semana (novedades, ofertas confirmadas, eventos).', why: 'Mantiene la ficha activa.', priority: 'media', type: 'recomendación' },
      { action: `Crear en la web una página por servicio con la zona (${where}) y datos estructurados LocalBusiness.`, why: 'Permite aparecer en búsquedas de «servicio + ciudad».', priority: 'media', type: 'recomendación' },
    ],
    keywords: keywords.map((k) => ({ keyword: k, volume: null, type: 'hipótesis', note: 'Volumen y dificultad SIN VERIFICAR: compruébalos en Google Search Console o en el Planificador de palabras clave antes de decidir.' })),
    contentIdeas: services.slice(0, 4).map((s) => ({ title: `Guía: todo lo que conviene saber antes de contratar ${s} en ${where}`, intent: 'informativa', why: 'Responde dudas previas a la compra y enlaza a la página del servicio.', type: 'recomendación' }))
      .concat([{ title: `Preguntas frecuentes sobre ${services[0]}`, intent: 'informativa', why: 'Puede aparecer en las respuestas de Google y reduce dudas.', type: 'recomendación' }]),
    measurement: 'Medir con Google Search Console (impresiones, clics, posición) y con las estadísticas del Perfil de Empresa (llamadas, rutas, visitas a la web).',
  }
}

// Indicadores por objetivo. El objetivo numérico solo existe si lo da el cliente (o se fija después).
const KPI_BY_OBJECTIVE = {
  reservas: [['reservas', 'Reservas atribuidas a la campaña', 'suma', 'reservas'], ['cpa', 'Coste por reserva', 'gasto / reservas', '€'], ['conversion_rate', 'Tasa de conversión', 'conversiones / clics', '%']],
  leads: [['leads', 'Contactos recibidos', 'suma', 'contactos'], ['cpl', 'Coste por contacto', 'gasto / contactos', '€'], ['ctr', 'CTR de los anuncios', 'clics / impresiones', '%']],
  ventas: [['ventas', 'Ventas atribuidas', 'suma', 'ventas'], ['roas', 'Retorno de la inversión publicitaria', 'ingresos / gasto', 'x'], ['cpa', 'Coste por venta', 'gasto / ventas', '€']],
  trafico: [['visitas', 'Visitas a la web', 'suma', 'visitas'], ['ctr', 'CTR', 'clics / impresiones', '%'], ['cpc', 'Coste por clic', 'gasto / clics', '€']],
  reconocimiento: [['alcance', 'Personas alcanzadas', 'suma', 'personas'], ['impresiones', 'Impresiones', 'suma', 'impresiones'], ['engagement_rate', 'Tasa de interacción', 'interacciones / alcance', '%']],
  comunidad: [['seguidores', 'Seguidores nuevos', 'suma', 'seguidores'], ['engagement_rate', 'Tasa de interacción', 'interacciones / alcance', '%']],
  fidelizacion: [['reservas', 'Visitas repetidas / reservas de clientes', 'suma', 'reservas'], ['open_rate', 'Apertura de emails', 'aperturas / enviados', '%']],
}
export function defineKpis(a) {
  const seen = new Set()
  const out = []
  const paid = Boolean(a.budget && a.budget.amount > 0)
  for (const o of a.objectives) {
    for (const [key, label, formula, unit] of KPI_BY_OBJECTIVE[o] ?? []) {
      // Sin presupuesto de publicidad no tiene sentido medir costes ni CTR de anuncios.
      if (seen.has(key) || (!paid && ['cpl', 'cpa', 'cpc', 'ctr', 'roas'].includes(key))) continue
      seen.add(key)
      const t = a.targets.find((x) => x.kind === 'absoluto' && (x.metric === key || (key === 'visitas' && x.metric === 'visitas') || (key === 'leads' && x.metric === 'leads')))
      out.push({ key, label, formula, unit, target: t ? t.value : null, targetSource: t ? t.source : null, note: t ? null : 'Sin objetivo numérico: se mide la evolución. Fíjalo cuando tengas el punto de partida.' })
    }
  }
  return out
}

const WEEKDAYS = { 1: [2], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5] }
const TOPICS = {
  'Antes y después': 'Cambio de look de una clienta (foto real con permiso)', 'Consejos de cuidado': 'Cómo mantener el color más tiempo', 'El equipo y el salón': 'Presentamos a una persona del equipo', 'Tendencias de temporada': 'Cortes y colores de la temporada', 'Reserva fácil': 'Cómo reservar en dos pasos',
  Divulgación: 'Respuesta a una duda frecuente', 'Conoce al equipo': 'Presentamos a un profesional del equipo', 'Tratamientos explicados': 'En qué consiste uno de nuestros tratamientos', 'Prevención y hábitos': 'Un hábito sencillo que conviene conocer', 'Pide tu cita': 'Cómo pedir cita',
  'Producto destacado': 'El producto de la semana', Novedades: 'Lo nuevo que acaba de llegar', 'Usos e ideas': 'Una idea para regalar o decorar', 'La tienda por dentro': 'Así preparamos cada pedido', 'Cómo comprar': 'Horario, recogida y envío',
  'Platos y producto': 'El plato de la semana', 'Detrás de la barra': 'Así se prepara en cocina', 'Planes y ocasiones': 'Un plan para este fin de semana', 'Reserva y horarios': 'Horario y cómo reservar',
  'Lo que hacemos': 'Nuestro servicio principal, explicado', 'Consejos útiles': 'Un consejo práctico', 'El equipo': 'Quién está detrás', 'Preguntas frecuentes': 'Respuesta a una pregunta frecuente', 'Llamada a la acción': 'Cómo empezar',
}
// Calendario editorial: reparte publicaciones por semana y canal rotando los pilares.
export function buildCalendar(strategy, { start, end, max = 120 }) {
  const items = []
  const organic = strategy.channels.filter((c) => c.frequencyPerWeek > 0)
  let p = 0
  for (let week = start; week <= end && items.length < max; week = addDays(week, 7)) {
    for (const c of organic) {
      const weekIndex = Math.round(daysBetween(start, week) / 7)
      const n = c.frequencyPerWeek >= 1 ? Math.round(c.frequencyPerWeek) : weekIndex % Math.round(1 / c.frequencyPerWeek) === 0 ? 1 : 0
      const days = WEEKDAYS[Math.min(5, Math.max(1, n))] ?? []
      for (let i = 0; i < n && items.length < max; i++) {
        const date = nextDow(week, days[i])
        if (date < start || date > end) continue
        const pillar = strategy.pillars[p++ % strategy.pillars.length].name
        items.push({ date, channel: c.channel, format: c.formats[i % c.formats.length], pillar, topic: TOPICS[pillar] ?? `${pillar}: [TEMA A CONCRETAR]` })
      }
    }
  }
  return items.sort((x, y) => x.date.localeCompare(y.date) || x.channel.localeCompare(y.channel))
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
function nextDow(from, dow) {
  const d = new Date(`${from}T12:00:00Z`)
  const cur = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + ((dow - cur + 7) % 7))
  return d.toISOString().slice(0, 10)
}
