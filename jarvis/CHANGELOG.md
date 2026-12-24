# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versionado semántico.

## [2.0.2] — 2026-12-24
### Añadido
- **PF Business conectado.** En Conectores se carga la copia que exporta la app («Exportar JSON») y JARVIS y su agente
  consultan ingresos, gastos, proyectos, tareas, Vinted, NFC y vídeos. Solo lectura; cada respuesta dice de qué fecha es
  la copia. Se guarda cifrada y no pasa por el Gemini gratuito.

## [2.0.1] — 2026-12-24
### Corregido
- Si solo hay un proveedor de IA y falla un momento, la llamada se repite una vez también en la conversación, al planificar
  y a mitad de una tarea. Antes, un corte al planificar tumbaba la tarea entera.
- En modo emergencia tampoco se crean planes ni recuerdos propuestos por agentes.
- Monitor, Conocimiento y Órbita tenían asignada una herramienta que no existía. Una prueba lo comprueba ahora para todos.
- El mapa de Mi cerebro ya no pisa unos nombres con otros.
- «¿Qué te dije sobre…?» ya no enseña la propia orden de olvidar.
- En el móvil, la caja para escribir en Conversación tiene sitio de sobra.

## [2.0.0] — 2026-12-24
### Añadido
- **Mi cerebro**: segundo cerebro personal y de empresa con once apartados, búsqueda, filtros, historial, mapa, informes,
  importar, exportar y borrar. Se usa también hablando, desde la app o Telegram, y no gasta IA.
- **Bloqueo** con PIN o contraseña, huella o cara (passkeys) y Touch ID en la app de Mac; sesiones, registro de accesos y
  espera creciente tras cinco fallos.
- **Palmada**: despierta la pantalla de desbloqueo. Nunca identifica ni abre nada. El sonido se analiza en el equipo.
- **Estados centrales** de JARVIS, con sus transiciones permitidas y su registro.
- Ocho agentes: Monitor, Recuperación, Planificación, Finanzas, Informes, Constructor, Visión y Conocimiento.
- Cinco niveles de permiso por agente y autoevaluación al terminar cada tarea.
- Vigilancia de tus apps, reintento de tareas con fallos pasajeros, modo mantenimiento y avisos agrupados.
- Rutinas de buenos días, PF Digital, noche, mantenimiento e informe semanal. Botón para enseñarle una imagen.

### Cambiado
- Sin clave de IA, la conversación ya se puede abrir para guardar y consultar recuerdos.
- Lo que se guardaba en Memoria se ve también en Mi cerebro: es la misma base de datos.

## [1.9.0] — 2026-12-24
### Añadido
- **CityPulse tiene su sala en la Casa 3D** (la número 15) y su ficha en Agentes → Agentes PF. Se enciende cuando la persona,
  JARVIS o un agente le consultan de verdad. Sin su clave pone «Sin conectar» y lleva a Conectores.
- Desde su sala se buscan negocios por municipio y necesidad; la lista sale ahí mismo.

### Seguridad
- PF CONTACT RESEARCHER y PF RESEARCH consultan CityPulse a través de JARVIS: ya no reciben su clave.

## [1.8.1] — 2026-12-23
### Corregido
- En el Mac, la primera ventana ya no espera a que contestes al permiso del micrófono.
- PF REPORTS se quedaba sin los datos de PF FINANCE si había un aviso leve (por ejemplo, un ingreso sin número de factura).
- Al pedir un municipio que CityPulse no tiene, JARVIS y PF CONTACT RESEARCHER dicen cuáles hay, en vez de un error interno
  o una lista vacía que parecía «no hay negocios».
- PF EMAIL SENDER explica que aún no hay borradores aprobados, en vez de un mensaje técnico.
- Casa 3D sin aceleración gráfica: al tocar un agente de la lista se ve su ficha.
- La papelera de cada copia de seguridad tiene nombre, y las fechas de las conversaciones se leen mejor.

### Seguridad
- `minimatch` actualizado (aviso leve). `npm audit` sin avisos en lo que lleva la app.

## [1.8.0] — 2026-12-23
### Añadido
- **Casa 3D**: una sala por cada agente PF, decorada según lo que hace, con su trabajo en directo.
- Se encarga trabajo desde la sala de cada agente o hablando con JARVIS en la misma pantalla.
- «Lo que está pasando»: quién encarga, consulta, avisa o entrega a quién.
- Se adapta al móvil, al modo claro y a «reducir movimiento». Si el equipo no puede con el 3D, lo sustituye una lista.

