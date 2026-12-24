# Funciones avanzadas de Órbita

Esta guía describe las funciones añadidas en la actualización avanzada: qué hace cada una, dónde vive el código, qué datos salen del dispositivo y qué hace falta configurar.

Ninguna de estas funciones modifica tu planificación sin permiso. Cuando algo cambia, se ve antes, se confirma y, donde tiene sentido, se puede deshacer.

## Dónde encontrar cada cosa

| Función | Pantalla | Atajo (web) | Código principal |
|---|---|---|---|
| Reorganizar el día | Planificar → Reorganizar | `Alt+P` | `src/domain/planning.ts` (`proposeDayPlan`) |
| Subtareas (con IA) | Formulario del recordatorio → Subtareas | — | `src/ui/components/SubtasksEditor.tsx`, `src/ai/tools.ts` (`decomposeTask`) |
| Memoria | Ajustes → Memoria | — | `src/domain/memory.ts` |
| Perfiles | Perfiles y objetivos (píldora del inicio) | `Alt+Mayús+1…5` | `src/domain/profiles.ts` |
| Modo viaje | Herramientas → Modo viaje | — | `src/domain/trips.ts`, `src/app/trips/` |
| Escáner | Herramientas → Escáner | — | `src/ai/tools.ts` (`scanDocument`), `netlify/functions/extract.ts` |
| Importador | Ajustes → Importar | — | `src/domain/importer.ts` |
| Paleta de comandos | En cualquier pantalla | `Ctrl+K` / `⌘K` | `src/ui/commands.ts`, `src/ui/components/CommandPalette.tsx` |
| Predicción de sobrecarga | Planificar → Carga (y aviso en el inicio) | — | `src/domain/planning.ts` (`forecastLoad`) |
| ¿Qué hago primero? | Planificar → ¿Qué primero? (y bloque del inicio) | `Alt+D` | `src/domain/planning.ts` (`rankNext`) |
| Automatizaciones | Ajustes → Automatizaciones | — | `src/domain/automations.ts`, `src/services/AutomationEngine.ts` |
| Copias de seguridad | Ajustes → Copias de seguridad | — | `src/data/backup.ts`, `src/services/BackupService.ts` |

El **Centro de control** (`/tools`) reúne todas las funciones. En pantallas anchas (≥ 1000 px) aparece una **barra lateral** con navegación, búsqueda, herramientas y el selector de perfil. En el móvil se mantiene la barra inferior.

## 1. Reorganizar el día

- **Qué detecta**:
  - Solapamientos según la duración de cada tarea (si no indicas duración, se calculan 30 min y se marca como «estimado»).
  - Horas que ya pasaron.
  - Tareas fuera de tu jornada.
  - Tareas atrasadas.
- **Qué no mueve**: las tareas con **horario fijo** (candado) ni las que se repiten.
- **Cómo coloca lo demás**: la prioridad más alta elige hueco primero. Un solapamiento se resuelve con el hueco libre **más cercano a su hora**. Si no cabe, se propone pasarla a mañana.
- **Cómo lo ves y decides**:
  1. Ves una comparación **antes → propuesta** con el motivo de cada cambio.
  2. Puedes desmarcar cambios sueltos.
  3. Pulsas **Aplicar**, que pide confirmación, o **Rechazar**.
  4. Después de aplicar tienes **Deshacer**.
- Todo se calcula en el dispositivo. No se envía nada a la IA.

## 2. Subtareas

- Puedes añadir, editar, completar, reordenar (subir y bajar) y borrar subtareas. El progreso `x/y` se ve en la lista.
- **Dividir con IA** manda solo el título y las notas de esa tarea a Gemini, a través del servidor. La respuesta se valida (máximo 12 pasos y longitud limitada). Te la enseña como **propuesta** con casillas, y solo se añade lo que marcas.

## 3. Memoria

- Guarda preferencias, rutinas y datos que escribes tú. También puede **sugerir** recuerdos a partir de tus hábitos, por ejemplo la hora habitual de una categoría. Una sugerencia solo se guarda si pulsas «Recordar».
- Cada recuerdo se puede editar, desactivar y borrar. También puedes borrarlos todos de una vez.
- El interruptor general «Usar la memoria con la IA» decide si los recuerdos activos se añaden como contexto, con un máximo de 1500 caracteres, cuando **tú** pides algo a la IA. Con el interruptor apagado no se envía nada.
- La memoria se guarda en el dispositivo y, si la copia en tu cuenta está activada, en la tabla `user_docs`. Solo tú puedes leerla (RLS).

