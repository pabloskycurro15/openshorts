# PF COMMERCE

Departamento comercial de **PF Digital**. Es un agente independiente: más adelante se conectará a JARVIS.

Qué hace:

- Encuentra oportunidades de negocio.
- Las califica de 0 a 100 y explica cada puntuación.
- Recomienda el servicio adecuado.
- Prepara propuestas, argumentos, respuestas a objeciones y guiones de llamada.
- Lleva el seguimiento comercial.

**Nunca llama ni envía nada por sí mismo.** Toda acción externa queda pendiente hasta que una persona la autoriza con su clave.

## Arranque rápido (5 minutos, con datos de demostración)

Necesitas Node 22.5 o superior.

```bash
cd pf-commerce
npm install                 # instala solo el SDK opcional de Claude
cp .env.example .env
# En .env pon RESEARCH_SOURCE=demo para probar con negocios FICTICIOS
npm run autorizador         # tu nombre y tu clave para autorizar acciones
npm start                   # http://127.0.0.1:8793
```

Abre el panel y pulsa **Encargar** con «Busca 20 peluquerías de Nerja que puedan necesitar una web».

> La demo usa negocios inventados de «Villaficticia», marcados como **[DEMO] / FICTICIO** en todas partes. No busca en Nerja ni en ningún municipio real. También usa precios de EJEMPLO, que no son los tuyos.

## Cómo trabaja un encargo

Ejemplo: «Busca 20 peluquerías de Nerja que puedan necesitar una web». El encargo pasa por 8 pasos. El progreso que ves es el real de cada paso.

| Paso | Qué hace |
|---|---|
| 1. Recibir | Entiende el encargo: cantidad, tipo de negocio, municipio y servicio. Usa reglas, y un modelo barato solo si las reglas no bastan y hay presupuesto. |
| 2. Investigar | Pide los negocios a **PF CONTACT RESEARCHER**, que los toma de CITYPULSE y comprueba sus datos públicos. Sigue su tarea real hasta que acaba. |
| 3. Analizar | Ordena web, correo, teléfono, formulario, redes y evidencias. |
| 4. Deduplicar | Descarta repetidos por nombre y municipio, web, teléfono o correo, dentro del encargo y frente a los ya guardados. |
| 5. Calificar | Da una puntuación de 0 a 100 con motivos. |
| 6. Recomendar | Elige el servicio adecuado entre web, reservas, app, automatización, asistente virtual y digitalización. |
| 7. Propuestas | Prepara propuestas para las N mejores (por defecto 5, con puntuación de 45 o más). Las deja en «pendiente de contacto». |
| 8. Informe | Devuelve un informe estructurado. Si `JARVIS_URL` está configurado, también lo envía a JARVIS. |

Después **espera autorización**. El informe siempre termina con «Acciones externas realizadas: Ninguna».

### Puntuación (0–100)

| Componente | Máx. |
|---|---|
| Necesidad del servicio | 30 |
| Presencia digital | 20 |
| Potencial comercial | 15 |
| Adecuación a PF Digital | 20 |
| Calidad de los datos | 15 |

Cada motivo lleva una etiqueta:

- **hecho**: dato confirmado con fuente.
- **estimación**: deducción razonable.
- **hipótesis**: idea por comprobar, por ejemplo la de CITYPULSE.

«No se encontró web» se trata como una estimación («no prueba que no tenga»), nunca como un hecho. Si ni siquiera se confirmó que el negocio existe, ese dato puntúa menos.

Prioridad: **alta** a partir de 70, **media** a partir de 45, **baja** por debajo.

### Estados de una oportunidad

nuevo → investigado → cualificado → pendiente de contacto → contactado → interesado → propuesta enviada → ganado / descartado.

Para descartar hace falta un motivo. Todo cambio queda en el historial.

## Configuración

Todo se configura en `.env`; las claves nunca van en el código. Mira `.env.example`.

### Fuente de investigación

- `CR_URL` y `CR_TOKEN` conectan con **PF CONTACT RESEARCHER**. Es la fuente real. Ese agente necesita tener configurado CITYPULSE.
- `RESEARCH_SOURCE=demo` usa negocios ficticios.
- Sin fuente, el encargo termina en error con un mensaje claro. **No se inventa ningún negocio.**

PF COMMERCE no rastrea webs por su cuenta: la investigación la hacen otros agentes, que respetan las condiciones de uso de cada fuente. Si un encargo no encuentra resultados, el informe lo dice así: «no significa que no existan negocios».

### Precios orientativos

Copia `servicios.example.json` a `servicios.json` y escribe **tus** precios mínimo y máximo por servicio.

- Sin ese archivo, las propuestas dicen «Presupuesto sin configurar» y no muestran cifras.
- Un precio vacío da error, para que nunca salga un presupuesto de 0 €.