### Corregido
- Algunos agentes (Finance, Project Manager…) salían ocupados después de terminar y no se apagaban en reposo.

## [1.7.1] — 2026-12-23
### Añadido
- Botón «Usar el reparto recomendado»: un modelo para cada agente PF que usa IA. La pantalla dice qué claves faltan.
- «Mi Gemini es de pago»: su gasto cuenta en los límites, con los precios de Google (el 3.8 Flash dobla el 1 de enero).

### Corregido
- PF DESIGN y PF DEV ya no salen en la lista de modelos: nunca llaman a una IA.

## [1.7.0] — 2026-12-23
### Añadido
- **IA para los agentes PF**: en Agentes → Agentes PF pones la clave, eliges el modelo (para todos o por agente) y un tope
  al mes. Es la misma clave de JARVIS. Apagada, trabajan con reglas y plantillas.
- Cada automatización dice qué le falta para funcionar: un conector apagado, la clave de IA o un dato por rellenar.

### Cambiado
- Vuelve el **naranja** como color principal. Los demás colores siguen en Configuración.
- Preguntar la hora ya no pide permiso.
- Actividad e Historial no muestran las consultas que hace la propia pantalla (se pueden ver con una casilla).
- En modo emergencia se sigue viendo el estado de los agentes PF.

### Corregido
- Los formularios de la pantalla de agentes PF se repetían al guardar.
- Las listas numeradas de las respuestas volvían a empezar en 1.
- «Probar» un conector sin sus datos daba un error del servicio en lugar de decir qué falta.

## [1.6.0] — 2026-12-23
### Añadido
- **Agentes PF**: los 14 agentes de PF Digital funcionan dentro de JARVIS, en el mismo equipo y sin servidor. Arrancan
  cuando hacen falta, se paran tras un rato sin uso y se pasan el trabajo entre ellos. Su código no se ha tocado.
- Agente «Equipo PF Digital», que reparte los encargos, y seis herramientas `pf.*`.
- Agentes → Agentes PF: estado real, panel de cada uno, claves de aprobación, datos de la agencia, precios y avisos.
- Las copias de seguridad incluyen los datos de los agentes PF.

## [1.5.0] — 2026-12-23
### Añadido
- **Piloto automático**: escribes objetivos permanentes y JARVIS los repasa en su horario y propone tareas. Apagado por
  defecto, con su propio tope de gasto. Puede encargarlas él si lo permites; lo de riesgo alto sigue pidiendo permiso.
- **Automatizaciones con tus palabras** («el día 25 de cada mes a las 10…») y cadencia mensual.
- **Telegram**: notas de voz (transcritas en tu equipo), órdenes `/status`, `/tasks`, `/report`, `/pause`… y botones
  para aprobar o denegar. Informe diario opcional.
- Panel de cola, preferencias de avisos por canal, aplicaciones propias, catálogo de modelos por papel e instrucciones
  por agente. Niveles de autorización 1, 2 y 3 visibles; el 3 se confirma dos veces.
- Archivos para instalar JARVIS en un servidor ([SERVIDOR.md](SERVIDOR.md)). No se ha contratado ninguno.
- **Jarvis Home**: ocho agentes domésticos (Home Manager, Shopping, Kitchen, Maintenance, Family Assistant, Smart Home,
  Home Finance y Personal Assistant) sobre el mismo núcleo que JARVIS PF. Apagado hasta que un adulto lo activa con PIN.
- Sección **Hogar**: tareas, averías, compra, despensa, precios, menú y recetas, mantenimiento, agenda y personas,
  dispositivos, gastos con gráficos, asistente personal y ajustes.
- Objetivos con dependencias, trabajo en paralelo, revisión, prioridad, historial y «Continuar». Pendientes de PF y Hogar.
- Conector de Home Assistant, Google Tasks y calendarios compartidos. Panel que dice qué falta en cada integración.
- Mapa de agentes con su estado real y ruta `/api/house`, preparada para la casa 3D.
- Temas claro y automático.

### Cambiado
- El conector de CityPulse usa su API real: negocios candidatos, zonas, comparativas, oportunidades e informes.
- Lo que viene de fuera (correos, webs, archivos, avisos de apps) llega a la IA marcado como contenido ajeno, sin
  autoridad para dar órdenes.
