# Seguridad de JARVIS

## Implementado (Fase 1) y probado

### Autenticación del núcleo
- Token aleatorio de 256 bits generado en el primer arranque en `<dataDir>/auth-token` con permisos `0600`.
- Todas las rutas salvo `/api/ping` lo exigen (`Authorization: Bearer`; en WebSocket, `?token=`).
- Comparación en tiempo constante (`timingSafeEqual`).
- El núcleo escucha solo en `127.0.0.1` por defecto.

### Principales y ámbitos
Principal = quién actúa: `user`, `core`, `module`, `agent`, `connector`, `automation`.
Ámbito = qué se toca: `accion.subaccion[:recurso]`, p. ej. `fs.read:C:/Users/Ana/Proyectos/x.txt`.
Las concesiones admiten comodín final (`fs.*`, `fs.read:C:/Users/Ana/Proyectos/*`).

### Reglas del motor de permisos
1. **Modo emergencia** → se deniega toda operación con efectos, de cualquier principal (incluido el usuario).
   También cancela las aprobaciones pendientes, y anula las que se aprueben después.
2. **Usuario** → puede actuar directamente; riesgo `high` y `critical` requieren confirmación.
3. **Resto de principales** → necesitan una concesión explícita para *cada* ámbito; si falta una, se deniega.
4. Con concesión, el riesgo `high`/`critical` **siempre** requiere confirmación.
5. **Sin escalada:** solo el usuario concede, revoca, resuelve aprobaciones o cambia el modo emergencia.
   Los intentos de otros principales se rechazan y quedan auditados como `permission.escalation_attempt`.

### Auditoría
- Tabla de solo inserción (triggers SQLite impiden UPDATE y DELETE).
- Cada entrada contiene el SHA-256 de la anterior; `GET /api/audit/verify` detecta cualquier manipulación,
  incluso si alguien elimina los triggers (probado).
- Se audita: arranque/parada, toda invocación de herramienta (con resultado), concesiones, revocaciones,
  aprobaciones y modo emergencia.

### Registros
El logger censura campos `token`, `apiKey`, `password`, `secret` y la cabecera `authorization`.

### Credenciales (Fase 3)
- Almacén cifrado AES-256-GCM (`security/vault.ts`); clave maestra en `<dataDir>/vault.key` (0600).
- La clave API solo entra (`PUT /api/ai/key`); ninguna ruta la devuelve (probado: no aparece en estado, auditoría
  ni salud). La auditoría guarda solo los 4 últimos caracteres.

### Asistente conversacional (Fase 3)
- Actúa como `agent:jarvis`, nunca como el usuario. Sin concesión, pregunta en el chat; con «Aprobar siempre»
  queda una concesión revocable en Seguridad. Riesgo alto/crítico: siempre pregunta.
- Las salidas del modelo (argumentos de herramientas) se validan con zod antes de ejecutar nada.
- Límite de gasto y de pasos; el modo emergencia corta respuestas en curso y cancela confirmaciones.
- Las instrucciones de sistema obligan a la honestidad: no afirmar acciones no realizadas ni capacidades inexistentes.

### Voz y micrófono (Fase 4)
- El micrófono solo se abre por acción del usuario (o en manos libres, que el usuario activa y queda auditado).
- Indicador rojo en la barra superior y en el chat, con el servicio que procesa el audio.
- Auditoría: `voice.mic_on`, `voice.mic_off`, `voice.mic_denied`, `voice.handsfree_on/off`.
- Nada de audio continuo hacia fuera; sin palabra de activación en el navegador.
- ElevenLabs: clave cifrada en el núcleo, desactivado por defecto, contador de caracteres enviados.

### Control del equipo (Fase 5A)
- Listas blancas de carpetas (solo lectura o lectura/escritura), aplicaciones y comandos; solo el usuario las edita
  y cada cambio se audita.
- Protección de rutas frente a `..`, rutas absolutas externas y enlaces simbólicos (probado).
- Sin shell; argumentos fijos; tiempo máximo y salida recortada en comandos.
- Riesgos: leer bajo · crear medio · modificar/mover/borrar/cerrar apps/comandos alto (siempre confirmación).
- Papelera de JARVIS y copia previa a cualquier modificación.

### App de escritorio (Fase 5A)
- Ventana aislada sin Node; navegación externa bloqueada; CSP; token efímero; micrófono solo para JARVIS.
- Clave maestra con DPAPI (Windows). Modo emergencia accesible desde la bandeja.

### Voz local y palabra de activación (Fase 5B)
- Whisper se ejecuta en el equipo; el audio no se envía a ningún servicio. Solo se descargan los pesos del modelo.
- Con la palabra de activación el micrófono queda abierto: indicador naranja permanente, activación y detección
  auditadas (`voice.wake_on/off`, `voice.wake_detected`), desactivable en un clic. Las frases que no empiezan por
  «Jarvis» se descartan sin guardarse.