### Modelos de IA: opcionales, con límite de gasto

**Sin claves ni presupuesto, el agente funciona entero con reglas y no gasta nada.**

| Tipo de trabajo | Orden de uso |
|---|---|
| Planificación compleja | Claude Opus → Sonnet → GPT → Ollama |
| Análisis | Claude Sonnet → GPT → Gemini Flash → Ollama |
| Propuestas | Claude Sonnet → GPT → Gemini Flash → Ollama |
| Complementario | GPT → Claude Sonnet |
| Clasificación | Ollama (local) → Claude Haiku → Gemini Flash |
| Económico | Ollama → Gemini Flash → Haiku |

- Límites de gasto: `MODEL_BUDGET_DAILY_USD` y `MODEL_BUDGET_MONTHLY_USD`. Con 0, que es lo predeterminado, no se llama a ningún modelo de pago.
- Cada llamada queda registrada con sus tokens y su coste. Lo ves en «Costes e integraciones».
- Si un modelo falla o se niega a responder, se pasa al siguiente.
- Un modelo sin precio conocido no se usa. Rellena el nombre y el precio de GPT, Gemini y Ollama en `modelos.json` (plantilla: `modelos.example.json`).
- **Una suscripción a la app (Claude Pro, ChatGPT Plus, Gemini Advanced) NO incluye acceso a la API.** Hace falta una clave de API de pago aparte de cada proveedor.
- Claude se usa con el SDK oficial (`@anthropic-ai/sdk`). Se instala con `npm install` como dependencia opcional.
- `MODELS_FOR_PROPOSALS=true` mejora la redacción de las propuestas con un modelo. La propuesta avisa de que hay que revisarla.

### Otros agentes

| Agente | Variable | Para qué |
|---|---|---|
| PF CONTACT RESEARCHER | `CR_URL` | Investigar negocios |
| PF EMAIL WRITER | `WRITER_URL` | Recibe la ficha cuando autorizas una acción de correo o propuesta y prepara un **borrador**; no envía nada |
| PF PROMPT, Investigación, Análisis, Automatización | `PF_PROMPT_URL`, `RESEARCH_AGENT_URL`, `ANALYSIS_AGENT_URL`, `AUTOMATION_AGENT_URL` | Adaptadores preparados para cuando existan |
| PF QUALITY | `QUALITY_URL` | Revisa las propuestas formales (PF PROPOSALS) |
| PF PROJECT MANAGER | `PM_URL` | Recibe el proyecto cuando el cliente acepta, sin el precio de venta |
| JARVIS | `JARVIS_URL` | Recibe el informe al terminar cada encargo |

Sin URL, un agente aparece como «No conectado» y PF COMMERCE sigue funcionando.

## PF PROPOSALS: propuestas comerciales formales

Es un módulo dentro de PF COMMERCE, no un agente aparte. Usa la misma base de datos, el mismo panel, el mismo token y el mismo autorizador. Convierte una oportunidad **cualificada** en una propuesta personalizada que una persona revisa y aprueba.

**Qué reutiliza y qué añade.**

- Reutiliza de PF COMMERCE:
  - la puntuación y el servicio recomendado;
  - el catálogo de servicios (beneficios y objeciones);
  - `servicios.json` y `estimateBudget`;
  - `buildProposal`, del que salen el diagnóstico y los hechos;
  - la tabla `proposals`, las tareas, los eventos, el autorizador y la cola.
- Añade:
  - necesidades verificadas;
  - varios servicios por propuesta;
  - alcance, entregables, plazos y revisiones;
  - presupuesto desglosado con totales por unidad;
  - versiones con hash e historial;
  - estados;
  - revisión de PF QUALITY;
  - aprobación ligada a una versión;
  - exportación a MD, JSON, HTML y PDF;
  - proyecto en PF PROJECT MANAGER.

La «propuesta rápida» del kit comercial sigue igual y se numera por separado.

### Flujo

1. **Necesidades** (ficha → «PF PROPOSALS»): apunta lo que el negocio te contó.
   - Solo entra en la propuesta lo **confirmado por el propio negocio**: en llamada, en reunión, por escrito o en formulario, y siempre indicando quién lo confirmó.
   - Lo deducido de la investigación pública queda «sin confirmar» y no se usa.
   - Correos, teléfonos, IBAN y DNI se ocultan automáticamente.
2. **Servicios**: el módulo recomienda primero los servicios de las necesidades confirmadas y después el de la puntuación. Tú eliges (máximo 4).
3. **Preparar propuesta formal**: crea la versión 1 en estado *borrador*.
   - Si generas otra vez con los mismos datos, no se crea una versión nueva.
   - Cada cambio crea una versión nueva y queda en el historial.