- Las horas de las automatizaciones son siempre las de España peninsular, aunque el equipo use otra zona.
- El tope de gasto por tarea (0,50 $ por defecto) ahora se cumple: al llegar, la tarea entrega lo hecho y para.
- Acento azul eléctrico en lugar de naranja (se puede volver a elegir). Inicio y Agentes rehechos con datos reales.
- La memoria distingue general, PF y hogar, y rechaza contraseñas y claves.

### Corregido
- Con dos JARVIS sobre los mismos datos, solo uno ejecuta lo programado.
- La base de datos solo la puede leer el usuario que ejecuta JARVIS (Linux y Mac).

### Al actualizar
- Si usabas Telegram en un **grupo**, hay que volver a autorizarlo en Conectores. Los chats privados siguen igual.
- Google Tasks necesita volver a pulsar «Conectar con Google», porque añade un permiso.

## [1.4.0] — 2026-12-16
### Añadido
- IA local con Ollama: modelos libres en tu propio equipo (gratis, sin Internet, datos privados), con
  herramientas. En el repartidor: primera para los mensajes con datos sensibles (no salen del equipo), primera en
  lo sencillo si el usuario lo elige, y último respaldo gratis cuando no hay Internet o se agotan los demás.
- Configuración → Cerebro → «IA local»: dirección de Ollama, modelos descargados, prueba, sugerencias.
- Ollama en el catálogo de programas instalables (winget / Homebrew).
- Verificado con Ollama real (0.40.22, qwen3:1.7b): respuestas, herramientas y datos sensibles en local. 3 pruebas
  nuevas (256 en total).

### Sin cambios
- Claude (Opus, Sonnet, Haiku), GPT-6.1 Terra y Gemini siguen igual (en la nube; no existen versiones locales).

## [1.3.0] — 2026-11-27
### Añadido
- Versión para Mac (Apple Silicon): `.dmg` y `.zip` arm64 con firma ad-hoc, icono `.icns`, permisos de micrófono,
  Accesibilidad y Automatización; claves en el Llavero; icono en la barra de menús, atajo ⌘⌥J, Dock, «Abrir al
  iniciar sesión» y «Mantener el equipo despierto» (por defecto en Mac).
- Control del equipo en macOS: ventanas (listar, traer al frente, minimizar) y cierre ordenado de apps con
  AppleScript, con los datos como argumentos (sin inyección); explica cómo dar permiso de Accesibilidad.
- Programas en Mac con Homebrew (FFmpeg, VLC, OBS, HandBrake) y FFmpeg en las rutas de Homebrew.
- CI: pruebas también en macOS y generación de la app de Mac. Guía `MAC.md` (instalar, pasar los datos del PC con
  la copia de seguridad, mantenerlo despierto, compilar la app del iPhone). 4 pruebas nuevas (253 en total).

### Sin cambios
- La versión de Windows se genera igual (comprobado).

## [1.2.0] — 2026-11-26
### Añadido
- Conversación por teléfono: JARVIS te llama y podéis hablar, o le llamas tú a su número de Twilio. Twilio
  convierte tu voz en texto, JARVIS responde (con sus herramientas y memoria) y Twilio lo dice con voz española;
  se le puede interrumpir hablando; «adiós» cuelga. Respuestas largas con espera («un momento»). Webhooks
  verificados con la firma de Twilio; solo atiende a tu número; PIN opcional para las llamadas entrantes;
  configuración automática del número. Requiere una dirección pública HTTPS (Tailscale Funnel, solo /phone).

### Corregido
- Con solo la clave de Gemini, las acciones y las tareas medias o complejas se quedaban sin modelo: ahora Gemini
  gratis es el último respaldo en todos los niveles (el más capaz primero). Mensaje claro cuando un mensaje con
  datos sensibles no se envía al modelo gratuito.

## [1.1.0] — 2026-11-26
### Añadido
- Llamadas de teléfono con Twilio: JARVIS te llama (solo a tu número) con voz española; máximo 6 al día;
  llamada automática ante alertas críticas de seguridad (una cada 30 min, desactivable); llamada de prueba.
- El tiempo con Open-Meteo (gratis, sin clave): `weather.forecast`.
- Plantilla «Buenos días por teléfono» a las 7:15 con el tiempo, tu agenda y el correo importante.
- Verificado con tu Gemini real y el tiempo real de Nerja (coste 0); la llamada, con Twilio simulado.
  4 pruebas nuevas (246 en total).

## [1.0.1] — 2026-11-26
### Corregido
- Se aceptan las claves de Gemini con el formato nuevo de Google («AQ.…»), además de «AIza…». Verificado con una
  clave real: conversación con Gemini 3.5 Flash-Lite (coste 0) y uso de herramientas con confirmación.

