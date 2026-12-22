# PF CLIENT SUPPORT

Agente de **atención al cliente** de PF Digital, pensado para integrarse en JARVIS. Organiza las consultas e incidencias de los clientes, prepara borradores de respuesta y coordina a quien tiene que resolverlas.

> **No envía nada.** Cada respuesta la aprueba una persona con su clave. Después la envía ella misma, desde su correo o canal habitual, y registra el envío. El agente no tiene ninguna conexión de envío (ni email, ni WhatsApp, ni SMS).

## Qué hace

| Función | Cómo |
|---|---|
| Registrar consultas e incidencias | `POST /v1/tickets` o el panel. Canal: email, WhatsApp, teléfono, formulario, reunión u otro |
| Clasificar por cliente, proyecto, categoría y prioridad | Reglas deterministas con motivos visibles. Se pueden corregir a mano y queda la clasificación automática al lado |
| Consultar documentación autorizada | Solo documentos **autorizados con la clave**. Cada consulta ve la documentación general, la de su cliente y la de su proyecto, y nada más |
| Preparar respuestas claras y personalizadas | Plantillas por categoría con el nombre de pila (si se dio), fragmentos de la documentación citados y lo confirmado por el responsable. La IA es opcional (ver abajo) |
| Detectar cuándo falta información | Preguntas según la categoría: página, momento, dispositivo, pasos, captura, proyecto… Se añaden al borrador |
| Asignar al responsable | Agente (PF PROJECT MANAGER, PF QUALITY, PF FINANCE…) o persona. Por defecto, el responsable del proyecto |
| Historial de cada consulta | Mensajes, cambios, asignaciones, borradores y sus versiones, aprobaciones y rechazos, con fecha y autor |
| Estados | nueva → pendiente → en curso → esperando respuesta → resuelta. Resolver exige explicar la resolución y reabrir, un motivo |
| Resúmenes para el usuario | `GET /v1/summary.txt` y la pestaña Resumen |
| Consultas repetidas y mejoras de documentación | Repetidas: solo dentro del mismo cliente (30 días). Temas que se repiten (3 o más en 90 días) generan una propuesta de guía |
| Tiempos de resolución | Primera respuesta y resolución, medianas y medias por prioridad. Si no hay casos, se muestra «sin datos», nunca 0 |
| Exportación | JSON y CSV (`;`, UTF-8 con BOM). También la exportación de **un solo cliente** |

## Límites y garantías

- **Sin envíos automáticos.** El flujo es borrador → pendiente de aprobación → aprobada (clave + huella del texto) → enviada. «Enviada» es solo el registro de que **una persona** la envió. Para registrarlo, el texto tiene que ser exactamente el aprobado.
- **Editar anula la aprobación.** Cualquier cambio en un borrador aprobado lo devuelve a borrador.
- **No inventa soluciones, plazos ni compromisos.**
  - Las plantillas no prometen nada: acusan recibo, citan la documentación autorizada, preguntan lo que falta y transmiten solo lo que el responsable confirmó como comunicable (`shareable`).
  - Un control revisa cada borrador, sea de plantilla, IA o editado a mano. Busca plazos («mañana», «en 24 horas»…), promesas («sin coste», «garantizado»…) y afirmaciones de solución («ya está solucionado»…) que no aparezcan en las fuentes. Si encuentra alguna, **bloquea la aprobación**. La persona puede aprobar igualmente marcando que asume ese compromiso, y queda en el historial.
  - Mencionar a otro cliente o pedir una contraseña bloquea siempre la aprobación.
- **Datos de cada cliente separados.**
  - Un proyecto solo puede asociarse a una consulta de su cliente.
  - La documentación de un cliente nunca se usa para otro.
  - La detección de repetidas no cruza clientes.
  - Las propuestas de documentación entre clientes muestran solo palabras clave y recuentos, y solo citan documentación general.
- **Solo los datos necesarios.**
  - Del cliente se guarda el nombre del negocio, el sector y, si se quiere, el nombre de pila del contacto. Se rechazan emails, teléfonos y documentos.
  - En los mensajes, los emails, teléfonos, DNI/NIE, IBAN, tarjetas y contraseñas **se ocultan al guardar**.
  - El canal de contacto real del cliente se queda en el correo o la herramienta de la persona que responde.
