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
| JARVIS | `JARVIS_URL` | Recibe el informe al terminar cada encargo |

Sin URL, un agente aparece como «No conectado» y PF COMMERCE sigue funcionando.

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