## [1.0.0] — 2026-11-25
### Añadido
- Fase 12: integración continua en GitHub Actions (pruebas en Linux y Windows reales e instalador NSIS),
  validación integral documentada (`VALIDATION.md`) y manual de usuario (`MANUAL.md`).
- Prueba de humo de las 15 secciones en Chromium (0 errores) y de la app de escritorio empaquetada.

### Cambiado
- Requisitos y costes actualizados con las decisiones del usuario (WhatsApp y Vinted no oficiales, Supabase para
  copias, Tailscale para el iPhone).

## [0.15.0] — 2026-11-25
### Añadido
- YouTube (dentro del conector de Google): canal, tus vídeos, subida reanudable (privada por defecto, siempre con
  confirmación) y miniaturas.
- Estudio de vídeo con FFmpeg (`video.probe/trim/concat/slideshow/thumbnail`) sobre carpetas autorizadas, sin
  sobrescribir; programas instalables con winget (FFmpeg, VLC, OBS, HandBrake; catálogo cerrado, crítico);
  `openshorts.download` para traer clips y publicarlos.
- Spotify (OAuth PKCE sin secreto): qué suena, buscar, poner música, controles, listas.
- Vinted (EXPERIMENTAL, no oficial, con la cookie de tu sesión): bandeja, conversaciones y respuesta con
  confirmación; plantilla alternativa estable por correo.
- Adobe Express (Embed SDK): editor en una página aislada (origen localhost, CSP con nonce) que solo puede guardar
  diseños en tu carpeta con un ticket de 30 min. 9 pruebas nuevas (242 en total; FFmpeg real).

## [0.14.0] — 2026-11-25
### Añadido
- Copias de seguridad (Fase 11): base de datos (copia en caliente), clave maestra y opcionalmente la sesión de
  WhatsApp, cifradas con la frase del usuario (scrypt + AES-256-GCM); verificación con restauración de prueba
  (integridad SQLite); copia diaria automática; retención; restauración en otro equipo (se aplica al reiniciar y
  guarda los datos anteriores); destino externo opcional en Supabase Storage (contenedor privado, solo cifrado).
- Vigilancia de actividad sospechosa: ráfagas de acciones, denegaciones repetidas, intentos de escalada, accesos
  fallidos, dispositivos nuevos, red local activada y auditoría manipulada (comprobación cada hora); modo
  emergencia automático ante lo crítico (desactivable); avisos en app, escritorio y móvil. Migración 9.
- Diagnóstico del sistema (12 comprobaciones, sin secretos), limpieza y optimización (la auditoría nunca se
  borra) y comprobación de actualizaciones en GitHub Releases. 10 pruebas nuevas (236 en total).

## [0.13.0] — 2026-11-25
### Añadido
- iPhone y PWA (Fase 10): vinculación de dispositivos con código de un solo uso y QR, token propio por
  dispositivo (solo su huella SHA-256 en la base de datos), revocación, freno contra fuerza bruta. Migración 8.
- Acceso desde la red local (segundo puerto, misma autenticación, HTTP y WebSocket) y dirección HTTPS pública
  (Tailscale) para el QR.
- Notificaciones push web con claves VAPID propias (avisos de automatizaciones y confirmaciones pendientes).
- PWA instalable: manifiesto, iconos, service worker (interfaz sin conexión, nunca la API), márgenes seguros.
- Proyecto iOS con Capacitor 8 (`apps/mobile`), permisos de micrófono y red local, icono; CORS solo para la app.
- Guía `IPHONE.md`. 8 pruebas nuevas (226 en total).

## [0.12.0] — 2026-11-25
### Añadido
- Automatizaciones (Fase 9): disparadores por hora (días de la semana), intervalo, una vez, WhatsApp recibido
  (filtros por remitente y texto), correo nuevo en Gmail (sondeo cada 5 min, sin disparar por lo antiguo),
  condición del equipo (CPU/memoria > % durante X min) y manual. Acciones con IA (instrucciones + herramientas
  elegidas) o pasos fijos sin IA con plantillas `{{event.*}}`, `{{last}}`, `{{date}}`, `{{time}}`.
- Identidad propia por automatización (`automation:<id>`) con los permisos que el usuario concede al activarla;
  riesgo alto/crítico pide confirmación aunque no haya nadie (la ejecución espera y avisa).
- Historial de ejecuciones con registro paso a paso y coste, reintentos seguros (solo si no hubo efectos),
  límite diario, sin solapes, emergencia → omitidas/canceladas. Migración 7.