- **Documentación sin secretos.** Se rechaza un documento con contraseñas o claves. Editar un documento retira su autorización.
- **Sin gastos.** La IA viene desactivada. Aunque se active, sin presupuesto no se llama a ningún modelo de pago. No contrata servicios.
- **RGPD/LSSI.** Las consultas de clientes son comunicaciones con clientes existentes. Aun así, el envío lo hace siempre una persona, por el canal que el cliente usó o aceptó. Las respuestas no deben incluir publicidad no solicitada (art. 21 LSSI). El agente minimiza y oculta datos personales y permite exportar los datos de un cliente concreto (derecho de acceso).

## Flujo con JARVIS

1. JARVIS (o una persona) registra la consulta: `POST /v1/tickets {clientId, projectId?, subject, message, channel}`.
2. El agente oculta datos, clasifica, detecta lo que falta y si se repite, y asigna al responsable del proyecto.
3. JARVIS lee `GET /v1/assignments` y pasa la tarea al agente o persona responsable. Este devuelve lo que compruebe con `POST /v1/tickets/{id}/updates {text, author, shareable}`. Es **la única fuente válida** para soluciones y plazos.
4. `POST /v1/tickets/{id}/draft` prepara el borrador. Son opcionales `POST /v1/drafts/{id}/writer`, para que PF EMAIL WRITER le dé forma de correo, y `POST /v1/drafts/{id}/quality`, para que lo revise PF QUALITY.
5. `POST /v1/drafts/{id}/request-approval` lo deja pendiente y avisa a JARVIS si está configurado.
6. La persona responsable aprueba en el panel con su clave, envía el texto ella misma y pulsa «Ya la he enviado» (`POST /v1/drafts/{id}/sent`).

## Integraciones (adaptadores por HTTP, todas opcionales)

| Agente | Uso | Estado |
|---|---|---|
| PF PROJECT MANAGER | `GET /v1/projects` para importar proyectos con su cliente; el responsable por defecto es PF PROJECT MANAGER | Funciona con su API actual |
| PF QUALITY | `POST /v1/reviews` (tipo `email`) y consulta del resultado. Revisa, pero **no sustituye** la aprobación humana | Funciona con su API actual |
| PF EMAIL WRITER | Modo soporte (`POST /v1/drafts/{id}/writer` → Writer `POST /v1/support/emails`). Da forma de correo al borrador: asunto `Re: …` y firma de `agencia.json`. Con `useModel`, el Writer reescribe con su modelo, y si añade compromisos se descarta. El resultado entra como versión nueva y pasa por los mismos controles. Un bloqueo del Writer también bloquea aquí la aprobación | Funciona (modo añadido al Writer el 22/12/2026 con tu autorización). Al Writer no le llega el correo ni el teléfono del cliente. **PF EMAIL SENDER sigue sin enviar respuestas de soporte**: no las ve y no tienen destinatario. Las envía una persona |
| JARVIS | `POST /v1/agent-results` cuando hay un borrador pendiente de aprobación | **Suposición**: la API real de JARVIS aún no se conoce. JARVIS también puede leer los eventos y `GET /v1/assignments` |
| Agentes responsables | Asignación por id (`pf-project-manager`, `pf-quality`, `pf-finance`, `pf-commerce`, `pf-marketing`…) | `pf-design` y `pf-dev` aparecen como «aún no existe»: los atiende una persona |

El agente no recibe credenciales de Supabase ni de otras bases de datos: solo habla por HTTP con tokens propios de cada agente.

## IA opcional

- `USE_MODELS=1`, una clave de API y un presupuesto (`MODEL_BUDGET_DAILY_USD`, `MODEL_BUDGET_MONTHLY_USD`).
- El papel `respuesta` prueba por orden Claude, GPT, Gemini y Ollama (configurable con `CS_MODEL_PRIMARY`, `CS_MODEL_FALLBACK` o `modelos.json`). No depende de un único proveedor.
- El modelo solo recibe el mensaje del cliente, la documentación autorizada aplicable y lo confirmado. No recibe datos de otros clientes.
- Si su texto no pasa el control de compromisos, se descarta y se usa la plantilla.
- Clasificación, cálculos de tiempos y detección de repetidas son siempre deterministas.