4. **Ajustes** (opcional): entregables, semanas, revisiones, extras y una introducción.
   - Un precio distinto del de la tarifa exige un motivo, que queda registrado como uso interno.
5. **PF QUALITY** (opcional, recomendado): «Pedir revisión».
   - Envía la versión breve y la detallada con requisitos esenciales: sin resultados garantizados, sin datos inventados y presupuesto orientativo.
   - La respuesta se consulta sola cada `QUALITY_SYNC_SECONDS`.
   - Las rondas siguientes van por la misma cadena de revisión.
6. **Aprobar** (la persona autorizadora, con su clave):
   - La aprobación vale solo para la versión que estás viendo. Si cambias algo después, vuelve a *borrador*.
   - Una promesa de resultados («garantizamos», «primer puesto», «100 %»…) **bloquea** la aprobación.
   - Los avisos (precios de ejemplo, entregables de plantilla, plazos sin configurar, falta de revisión de Quality…) hay que confirmarlos marcando la casilla.
7. **Enviar: lo haces tú.** PF PROPOSALS no envía nada.
   - Descarga el entregable aprobado (`/proposal/deliverable`) y envíalo.
   - Después, «Registrar que la he enviado», con tu clave. La oportunidad pasa a *propuesta enviada*.
   - Si prefieres que PF EMAIL WRITER prepare el correo de acompañamiento: la acción «propuesta» de la ficha ahora **exige una propuesta formal aprobada**.
   - El Writer no tiene un campo para adjuntar el documento, así que se adjunta a mano.
8. **Respuesta del cliente**: «aceptada» o «rechazada», con tu clave. Si la acepta, la oportunidad pasa a *ganado*.
   - Nada se da por aceptado automáticamente.
9. **PF PROJECT MANAGER** (si el cliente aceptó): «Crear proyecto», con tu clave.
   - Envía el alcance y los plazos.
   - **No envía el precio de venta**: `budgetEur` es el presupuesto de coste del PM y no se rellena con lo que paga el cliente.

Estados: `borrador → en_revision → revisada → pendiente_aprobacion → aprobada → enviada → aceptada | rechazada`, y `retirada` en cualquier momento.

### Tarifas, alcance y condiciones (`servicios.json`)

Copia `servicios.example.json` y rellena por servicio:

| Campo | Qué es |
|---|---|
| `min`, `max`, `unit` | Precio orientativo y unidad (proyecto, mes…) |
| `deliverables` | Entregables |
| `weeks` | Plazo orientativo, `{ "min": 3, "max": 5 }` |
| `revisions` | Rondas de revisión incluidas |
| `excluded` | Lo que no incluye |
| `items` | Extras opcionales, `[{ "id": "blog", "label": "Blog", "min": 150, "max": 200 }]` |

Las condiciones generales van aparte: `taxNote` (por ejemplo «IVA no incluido»), `validDays` y `paymentTerms`.

Lo que dejes vacío no se inventa:

- el plazo sale como «A concretar»;
- los entregables salen de una plantilla genérica y se marcan para revisar;
- si no hay tarifa, el presupuesto queda «a concretar».

Los totales se suman **por unidad**: un pago único y una cuota mensual nunca se mezclan. Con `RESEARCH_SOURCE=demo` se usan precios de ejemplo y todo se marca «[PRECIO DE EJEMPLO]».

### Exportación

`GET /v1/opportunities/{id}/proposal/export.(md|json|html|pdf)?variant=breve|detallada&version=N`

- Si la versión no está aprobada, el documento lleva la marca **BORRADOR** y el nombre del archivo termina en `-borrador`.
- `…/proposal/deliverable?format=…` solo funciona con la versión aprobada y no incluye notas internas.
- El PDF necesita Chromium (`PDF_BROWSER`). Si no lo hay, la respuesta es 501: exporta el HTML e imprímelo desde el navegador.

### Encargos de JARVIS

```json
POST /v1/tasks
{ "type": "preparar_propuesta", "opportunityId": "opp_…", "services": ["web"], "requestQuality": true, "taskId": "jarvis-123", "requestedBy": "jarvis" }
```

- La tarea recorre 8 pasos: recibir, necesidades, servicios, alcance, presupuesto, documento, calidad y entregar.
- Publica eventos con `agent_id, task_id` (el de JARVIS si lo manda), `status, current_activity, progress, started_at, updated_at`.
- Termina con la propuesta en *pendiente de aprobación* (o en revisión de Quality), y JARVIS HQ ve el agente como «esperando».
- **JARVIS no puede aprobar, registrar envíos ni aceptar compromisos**: todo eso exige la clave personal.

### API de PF PROPOSALS