- Herramientas `notify.send`, `automations.list` y `automations.propose` (JARVIS propone; el usuario activa).
- Sección Automatizaciones con plantillas y editor; avisos emergentes en la web y notificaciones del sistema en
  el escritorio. 15 pruebas nuevas (218 en total).

## [0.11.0] — 2026-11-25
### Añadido
- Conector Google (Fase 8B) con OAuth 2.0 de escritorio (PKCE, «state» de un solo uso, vuelta a 127.0.0.1):
  Gmail (buscar, leer, borradores, enviar con confirmación siempre y 20/h), Calendar (ver y crear eventos con la
  zona horaria local) y Drive (buscar, leer Documentos/Hojas/Presentaciones como texto, subir desde carpetas
  autorizadas). Token de actualización cifrado; renovación automática; si Google lo revoca, pide reconectar.
- Agenda real de Google Calendar en Inicio. Agentes de productividad e integraciones con Gmail/Calendar/Drive.
- Errores de APIs externas más legibles. 7 pruebas nuevas (203 en total).

## [0.10.0] — 2026-11-25
### Añadido
- Conectores (Fase 8, primera parte): marco común (manifiesto, credenciales cifradas en el almacén, activación solo
  por el usuario, herramientas que solo existen con el conector activado, registro de actividad y errores,
  acciones desde la interfaz). Migración 6 (`connector_log`).
- WhatsApp (no oficial, Baileys): vinculación por QR o código, órdenes desde «Mensaje a ti mismo», leer chats con
  permiso, enviar con confirmación siempre y máximo 15 por hora.
- Telegram (bot oficial, solo el chat autorizado), GitHub, Netlify (publicar una carpeta autorizada) y OpenShorts.
- Canales externos: Telegram y WhatsApp conversan con JARVIS con su propia conversación persistente.
- Sección Conectores; el agente «integraciones» usa los conectores. 11 pruebas nuevas (196 en total).

## [0.9.0] — 2026-11-25
### Añadido
- Multiagente (Fase 7): coordinador, 8 agentes especializados con identidad y permisos propios, Centro de tareas en
  directo, panel de Agentes, «Agentes trabajando» en Inicio, herramienta `agents.delegate`. Migración 5.
- Búsqueda web con Claude (desactivada por defecto) con límite por respuesta y coste contabilizado.
- 10 pruebas nuevas (185 en total) y prueba de una tarea de 3 agentes en el navegador.

### Cambiado
- El bucle de razonamiento se extrae a `ai/loop.ts` y lo comparten la conversación y los agentes.

## [0.8.0] — 2026-11-25
### Añadido
- Memoria (Fase 6): recuerdos con 8 categorías, relaciones, búsqueda híbrida (palabras, fragmentos, significado
  local), sugerencias, reglas de privacidad, herramientas para JARVIS y sección Memoria.
- Migración 4. 11 pruebas nuevas (175 en total). Verificación real del modelo en Node, navegador y escritorio.

### Cambiado
- App de escritorio: dependencias de IA local empaquetadas aparte y sin binarios innecesarios (274 MB).

## [0.7.0] — 2026-11-25
### Añadido
- Proveedores OpenAI (GPT-6.1 Terra, API Responses sin estado) y Google Gemini (nivel gratuito).
- Repartidor automático por dificultad con respaldo entre modelos, pausa de modelos sin cupo y protección de datos
  sensibles; modo «Automático» por defecto.
- Claves por proveedor (`/api/ai/keys/:provider`), etiqueta del modelo en cada respuesta, selector con
  «Automático», tabla del reparto en Configuración.
- 25 pruebas nuevas (164 en total) y prueba en navegador con los tres proveedores simulados.

## [0.6.0] — 2026-11-25
### Añadido
- Voz 100 % local: Whisper base (transformers.js + ONNX WebAssembly en un Web Worker), motor servido por JARVIS,
  descarga del modelo con progreso; elegible frente al reconocimiento del navegador; por defecto en escritorio.
- Palabra de activación «Jarvis» local (detector de voz + Whisper), con orden en la misma frase, pitido,
  pausa mientras JARVIS habla y enrutado desde cualquier sección. Indicador naranja y auditoría.
- 13 pruebas nuevas (139 en total) y pruebas reales con micrófono simulado (navegador y escritorio).

### Corregido
- Detector de voz: un ruido constante ya no se toma por voz (suelo de ruido adaptativo siempre).
- Motor ONNX: se copian todas sus variantes y antes de que Vite indexe `public/`.