- CSP: `wasm-unsafe-eval` (WebAssembly) y conexión a Hugging Face solo para descargar el modelo.

### Varios proveedores (0.7)
- Claves de Anthropic, OpenAI y Google en el almacén cifrado; ninguna ruta las devuelve.
- Nivel gratuito de Google: puede usar las conversaciones para mejorar sus productos. Desactivable; y los mensajes
  con datos sensibles (contraseñas, banco, salud, documentos de identidad…) nunca se le envían.
- OpenAI en modo sin estado (`store: false`): no se guardan respuestas en sus servidores.

### Memoria (Fase 6)
- Todo en local (SQLite y modelo de significado); los textos no salen del equipo salvo cuando el modelo de IA los
  recibe al buscar (y lo personal solo con permiso explícito cada vez).
- El usuario ve, edita y borra todo lo que JARVIS recuerda; las deducciones quedan como sugerencias.
- Detección de datos sensibles al guardar; auditoría sin contenido.

### Multiagente (Fase 7)
- Identidad propia por agente, herramientas acotadas, permisos independientes y sin escalada.
- Herramienta fuera de la lista de un agente → denegada aunque el modelo la pida.
- Emergencia: cancela tareas en curso y bloquea la creación de nuevas.

### Conectores (Fase 8)
- Apagados por defecto; solo el usuario los configura y activa (la activación prueba las credenciales).
  Los no oficiales (WhatsApp) exigen además marcar «Entiendo los riesgos».
- Credenciales en el almacén cifrado (`connector.<id>.<campo>`); nunca salen por la API (solo «configurado»).
- Sus herramientas no existen (ni se ofrecen a la IA) mientras el conector está apagado.
- Riesgos: leer = bajo/medio (pide permiso), publicar una issue o una web = alto (confirma cada vez), enviar un
  WhatsApp = crítico (confirma siempre, aunque se haya «aprobado siempre») con máximo 15 por hora.
- Netlify solo publica carpetas autorizadas; la ruta se valida antes de pedir confirmación.
- Órdenes remotas: Telegram solo desde el chat autorizado por el usuario; WhatsApp solo desde «Mensaje a ti mismo»
  y nunca desde mensajes de otras personas. Las respuestas de JARVIS llevan prefijo y se ignoran (sin bucles).
  Las acciones con efectos siguen necesitando confirmación en la app. En emergencia no se ejecutan órdenes remotas.
- WhatsApp: los mensajes recibidos solo se guardan en memoria (no en disco); la sesión de vinculación está en
  `dataDir/whatsapp-session` (permisos 0700) y se borra al desvincular.
- Registro de actividad por conector (`connector_log`) además de la auditoría encadenada.
- Google: OAuth con cliente propio del usuario, PKCE S256 y «state» aleatorio de un solo uso (10 min); la vuelta
  (`/oauth/google/callback`) es la única ruta sin token de JARVIS y solo acepta un «state» emitido por el núcleo;
  página de respuesta con CSP `default-src 'none'`. Permisos mínimos (Gmail lectura + redactar, eventos de
  Calendar, Drive lectura + archivos creados por JARVIS). Token de actualización cifrado; el de acceso solo en
  memoria; «Desconectar» lo revoca en Google. Enviar correo = crítico (siempre confirma, 20/h); por defecto JARVIS
  prepara borradores.

### IA local (1.4)
- Con Ollama configurado, los mensajes con datos sensibles van primero al modelo local y nunca a Gemini gratis.
- Ollama escucha por defecto solo en 127.0.0.1; la dirección y el nombre del modelo se validan.