| Método | Ruta | Qué hace |
|---|---|---|
| GET/POST | `/v1/opportunities/{id}/needs` | Listar o añadir necesidades |
| POST, DELETE | `/v1/needs/{id}/verify`, `/v1/needs/{id}` | Confirmar o quitar |
| GET | `/v1/opportunities/{id}/proposal/recommendation` | Servicios recomendados y por qué |
| POST, GET | `/v1/opportunities/{id}/proposal` | Generar una versión o verla (`?version=`) |
| GET | `…/proposal/versions`, `…/proposal/history` | Versiones e historial |
| POST | `…/proposal/quality`, `…/quality/refresh` | Pedir o consultar la revisión de PF QUALITY |
| POST | `…/proposal/request-approval`, `…/approve`, `…/back-to-draft` | Aprobación (`approve` pide `passphrase`, `version` y `acknowledgeWarnings`) |
| POST | `…/proposal/sent`, `…/decision`, `…/withdraw` | Registros humanos (con clave, salvo retirar) |
| POST | `…/proposal/pm-project` | Proyecto en PF PROJECT MANAGER (con clave) |
| GET | `/v1/formal-proposals?status=` | Todas las propuestas formales |

### Límites conocidos

- Los textos salen de reglas y del catálogo. Revisa siempre el resultado antes de aprobarlo.
- PF QUALITY marca «el total no coincide» con las propuestas que llevan una cuota mensual. Su comprobación suma todos los importes del texto. Es un falso positivo y no se ha cambiado PF QUALITY.
- PF EMAIL WRITER no puede adjuntar la propuesta. Para que pueda, habría que modificar el Writer, y eso requiere tu autorización.
- La detección de promesas es por patrones. No sustituye una lectura humana.

## Conexión con JARVIS

JARVIS solo necesita la URL y el token (`AGENT_TOKEN`). No ve la base de datos.

- `GET /agent`: manifiesto con capacidades, pasos, estados y límites.
- `POST /v1/tasks` con `{"request": "Busca 20 peluquerías de Nerja…", "requestedBy": "jarvis"}` responde 202 con la tarea.
  - También acepta `{"fichas": [...]}` con fichas ya investigadas.
- `GET /v1/tasks/{id}` devuelve los pasos y el progreso real. `GET /v1/tasks/{id}/report` devuelve el informe.
- Estado para JARVIS HQ:
  - `GET /v1/status/events?since=N` devuelve eventos con `agent_id, task_id, status, current_activity, progress, started_at, updated_at`.
  - `GET /v1/status/stream` ofrece lo mismo en tiempo real (SSE).
  - Estados: disponible, trabajando, esperando, completado, error.
- Oportunidades:
  - `GET /v1/opportunities`
  - `POST /v1/opportunities/{id}/status|notes|proposals|actions`
  - `PUT …/next-step`
- `GET /v1/summary/daily` (resumen del día), `GET /v1/stats`.
- `GET /v1/export/opportunities.json` y `GET /v1/export/opportunities.csv`.
- Especificación completa: `GET /openapi.json`.

**El token de JARVIS no puede autorizar acciones.** Autorizar exige la clave personal del autorizador, y esa clave solo se configura en la consola del servidor (`npm run autorizador`). Tras 5 claves incorrectas, se bloquea 15 minutos.

## Aspectos legales

- **LSSI, art. 21**: prohíbe enviar comunicaciones comerciales por correo sin consentimiento previo, salvo que exista relación contractual previa. Un correo frío a un negocio necesita que compruebes antes que es lícito.
- **LSSI, art. 20**: las comunicaciones comerciales deben identificarse como tales.
- **Llamadas**: consulta la **Lista Robinson** antes de llamar con fines comerciales.
- **RGPD**: solo se guardan datos de contacto **de negocios**, de fuentes públicas, con su origen. `DELETE /v1/opportunities/{id}` (o «Borrar negocio») elimina todo lo guardado de ese negocio.

Las propuestas incluyen estos avisos. PF COMMERCE no automatiza ninguna comunicación.

## Pruebas

```bash
npm run check      # sintaxis + 21 pruebas
```

Las pruebas usan fuentes, agentes y modelos falsos: no necesitan claves ni gastan nada. Cubren:

- Interpretación de encargos y puntuación con etiquetas.
- El encargo completo con la demo y con un Contact Researcher simulado, incluidos reintentos limitados.
- Error sin fuente de investigación.
- Router de modelos: presupuesto, alternativas, precio desconocido y consumo.
- SDK de Claude contra un servidor local.
- Autorización de acciones con bloqueo, y entrega al Writer.
- Seguimiento, resumen diario y exportaciones.
- API con token, SSE y límite de peticiones.
- Consola del autorizador.

## Docker

```bash
docker build -t pf-commerce .
docker run -p 8793:8793 -e AGENT_TOKEN=… -e CR_URL=… -e CR_TOKEN=… -v pfc-data:/data pf-commerce
docker exec -it <contenedor> npm run autorizador
```