## [0.5.1] — 2026-11-25
### Cambiado (petición del usuario: estética de la referencia, en naranja, más holográfica)
- Núcleo rediseñado: esfera de ~3600 partículas en 3D (superficie + volumen) con destellos, anillos de datos,
  corona-ecualizador, órbita punteada, satélites, etiquetas técnicas y barrido radar; flota en el espacio.
- Fondo espacial: estrellas en 3 capas con paralaje, centelleo, estrellas fugaces y nebulosas.
- Capa holográfica: borde de luz que recorre cada panel, esquinas de HUD, entrada con destello, líneas de
  barrido, texto con brillo, haz en el menú activo, transición entre secciones.
- Inicio estilo HUD: núcleo central, subtítulo en directo de la respuesta y barra de órdenes (voz o texto).
- Selector rápido de modelo (Opus / Sonnet / Haiku) en Inicio y Conversación.
- `POST /api/chat` con una conversación inexistente responde 404.

## [0.5.0] — 2026-11-25
### Añadido
- App de escritorio (Electron 45): núcleo integrado, conexión automática, DPAPI, bandeja, Ctrl+Alt+J, inicio con
  Windows, ventana aislada; empaquetado con electron-builder (instalador NSIS para Windows).
- Control del equipo con listas blancas: archivos, aplicaciones, navegador, comandos, procesos y ventanas.
- Sección «Archivos y proyectos» (carpetas, explorador, aplicaciones, comandos); Monitor con uso real de CPU y
  procesos.
- El núcleo puede servir la interfaz (`JARVIS_WEB_DIR`) con CSP.
- 20 pruebas nuevas (126 en total); prueba de la app real y empaquetada con Playwright + Electron.

### Cambiado
- Base de datos: `node:sqlite` en lugar de better-sqlite3 (sin módulos nativos). Requiere Node ≥ 22.13.

## [0.4.0] — 2026-11-25
### Añadido
- Voz: micrófono al pulsar con indicador y auditoría, respuestas habladas frase a frase, interrupción, manos
  libres, modo discreto, lectura de avisos, ajustes de voz/velocidad/tono/volumen.
- ElevenLabs preparado a través del núcleo (desactivado por defecto) con contador de caracteres.
- Migración 3 (`voice_usage`).
- 15 pruebas nuevas (106 en total) y prueba de voz en navegador real.

### Corregido
- El troceado de frases podía cortar dentro de un bloque de código.

## [0.3.0] — 2026-11-25
### Añadido
- Cerebro IA: capa de proveedores, adaptador Anthropic (SDK oficial, streaming, respaldo automático, caché),
  Opus 5.5 por defecto, Sonnet 5.5 y Haiku 5.5 seleccionables, nivel de razonamiento configurable.
- Motor de conversación con herramientas, confirmaciones en el chat, límite de pasos y cancelación.
- Almacén de credenciales cifrado; control de gasto mensual con aviso y bloqueo.
- Herramienta `system.datetime`.
- Interfaz: sección Conversación, panel Cerebro IA en Configuración, gasto del mes en Inicio, «Aprobar siempre».
- 42 pruebas nuevas (91 en total) y prueba en navegador contra API simulada.

### Corregido
- Carrera en la espera de confirmaciones: una decisión muy rápida podía darse por perdida.

## [0.2.0] — 2026-11-25
### Añadido
- Interfaz `@jarvis/web`: identidad naranja/azul oscuro, núcleo visual animado con 8 estados, 15 secciones,
  pantalla de vinculación por token, indicadores de privacidad (micrófono, cámara, pantalla), modo emergencia,
  confirmaciones, permisos, historial de auditoría, monitor del equipo, notificaciones en directo, centro de
  comandos, laboratorio de estados y personalización de apariencia.
- API: `POST /api/permissions/revoke` y `POST /api/permissions/revoke-all`.
- 10 pruebas nuevas (1 del núcleo, 9 de la interfaz).

### Decidido
- Cerebro por defecto: Claude Opus 5.5 (ADR-009).

## [0.1.0] — 2026-11-25
### Añadido
- Núcleo `@jarvis/core`: kernel de módulos, bus de eventos, motor de permisos, registro de herramientas con
  aprobaciones, auditoría encadenada, modo emergencia, API REST + WebSocket con token local.
- Herramienta `system.info`.
- Contratos compartidos `@jarvis/shared`.
- Documentación inicial y 39 pruebas automatizadas.
