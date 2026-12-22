// Datos FICTICIOS de demostración. Todo lleva [DEMO] y la marca example=1. Fechas relativas a hoy.
// Ningún cliente, persona ni mensaje es real.
export function loadDemo(agent) {
  const ago = (h) => new Date(Date.parse(agent.now()) - h * 3_600_000).toISOString()
  const opt = { example: true }
  const by = 'demo'
  const rizos = agent.createClient({ name: '[DEMO] Peluquería Rizos', sector: 'peluquería', contactName: 'Marta' }, by, { source: 'demo', ...opt })
  const sonrisa = agent.createClient({ name: '[DEMO] Clínica dental Sonrisa', sector: 'clínica dental' }, by, { source: 'demo', ...opt })
  const lirio = agent.createClient({ name: '[DEMO] Floristería Lirio', sector: 'floristería', contactName: 'Luis' }, by, { source: 'demo', ...opt })
  const pWeb = agent.createProject({ clientId: rizos.id, name: '[DEMO] Web con reservas', responsibleType: 'agente', responsible: 'pf-project-manager' }, by, { source: 'demo', ...opt })
  const pCamp = agent.createProject({ clientId: sonrisa.id, name: '[DEMO] Campaña local', responsibleType: 'agente', responsible: 'pf-marketing' }, by, { source: 'demo', ...opt })
  agent.createProject({ clientId: sonrisa.id, name: '[DEMO] Mantenimiento web', responsibleType: 'persona', responsible: '[DEMO] Responsable de cuenta' }, by, { source: 'demo', ...opt })
  const pShop = agent.createProject({ clientId: lirio.id, name: '[DEMO] Tienda online', responsibleType: 'persona', responsible: '[DEMO] Responsable de cuenta' }, by, { source: 'demo', ...opt })

  const auth = (d) => agent.db.prepare('update docs set authorized = 1, authorized_by = ?, authorized_at = ? where id = ?').run('[DEMO] Responsable', agent.now(), d.id)
  auth(agent.createDoc({ title: '[DEMO] Cómo pedir cambios de contenido', body: 'Para pedir un cambio de texto o de imágenes, responde al correo de soporte indicando el texto exacto y la página donde va. Si son fotos, adjúntalas en buena calidad. Los cambios se revisan por orden de llegada.' }, by, { source: 'demo', ...opt }))
  auth(agent.createDoc({ projectId: pWeb.id, title: '[DEMO] Reservas online: cómo funciona la agenda', body: 'Las reservas se gestionan desde el panel, en la sección Agenda. Si una reserva no aparece en la agenda, comprueba primero el filtro de fecha y de profesional de la Agenda. Cada cliente recibe un correo de confirmación al reservar.' }, by, { source: 'demo', ...opt }))
  auth(agent.createDoc({ projectId: pShop.id, title: '[DEMO] Tienda: alta de productos', body: 'Para subir un producto nuevo entra en el panel, sección Productos, y pulsa «Añadir producto». Rellena nombre, precio, fotos y existencias, y guarda. El producto aparece en la tienda al marcarlo como visible.' }, by, { source: 'demo', ...opt }))
  agent.createDoc({ projectId: pCamp.id, title: '[DEMO] Calendario de publicaciones (borrador)', body: 'Documento pendiente de autorizar: no se usa en respuestas hasta que una persona lo autorice con su clave.' }, by, { source: 'demo', ...opt })

  const t = (o, h) => agent.createTicket(o, by, { example: true, at: ago(h) })
  const urgent = t({ clientId: rizos.id, projectId: pWeb.id, channel: 'whatsapp', subject: '[DEMO] La web no carga', message: 'Desde esta mañana la página de reservas sale en blanco en el móvil y no podemos coger citas. Es urgente.' }, 3)
  const res1 = t({ clientId: rizos.id, projectId: pWeb.id, subject: '[DEMO] No aparece una reserva en la agenda', message: 'Una clienta reservó para el sábado y la reserva no aparece en la agenda del panel.' }, 30)
  t({ clientId: rizos.id, projectId: pWeb.id, subject: '[DEMO] Sigue sin aparecer una reserva en la agenda', message: 'Otra reserva del sábado tampoco aparece en la agenda del panel.' }, 2)
  const old = t({ clientId: sonrisa.id, subject: '[DEMO] Una reserva no aparece en la agenda', message: 'Un paciente reservó cita online y la reserva no aparece en la agenda.' }, 240)
  const horario = t({ clientId: sonrisa.id, channel: 'email', subject: '[DEMO] Cambiar horario de la web', message: 'Queremos poner el horario de invierno en la portada: de lunes a viernes de 9 a 14 y de 16 a 20.' }, 50)
  const fact = t({ clientId: sonrisa.id, subject: '[DEMO] Factura del mes pasado', message: 'No encuentro la factura del mes pasado, ¿me la podéis reenviar?' }, 5)
  t({ clientId: lirio.id, projectId: pShop.id, channel: 'formulario', subject: '[DEMO] No puedo entrar al panel', message: 'Al entrar con mi usuario me sale «credenciales incorrectas» desde el ordenador. Mi contraseña es Lirio2024' }, 1)
  const prod = t({ clientId: lirio.id, projectId: pShop.id, subject: '[DEMO] ¿Cómo subo productos nuevos?', message: '¿Cómo añado un producto nuevo a la tienda? Cuando puedas.' }, 72)

  agent.assign(fact.id, { assigneeType: 'agente', assignee: 'pf-finance', note: '[DEMO] Localizar la factura' }, by)
  agent.assign(urgent.id, { assigneeType: 'agente', assignee: 'pf-dev' }, by)
  agent.addUpdate(res1.id, { text: '[DEMO] La reserva estaba oculta por el filtro de profesional de la Agenda; al quitar el filtro aparece.', author: 'pf-project-manager' }, 'pf-project-manager')
  agent.setStatus(horario.id, { status: 'en_curso' }, by)

  // Historial ficticio de respuestas ya enviadas (para que el panel muestre tiempos de primera respuesta y resolución).
  const done = (tk, firstH, resolvedH, resolution) => {
    agent.db.prepare('update tickets set first_response_at = ?, resolved_at = ?, resolution = ?, status = ? where id = ?').run(ago(firstH), resolvedH === null ? null : ago(resolvedH), resolution, resolvedH === null ? 'esperando_respuesta' : 'resuelta', tk.id)
    agent.history(tk.id, tk.clientId, resolvedH === null ? 'respuesta_enviada' : 'resuelta', `[DEMO] ${resolution ?? 'Respuesta enviada por una persona'}`, by)
  }
  done(old, 236, 220, '[DEMO] Se quitó el filtro de fecha de la agenda y la reserva apareció.')
  done(prod, 70, 66, '[DEMO] Se le indicó la guía de alta de productos.')
  return { clients: 3, projects: 4, docs: 4, tickets: 8 }
}