## 4. Perfiles

- Hay cinco perfiles: Personal, Trabajo, Estudios, Familia y Viajes.
- Cada perfil tiene:
  - Color.
  - Categorías preferidas, que salen primero en el formulario.
  - Prioridad y hora por defecto.
  - Objetivos semanales o mensuales: automáticos (tareas completadas) o manuales.
  - Estadísticas: pendientes, atrasadas, hechas en 7 y en 30 días, y gráfico de los últimos 7 días.
- **Perfil activo**: «Todos» o uno concreto. Filtra el inicio y el planificador, y es el perfil que reciben los recordatorios nuevos. Se cambia desde la píldora del inicio, la barra lateral, la paleta o `Alt+Mayús+1…5`.

## 5. Modo viaje

- Cada viaje guarda nombre, destino y fechas, más:
  - Transportes.
  - Reservas.
  - Lista de equipaje.
  - Documentos (como lista de comprobación).
  - Actividades, de las que puedes crear recordatorios con un toque.
  - Recordatorios vinculados.
  - Notas.
  - Una **cuenta atrás**.
- **Órbita no consulta aerolíneas ni hoteles y no inventa reservas.** Todo lo escribes tú.
- **Plan con IA**:
  - Se envían el destino, las fechas, los transportes y reservas sin localizadores ni referencias, y las actividades.
  - La respuesta se valida: los días quedan dentro de las fechas del viaje.
  - Es una sugerencia que puedes guardar, añadir a la maleta o descartar.

## 6. Escáner de documentos

- Formatos admitidos: **JPG, PNG y PDF**, hasta 4 MB. El tipo se comprueba por los **bytes del archivo** («números mágicos»), no por la extensión. El servidor vuelve a comprobarlo.
- **Qué se envía y cuándo**: el archivo solo se envía cuando pulsas «Analizar». Va cifrado (HTTPS) a la función `/api/v1/extract`, que exige sesión iniciada, aplica el límite de uso de IA y se lo pasa a Gemini. **No se guarda** ni en el servidor ni en la base de datos.
- **Lo que ves después**:
  - Una vista previa editable de las fechas, citas, plazos y eventos detectados.
  - Lo que la IA marca con poca confianza aparece desmarcado.
  - Tú eliges qué se crea.
- **Configuración**: usa la misma `GEMINI_API_KEY` del servidor. Si falta, la app muestra «La IA no está configurada en el servidor».

## 7. Importador

- **CSV**: detecta `,` `;` o tabulador y entiende comillas. Reconoce cabeceras en español e inglés (título/title, fecha/date, hora/time, notas, categoría, prioridad…) y fechas `DD/MM/AAAA`, `AAAA-MM-DD` y horas con am/pm.
- **JSON**: acepta una lista directa, o `items`, `tasks` o `reminders`. También admite el formato de copia de Órbita para recordatorios sueltos.
- **ICS (calendario)**: lee eventos y tareas (`VEVENT` y `VTODO`). Convierte las horas UTC a tu hora local. Entiende `RRULE` diaria, semanal (por días) y mensual. Omite lo cancelado o completado.
- **Antes de crear nada**:
  1. Ves una vista previa editable de título, fecha, hora y prioridad.
  2. Aparecen avisos por fila y la **detección de duplicados**: mismo título y misma fecha que algo que ya existe o que se repite en el archivo.
  3. Puedes seleccionar todo o nada.
  4. Confirmas.
- Límites: 5 MB y 2000 filas.
- **No hay integraciones directas con otras apps.** Para traer datos de Google Calendar, Todoist, etc., exporta desde esa app a CSV o ICS e impórtalo.

## 8. Paleta de comandos y atajos

- `Ctrl+K` o `⌘K` abre la paleta. Desde ella puedes:
  - Buscar recordatorios por título.
  - Crear recordatorios.
  - Ir a cualquier pantalla.
  - Cambiar de perfil o de tema.
  - Sincronizar.
  - Crear una copia.
- Se navega con las flechas, `Intro` ejecuta y `Esc` cierra.
- **Ajustes → Comandos y atajos**: cada acción admite un atajo propio. Se graba pulsando las teclas y la app avisa si choca con otro. «Restablecer» vuelve a los de serie. La pantalla incluye también la guía de frases del asistente de voz.
- En el móvil, la paleta se abre con «Buscar» en el inicio o en el Centro de control.

## 9. Predicción de sobrecarga