### Conversación por teléfono (1.2)
- Los webhooks (/phone/*) son las únicas rutas públicas a través del túnel; cada petición se verifica con la firma
  HMAC de Twilio (Auth Token) y el Account SID. Se rechazan las llamadas de cualquier número que no sea el tuyo.
- El número de quien llama se puede falsificar: para las llamadas entrantes se recomienda PIN (4-8 cifras,
  3 intentos). Las salientes (las inicia JARVIS hacia tu número) no lo piden.
- Por teléfono, todo lo que necesite confirmación se queda pendiente en la app; en emergencia no atiende órdenes.
- Túnel recomendado: Tailscale Funnel en el puerto 8443 y solo la ruta /phone (la interfaz no queda pública).

### Llamadas de teléfono (1.1)
- Solo puede llamar al número del propietario configurado (la herramienta no acepta otro destino); máximo 6
  llamadas al día; llamadas por alertas críticas como mucho una cada 30 min. Riesgo medio (cuesta dinero): una
  automatización activada no pide confirmación cada mañana, pero sí necesita que el usuario la active.
- El token de Twilio se guarda cifrado; el mensaje se escapa antes de enviarlo (TwiML).

### Conectores añadidos (0.15)
- YouTube: subir es crítico (confirma siempre), privado por defecto; solo archivos de carpetas autorizadas.
- Programas: solo un catálogo cerrado (FFmpeg, VLC, OBS, HandBrake) desde winget; instalar es crítico.
- Vídeo: FFmpeg sin shell, entradas y salidas dentro de carpetas autorizadas, nunca sobrescribe.
- Vinted: no oficial; la cookie de sesión se guarda cifrada; responder es crítico.
- Adobe Express: el SDK de Adobe se ejecuta en otro origen (localhost) sin acceso al token de JARVIS; la página
  solo puede guardar exportaciones (PNG/JPG/PDF/MP4) en la carpeta elegida con un ticket temporal.

### Copias de seguridad y vigilancia (Fase 11)
- Copias cifradas con la frase del usuario (scrypt N=2^15 + AES-256-GCM autenticado); la frase se guarda en el
  almacén cifrado para las copias automáticas. Incluyen la clave maestra (protegida por la frase) para poder
  restaurar en otro equipo. Archivos 0600 en carpeta 0700. Cada copia se verifica descifrándola y abriendo su
  base de datos (`integrity_check`).
- Supabase (opcional): solo sube el archivo cifrado a un contenedor privado; la clave de Supabase se guarda
  cifrada y nunca sale por la API.
- Restaurar exige al usuario y se aplica al arrancar; la base de datos anterior se conserva aparte.
- Vigilancia: reglas explicables con ventanas de tiempo; alertas guardadas y notificadas; ante lo crítico, modo
  emergencia automático (configurable). Auditoría verificada cada hora.
- Diagnóstico sin secretos; la limpieza nunca borra la auditoría.

### Dispositivos y acceso remoto (Fase 10)
- Sin contraseñas: vincular requiere un código de 8 caracteres (alfabeto sin ambigüedades, ~40 bits) generado en
  un dispositivo ya autorizado; válido 10 min, un solo uso, 5 intentos. Cada dispositivo recibe un token de
  256 bits; en la base de datos solo se guarda su SHA-256. Revocación individual inmediata.
- Freno de fuerza bruta: 10 fallos (token o código) desde una IP en 10 min → 429 durante 10 min.
- El núcleo solo escucha en 127.0.0.1. «Red local» abre un segundo puerto en 0.0.0.0 (HTTP sin cifrar; aviso al
  activarlo). Para fuera de casa se recomienda Tailscale (`tailscale serve`): HTTPS y red privada, nada expuesto.
- CORS solo para la app nativa (`capacitor://localhost`); la web la sirve el propio núcleo (mismo origen).
- Push: claves VAPID propias (privada cifrada en el almacén); solo título y texto breve; solo servicios push de
  navegadores (Apple, Google, Mozilla, Microsoft); las suscripciones caducadas se borran.
- El service worker nunca guarda en caché la API ni datos: solo los archivos de la interfaz.
- App iOS: ATS solo permite HTTP hacia la red local (`NSAllowsLocalNetworking`).

### Automatizaciones (Fase 9)
- Solo el usuario crea, edita, activa, ejecuta y borra; JARVIS y los agentes solo proponen (quedan desactivadas).
- Identidad `automation:<id>`; al activar, el usuario ve y concede exactamente los permisos de las herramientas
  elegidas (y los del disparador). Editar retira los permisos; borrar los revoca.
- Riesgo alto o crítico: la ejecución se detiene, avisa y espera la confirmación (caduca a los 10 min).
- Una automatización no puede crear automatizaciones ni encargar tareas a agentes (sin escalada encadenada).
- Con IA: intervalo mínimo 30 min y límite diario de ejecuciones (coste acotado; además del presupuesto mensual).
- Reintentos solo si la ejecución fallida no llegó a hacer nada con efectos.
- Emergencia: cancela las ejecuciones en curso y omite las nuevas.

### Jarvis Home
- Apagado por defecto. Un adulto lo activa con su PIN y ve antes los permisos que recibe cada agente; al desactivarlo
  se retiran. No existe ninguna herramienta que compre, pague o mueva dinero.
- Los agentes PF no llegan a los datos del hogar ni los del hogar a los de empresa: lo impide el registro de herramientas.
- Cada persona tiene marcado qué comparte. Lo que no comparte no llega a los agentes; las alergias se respetan en los
  menús sin mostrarlas.
- Cerraduras, alarma, persianas, agua y fichas familiares: confirmación y PIN de adulto, lo pida quien lo pida.
- Home Assistant: solo los dispositivos autorizados en el conector; el token va cifrado.
- La memoria rechaza contraseñas y claves. Los datos del hogar no van a modelos gratuitos salvo permiso expreso.

### Piloto automático, Telegram y contenido ajeno (1.5.0)
- El piloto automático no tiene herramientas: propone. Lo que se encarga usa los permisos normales de cada agente.
- Telegram obedece a una persona concreta, no a un chat. Lo crítico pide dos pulsaciones; lo que exige PIN de adulto no
  se aprueba por Telegram. Una confirmación caduca a los 10 minutos.
- Notas de voz: máximo 5 minutos y 20 MB, transcritas en el equipo; los archivos temporales se borran.
- El texto de correos, webs, archivos, apps y avisos llega a la IA marcado como ajeno. Reduce el riesgo de que alguien
  cuele órdenes, pero no lo elimina: por eso todo lo que tiene efectos sigue pasando por permisos y confirmaciones.
- Servidor: el contenedor corre sin privilegios y su puerto solo escucha en 127.0.0.1. No hay que abrirlo a Internet.
  La clave maestra se guarda en el volumen de datos: quien administre el servidor podría leerla.

### Agentes PF (1.6.0)
- Escuchan solo en 127.0.0.1. No heredan las variables de JARVIS: cada uno recibe únicamente lo suyo. La clave de
  Resend va solo a PF EMAIL SENDER.
- La clave de CityPulse no llega a ningún agente (1.9.0): PF CONTACT RESEARCHER y PF RESEARCH preguntan a JARVIS, que solo
  deja pasar consultas de lectura y pone la clave.
- La puerta comprueba la dirección exacta, el origen y la sesión (cookie `HttpOnly`, `SameSite=Strict`, 12 horas).
- Las claves de aprobación pasan por la consola del propio agente, que guarda solo su huella. JARVIS no las guarda, no
  las registra y rechaza cualquier petición de la IA o de otro agente que lleve una.
- PF EMAIL WRITER no pide clave para aprobar un borrador: por eso esa operación está cerrada a la IA y a los agentes.
- El modo emergencia los para y no arrancan hasta quitarlo. Si JARVIS se cierra de golpe, se cierran con él.
- Límite: un programa malicioso con tu misma sesión del equipo podría leer sus archivos, como los de JARVIS.
- IA de los agentes (1.7.0): la clave del proveedor se queda en JARVIS y no llega a sus procesos. Lo que redactan viaja al
  proveedor elegido; con Gemini gratis, Google puede usarlo, y la pantalla lo avisa. El gasto queda registrado por agente.

### Bloqueo, palmada y Mi cerebro (2.0.0)
- El bloqueo está apagado hasta que el usuario crea su PIN (6 a 12 cifras) o contraseña (8 o más). Se guarda su hash con sal.
- Con bloqueo, tener el token no basta: cada ventana necesita su sesión. Sin ella, la API responde 423 y el WebSocket se cierra.
- Huella y cara: WebAuthn. A JARVIS solo llegan una clave pública y una firma; el dato biométrico no sale del dispositivo. En
  el Mac se usa Touch ID del sistema. Si el dispositivo no lo tiene, se dice y queda el PIN.
- A partir del quinto fallo hay que esperar 1, 2, 4… hasta 60 minutos, también tras reiniciar.
- La palmada solo lleva de reposo a la pantalla de desbloqueo. La máquina de estados no tiene ningún paso de un sonido a
  «preparado». No se graba ni se envía audio; se registra la hora.
- Olvido del PIN: solo desde el propio equipo, arrancando con `JARVIS_RESET_LOCK=1`. El bloqueo protege la app, no los
  archivos: quien use tu sesión del Mac podría leerlos. Para eso están la contraseña del Mac y FileVault.
- Lo que JARVIS hace solo (automatizaciones, avisos, Telegram autorizado) sigue con la pantalla bloqueada.
- Mi cerebro: lo privado no llega a ninguna IA sin confirmarlo cada vez. Las IAs pueden leer lo demás y proponer datos, que
  quedan por aclarar; no pueden cambiar ni borrar. Cada lectura queda apuntada. No guarda contraseñas ni claves.
- La exportación de Mi cerebro no va cifrada. Las copias de seguridad, sí.
- Visión no usa Gemini gratis y no guarda las imágenes. Constructor trabaja sobre una copia y aplicar los cambios es del usuario.

## Pendiente (con fase prevista)
| Medida | Fase |
|---|---|
| Clave maestra en iOS (Keychain) | 10 |

## Normas para desarrolladores
- Nunca incluir claves en el código ni en `.env` versionados.
- Toda capacidad nueva con efectos se expone como herramienta con `risk`, `sideEffects` y `permissions` honestos.
- Las herramientas que reciben rutas deben normalizarlas (absolutas, sin `..`, resolviendo enlaces) **antes**
  de construir el ámbito.
- No ejecutar comandos construidos a partir de texto externo sin validación con lista blanca.

## Informar de vulnerabilidades
Abrir una incidencia privada en el repositorio o contactar con el propietario.