## Eventos para JARVIS HQ

`GET /v1/status/events?since=` y `GET /v1/status/stream` (SSE). Campos: `agent_id`, `task_id`, `status`, `current_activity`, `progress`, `started_at`, `updated_at`.

Estados: `disponible`, `registrando`, `clasificando`, `redactando`, `esperando_aprobacion`, `completado`, `error`.

## API

Todas las rutas `/v1/*` piden `Authorization: Bearer <AGENT_TOKEN>` si está definido. Especificación completa: `GET /openapi.json`. Manifiesto: `GET /agent`.

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/v1/status` · `/v1/stats` · `/v1/summary.txt` · `/v1/doc-suggestions` | Estado, cifras, resumen y mejoras de documentación |
| GET/POST | `/v1/clients` · GET/PATCH `/v1/clients/{id}` · GET `/v1/clients/{id}/export.json` | Clientes |
| GET/POST | `/v1/projects` · POST `/v1/projects/import-pm` · PATCH `/v1/projects/{id}` | Proyectos y responsables |
| GET/POST | `/v1/docs` · GET/PATCH `/v1/docs/{id}` · POST `/v1/docs/{id}/authorize` | Documentación (autorizar con la clave) |
| GET/POST | `/v1/tickets` · GET/PATCH `/v1/tickets/{id}` | Consultas |
| POST | `/v1/tickets/{id}/status` · `/assign` · `/messages` · `/notes` · `/updates` · `/draft` | Estado, responsable, respuesta del cliente, nota interna, confirmación del responsable, borrador |
| GET | `/v1/assignments` | Tareas para los responsables (JARVIS) |
| GET | `/v1/drafts` · `/v1/outbox` · `/v1/drafts/{id}` | Borradores y respuestas aprobadas por enviar |
| PATCH/POST | `/v1/drafts/{id}` · `/request-approval` · `/writer` · `/quality` · `/approve` · `/reject` · `/discard` · `/sent` | Ciclo del borrador |
| GET | `/v1/export/all.json` · `tickets.json` · `tickets.csv` · `drafts.json` | Exportaciones |
| POST | `/v1/demo/load` | Datos ficticios |

## Datos ficticios

`POST /v1/demo/load` o el botón del panel cargan **3 clientes, 4 proyectos, 4 documentos y 8 consultas inventados**. Todos llevan `[DEMO]` y `example: true`. Sirven para probar los casos difíciles:

- incidencia urgente asignada a un agente que aún no existe;
- consulta repetida;
- cliente con dos proyectos que obliga a preguntar cuál;
- contraseña oculta en un mensaje;
- tiempos de respuesta.

Los tiempos de esas consultas se fijan solo para la demostración. No son datos reales.

## Instalación

```bash
cd pf-client-support
cp .env.example .env        # y rellena lo necesario (nunca subas .env)
npm install                 # opcional: solo instala el SDK de Claude
npm run autorizador         # persona que aprueba respuestas y autoriza documentación
npm start                   # http://127.0.0.1:8798
npm run check               # pruebas
```

Requisitos: Node 22.5 o superior. Persistencia en SQLite (`DATA_DIR/pf-client-support.sqlite`, modo WAL).

Docker: `docker build -t pf-client-support . && docker run -p 8798:8798 -e AGENT_TOKEN=... -v pfcs:/data pf-client-support`. Después, `docker exec -it <contenedor> npm run autorizador`.

Con `HOST` distinto de `127.0.0.1` no arranca sin `AGENT_TOKEN`. El token de la API no sirve para aprobar ni autorizar: eso exige la clave de la persona responsable. Cinco intentos fallidos bloquean la clave 15 minutos.

## Limitaciones conocidas

- La clasificación y la detección de lo que falta son reglas de palabras clave en español. Pueden equivocarse y por eso se pueden corregir a mano.
- El control de compromisos busca expresiones típicas. No entiende cualquier formulación, así que la revisión humana sigue siendo necesaria.
- La similitud entre consultas es por palabras (sin entender sinónimos).
- La integración con JARVIS es una suposición hasta conocer su API.
- No lee buzones ni WhatsApp: las consultas se registran por API o en el panel.