- Mira los próximos 7 días y suma los minutos de cada uno: los que indicaste más 30 min por cada tarea sin duración. Compara el total con tu capacidad diaria, configurable en Planificar.
- Clasifica cada día como libre, equilibrado, intenso o sobrecargado. Tiene en cuenta las tareas importantes y las horas que coinciden.
- Los consejos usan un tono **neutro**, del estilo «El jueves tiene más de lo que suele caber. Si quieres, mueve…». Cuando sugiere mover algo, siempre propone una tarea movible de menor prioridad hacia el día más ligero. **Mover** pide confirmación.

## 10. ¿Qué hago primero?

- Para ordenar las tareas tiene en cuenta:
  - Lo atrasado.
  - Si es para hoy y cuánto falta.
  - La prioridad.
  - Los exámenes.
  - Las subtareas empezadas.
  - Las tareas cortas.
- Cada sugerencia explica sus **motivos** y muestra el siguiente paso, que es la primera subtarea pendiente.
- **Preguntar a la IA** es opcional: manda solo las tareas de la lista (título, fecha, hora, prioridad y motivos) para pedir una segunda opinión.

## 11. Automatizaciones

Cada regla tiene un nombre, un **cuándo**, unas condiciones opcionales (**solo si**: perfil, categoría, prioridad o texto del título) y un **entonces**.

| Cuándo | Acciones disponibles |
|---|---|
| Al crear un recordatorio | cambiar prioridad, asignar perfil, poner duración, añadir subtareas, fijar horario, crear seguimiento |
| Al completar un recordatorio | crear seguimiento («Revisar {titulo}» dentro de N días a una hora) |
| Cada día a una hora | pasar a hoy lo atrasado · **subir la prioridad de lo que vence en N días** · **sugerir nueva fecha a lo atrasado** (solo sugiere: lo anota en el historial y no mueve nada) |

- Cada regla se puede activar o desactivar, editar y borrar.
- Cada regla guarda su **historial**, con las últimas 20 ejecuciones y su resultado. Las reglas diarias tienen «Ejecutar ahora», que pide confirmación.
- Los cambios que hace una regla **no disparan otras reglas**, así que no hay bucles.
- **Límite honesto**: las reglas se ejecutan **mientras Órbita está abierta**. Las diarias se ponen al día al abrir la app ese día.
- Los avisos de cada recordatorio a su hora ya los envía el sistema de notificaciones de siempre. No hay un «servidor de reglas» en la nube.

## 12. Copias de seguridad

- **Copia automática diaria** en el dispositivo. Se guardan las 5 últimas y se puede desactivar.
- **Copia manual**:
  - En el dispositivo.
  - En tu cuenta: tabla `user_backups`, se guardan las 20 últimas, con RLS y escritura solo por el propio usuario.
  - Como **archivo descargable**.
- **Integridad**: cada copia lleva una huella **SHA-256**.
  - En la nube, la base de datos **rechaza** cualquier copia cuya huella no coincida con el contenido.
  - Al restaurar se vuelve a calcular la huella. Si no coincide, no se restaura.
- **Restaurar**:
  1. Muestra un resumen de la copia (fecha y contenido) y **pide confirmación**.
  2. Antes de aplicar nada crea una copia «antes de restaurar».
  3. Si algo falla, vuelve atrás automáticamente.
  4. Lo restaurado se sincroniza como el estado más reciente, para que la sincronización no lo deshaga.
- Las copias **no** incluyen contraseñas, claves ni tokens.

## Base de datos (Supabase)

La migración `supabase/migrations/20261210090000_orbita_v2.sql` es aditiva: no borra ni renombra nada. Añade:

- **`reminders.extra`** (jsonb): perfil, duración, horario fijo, subtareas y viaje. El RPC `sync_exchange` lo transporta.
- **`user_docs`**: perfiles, objetivos, memoria, reglas y viajes, como documentos JSON por usuario.
  - Clave `(user_id, kind, id)`.
  - Tamaño máximo de 256 KB.
  - «Gana el último cambio» y los borrados quedan como marcas.
  - Solo es accesible mediante el RPC `docs_exchange`, que usa `auth.uid()`.
- **`user_backups`**: copias en la nube.
  - Comprobación de huella SHA-256 en un trigger.
  - Recorte automático a 20 copias.
  - El usuario solo puede leer y borrar las suyas.
  - El acceso directo de escritura está cerrado.

Todas las tablas tienen **RLS**. Se comprobó con dos usuarios de prueba que uno no puede ver ni escribir lo del otro.

## Variables del servidor

No hacen falta variables nuevas. El escáner usa `GEMINI_API_KEY` y el mismo límite de uso que el resto de la IA, `AI_HOURLY_LIMIT` (opcional, 120 peticiones por hora y usuario por defecto). Las claves nunca llegan a la app.

## Pruebas realizadas

- **Pruebas unitarias**: 182 en Jest. Cubren el planificador, la carga y el orden, el importador (CSV, JSON e ICS), los perfiles, objetivos y memoria, el motor de automatizaciones (crear, completar, sin bucles, reglas diarias), los viajes, las copias (integridad, restaurar y deshacer, copia diaria, límite local) y la validación de las respuestas de la IA.
- **Pruebas de extremo a extremo** con Playwright sobre la versión web compilada, en móvil (400 px) y escritorio (1280 px), en tema oscuro y claro:
  - Inicio de sesión real contra Supabase.
  - Crear un recordatorio con perfil, duración y subtareas.
  - Inicio con prioridades.
  - Paleta `Ctrl+K` con búsqueda.
  - Reorganizar y aplicar con deshacer.
  - Carga y «¿Qué primero?».
  - Perfiles, memoria, automatizaciones (plantilla), viajes, importación de CSV con vista previa, escáner, copias (copia automática creada), atajos, Centro de control, ajustes, agenda y asistente.
  - Sin errores en la consola.
- **No probado aquí**: el escáner con un documento real contra Gemini (necesita la clave del servidor en producción) y las automatizaciones en un teléfono físico.

## Publicación actual (Ample + Supabase)

Netlify dejó de desplegar por falta de créditos. La web vive ahora en **https://orbita-recordatorios.ample.run**:

- **Ample** ejecuta `server/orbita-web/server.mjs`, que hace tres cosas:
  - Sirve la web compilada (`expo export`). Las carpetas `assets/node_modules` se suben como `assets/_nm`, porque Ample descarta las carpetas llamadas `node_modules`.
  - Reenvía `/api/v1/generate` y `/api/v1/extract` a Supabase.
  - Envía los avisos push.
- **Supabase**:
  - Función `orbita-ai` (`supabase/functions/orbita-ai`) para la IA y el escáner. La clave de Gemini va en *Edge Functions → Secrets → `GEMINI_API_KEY`*.
  - Tarea `pg_cron` llamada `orbita-push-tick`, que cada minuto llama a `POST /api/v1/push/tick` con `pg_net`. Ese disparador no lleva secreto: solo envía los avisos que ya tocan, y como mucho una vez cada 20 s.
- **Variables de Ample** (cifradas): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` y `PUSH_CRON_SECRET`. En Supabase solo se guarda la huella SHA-256 del secreto, en `private.push_config`.

**Alarma de los urgentes**: un recordatorio con prioridad *Urgente* insiste a su hora y 1, 2, 3 y 5 minutos después (`ALARM_RINGS`), hasta que se completa, se pospone o se para. El servidor envía cada aviso 3 veces seguidas con la misma etiqueta.
- *Con la app abierta*: pantalla de alarma (`/alarm/[id]`) con el átomo de Órbita, la hora, el título y un sonido que sube de volumen.
- *Con la app cerrada*: aviso del sistema con el icono de Órbita; al tocarlo se abre la alarma. **Límites de una web instalada**: no puede elegir el sonido (usa el de notificaciones del móvil), ni sonar sin parar, ni saltarse el modo silencio o de concentración, ni abrirse sola. En Android además muestra una imagen grande; iOS no la admite. Para eso haría falta la app nativa.
- Se prueba en Ajustes → Notificaciones → *Probar la alarma*.

**Asistente**: guarda la conversación en el dispositivo (hasta 60 turnos u 80.000 caracteres) y la usa como contexto; atiende hasta 25 órdenes en un mensaje y las confirma juntas; guarda en *Memoria* los datos duraderos avisando y con *Deshacer*. La agenda solo se envía si se da permiso (sin notas). El dictado no tiene corte de 15 s: termina tras 3,5 s de silencio (máximo 5 minutos).

**Modelos de IA**: el asistente prueba `GEMINI_SMART_MODELS` (por defecto `gemini-3.8-flash,gemini-3.6-flash`) y después los ligeros. Si uno falla o tarda más de 9 s, se pregunta también al siguiente y gana el primero que contesta. Variable opcional en los secretos de Supabase.
