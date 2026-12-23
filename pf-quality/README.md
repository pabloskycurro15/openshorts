# PF QUALITY · Control de calidad de JARVIS

PF QUALITY es el departamento de control de calidad del ecosistema PF Digital. Revisa el trabajo que hacen los demás agentes antes de que JARVIS lo entregue o ejecute una acción externa.

Para cada trabajo hace lo siguiente:

1. Compara el **encargo original** con el **resultado**.
2. Detecta problemas y aporta la **evidencia** de cada uno.
3. Lo **puntúa de 0 a 100** y toma una **decisión**.
4. Prepara la **lista de correcciones** para el agente responsable.
5. Revisa la versión corregida, con un **máximo de rondas**. Al llegar al límite se detiene y decide una persona.

No es un chatbot ni solo un panel: es un servicio con API, base de datos, historial y pruebas. El panel es una ventana más.

**Qué no hace nunca:**
- Modificar el trabajo original.
- Enviar correos o ejecutar acciones externas.
- Aprobar un trabajo con problemas críticos sin resolver.
- Decir que ha comprobado algo que no ha podido comprobar.
- Gastar en modelos de IA sin un presupuesto que tú hayas configurado.

## Arrancar

Requisitos: Node 22.5 o superior. No necesita servicios externos.

```bash
cd pf-quality
npm install            # el SDK de Claude es opcional
cp .env.example .env   # opcional: ajustes, tokens de agentes, claves de modelos
npm start              # http://127.0.0.1:8794
npm run autorizador    # una vez: persona que decide al agotar las rondas (clave ≥ 10 caracteres)
npm run check          # comprobación de sintaxis + 39 pruebas automáticas
```

En el panel, el botón **«Cargar ejemplos FICTICIOS (A–E)»** revisa cinco trabajos inventados (ver más abajo). Así ves el circuito completo sin datos reales.

Con Docker:

```bash
docker build -t pf-quality .
docker run -p 8794:8794 -e AGENT_TOKEN=... -v pfq:/data pf-quality
```

Si el servidor escucha fuera de 127.0.0.1, **no arranca sin `AGENT_TOKEN`**.

## Cómo revisa

### 1. Comprobaciones automáticas primero (coste 0)

Antes de pensar en un modelo de IA, ejecuta comprobaciones deterministas según el tipo de trabajo:

| Tipo | Qué comprueba |
|---|---|
| Todos | Hay resultado; formato pedido; requisitos y restricciones del encargo; textos de relleno («lorem ipsum», TODO, `{{…}}`); credenciales expuestas (se ocultan en el informe); DNI/NIE/IBAN/tarjetas; afirmaciones sin fuente («el mejor», «garantizado», «+40%»); claridad; resultados de pruebas; datos de demostración usados como reales |
| Web | doctype, idioma, título, descripción y un solo `<h1>`; diseño adaptable (viewport + @media o rejilla); botones sin destino, anclas rotas, enlaces a páginas no entregadas, `http://`; imágenes sin `alt`, campos sin etiqueta, contraste WCAG medible en el CSS; aviso legal, privacidad y cookies |
| App / PWA | Lo anterior + manifiesto (nombre, iconos, start_url, display), registro del service worker, restos de depuración y si hay pruebas |
| Correo | Asunto; personalización (nombre del negocio, saludo genérico); LSSI: baja (art. 21.2) e identificación comercial (art. 20); longitud, enlaces, palabras de spam; destinatario |
| Propuesta | Diagnóstico, servicio, beneficios, precio, siguiente paso; precio de ejemplo o sin configurar |
| Presupuesto | Cantidad × precio, subtotal, IVA y total (un descuadre es crítico); IVA, validez y forma de pago |
| Investigación / listados | Cuántos se pidieron y cuántos hay (sin confundir «no encontrado» con «no existe»); duplicados por nombre, teléfono, web o correo; fuentes; puntuaciones sin justificar; recuentos coherentes |
| Análisis | Porcentajes que suman 100; valores frente al total; fuente y periodo; conclusiones |
| Automatización | Disparador, pasos y gestión de errores; **pasos externos sin autorización previa (crítico)**; reintentos sin límite o bucles infinitos |
| Documento | Estructura (títulos, secciones) |

Cada comprobación termina en uno de cuatro estados:
- **Superada**
- **Fallida**
- **Pendiente** (no se ha podido verificar, con el motivo)
- **No aplica**

El informe separa siempre las **comprobaciones realizadas** de las **pendientes**.

### 2. Requisitos del encargo

PF QUALITY extrae los requisitos del texto del encargo («con inicio, servicios y contacto» da tres requisitos). También acepta una lista explícita: `request.requirements: [{text, essential}]`.

Cada requisito se comprueba de dos formas:
- **Por estructura**, cuando se puede: adaptable a móviles, formulario, botón X, página o sección X, PWA, pruebas.
- **Por coincidencia de texto** en los demás casos. El informe lo indica así: *«indica que se trata, no que esté bien hecho»*.

Si un requisito solo aparece a medias, queda **sin verificar**: nunca se marca como cumplido sin pruebas.

### 3. Modelo de IA (opcional y limitado)

Solo se usa si:
- la profundidad lo pide:
  - `basica`: nunca;
  - `estandar`: solo si quedan comprobaciones, requisitos o criterios sin evaluar;
  - `profunda`: modelo y segunda opinión;
- hay un modelo disponible;
- **hay presupuesto**: por defecto es 0 USD, así que no se usa ningún modelo de pago.

Límites por revisión: `MODEL_BUDGET_TASK_USD` (0,05 USD) y `MODEL_MAX_CALLS_TASK` (3 llamadas). También hay límites diarios y mensuales.

**Toda observación del modelo debe citar literalmente el texto revisado.** Si la cita no aparece, la observación se descarta y se cuenta como descartada. Un modelo puede confirmar un requisito con una cita, pero no puede declarar «incumplido» por su cuenta: eso queda como pendiente. Un crítico detectado solo por un modelo exige revisión humana.

| Uso | Orden |
|---|---|
| Revisión compleja | Claude Opus → Sonnet → GPT → Ollama |
| Revisión general | Claude Sonnet → GPT → Gemini Flash → Ollama |
| Comprobación sencilla | Ollama → Claude Haiku → Gemini Flash |
| Segunda opinión | GPT → Claude Sonnet → Gemini Flash |
| Económica | Ollama → Gemini Flash → Claude Haiku |

`QUALITY_MODEL_PRIMARY` y `QUALITY_MODEL_FALLBACK` ponen tu modelo principal y tu alternativo al principio de la lista. Una suscripción a la app (Claude Pro, ChatGPT Plus…) **no** incluye la API. PF QUALITY no contrata ni activa nada por sí mismo.

### 4. Gravedad, puntuación y decisión

**Gravedad:**
- **Crítico:** impide usar el resultado o incumple una condición esencial.
- **Alto:** afecta mucho a la función o la fiabilidad.
- **Medio:** afecta parcialmente.
- **Bajo:** presentación o detalles.

Cada problema incluye:
- descripción;
- evidencia;
- parte afectada;
- gravedad;
- corrección recomendada;
- agente responsable.

**Puntuación (0–100).** Se calcula con siete criterios: cumplimiento, exactitud, funcionalidad, claridad, integridad, utilidad y presentación. Los pesos dependen del tipo de trabajo; por ejemplo, en un presupuesto la exactitud pesa 40. Se cambian en `criterios.json` (plantilla en `criterios.example.json`).

**Solo cuentan los criterios que se han podido evaluar.** El informe muestra la **cobertura**: qué parte del peso se evaluó. La nota no sustituye a la detección de críticos.

**Decisión**, aplicada en este orden:
1. **REJECTED:** hay un crítico que incumple algo esencial.
2. **NEEDS_REVISION:** hay algún crítico.
3. **INSUFFICIENT_EVIDENCE:** no se pudo evaluar lo suficiente (cobertura por debajo de `MIN_COVERAGE`) o hay un requisito esencial sin verificar.
4. **NEEDS_REVISION:** hay algún problema alto, o la nota queda por debajo de `APPROVE_MIN_SCORE` (70).
5. **APPROVED_WITH_NOTES:** quedan problemas menores o comprobaciones pendientes.
6. **APPROVED:** todo lo demás.

### 5. Circuito de corrección

```
JARVIS encarga → agente trabaja → POST /v1/reviews → PF QUALITY revisa
   → GET /v1/reviews/{id}/corrections (correcciones por agente responsable)
   → JARVIS devuelve el trabajo → POST /v1/reviews {chainId, result} (versión 2)
   → PF QUALITY compara (resueltos / nuevos / siguen) + diferencias de texto
   → … hasta MAX_ROUNDS (3)  → aprobado, o «Límite de rondas: decide una persona»
```

Al llegar al límite **no se aceptan más versiones**. La persona responsable elige entre conceder una ronda extra, aceptar el trabajo tal como está o cerrarlo, usando **su clave**. El token de la API **no sirve** para esto, así que JARVIS no puede decidir por ti. Tras 5 claves incorrectas, se bloquea durante 15 minutos.

## API para JARVIS y los agentes

Todas las rutas `/v1/*` usan `Authorization: Bearer <AGENT_TOKEN>`. La descripción completa está en `GET /openapi.json` y el manifiesto en `GET /agent`.

**Interfaz común de entrada**, sea cual sea el agente de origen:

```json
POST /v1/reviews
{
  "sourceAgent": "programming-agent",
  "workType": "web",
  "project": "Peluquería X",
  "request": { "text": "Web con inicio, servicios y contacto. Sin precios.", "requirements": [{ "text": "Botón de reservar", "essential": true }] },
  "result": "<html>…</html>",
  "files": { "index.html": "…", "styles.css": "…" },
  "artifacts": { "tests": { "passed": 10, "failed": 2, "failures": [{ "name": "…", "message": "…" }] } },
  "depth": "estandar"
}
```

- **Tipos de trabajo:** `web`, `app`, `documento`, `email`, `propuesta`, `presupuesto`, `investigacion`, `analisis`, `diseno`, `automatizacion`, `generico`.
- **Pedir el resultado al agente:** en lugar de `result`, envía `sourceTaskId`. PF QUALITY lo pide a:
  - PF COMMERCE: informe y exportación;
  - PF CONTACT RESEARCHER: fichas;
  - PF EMAIL WRITER: borrador;
  - los demás agentes: `GET /v1/tasks/{id}/results`.

  Hay que configurar `<AGENTE>_URL` y `<AGENTE>_TOKEN`.
- **Nueva versión:** `{ "chainId": "chn_…", "result": … }`.

| Método | Ruta | Para qué |
|---|---|---|
| POST | `/v1/reviews` | Enviar un trabajo o una versión corregida (202) |
| GET | `/v1/reviews?agent=&project=&chainStatus=&decision=&q=` | Revisiones con filtros |
| GET | `/v1/reviews/{id}` | Ficha completa |
| GET | `/v1/reviews/{id}/report` · `/report.txt` | Informe JSON · informe legible |
| GET | `/v1/reviews/{id}/corrections` | Correcciones agrupadas por agente responsable |
| POST | `/v1/reviews/{id}/retry` | Repetir una revisión que terminó con error |
| GET | `/v1/chains` · `/v1/chains/{id}` | Trabajos con todas sus versiones |
| POST | `/v1/chains/{id}/decision` | Decisión humana `{action: ronda_extra\|aceptar\|cerrar, passphrase}` |
| GET | `/v1/status` · `/v1/status/events?since=` · `/v1/status/stream` (SSE) | Estado para JARVIS HQ |
| GET | `/v1/stats` · `/v1/models` · `/v1/logs` | Estadísticas, modelos y gasto, registro |
| GET | `/v1/export/reviews.json` · `.csv` | Exportaciones |
| POST | `/v1/demo/load` | Ejemplos ficticios |

**Eventos de estado:** `{agent_id, task_id, status, current_activity, progress, started_at, updated_at}`.
- Estados: `disponible`, `recibiendo`, `revisando`, `esperando_correcciones`, `completado`, `error`.
- El progreso es real: comprobaciones hechas / total.

**Informe JSON:** tiene la forma pedida (`agent_id`, `task_id`, `source_agent`, `review_version`, `quality_score`, `decision`, `issues[{severity, description, evidence, affected_part, recommended_fix, responsible_agent}]`, `requirements_met`, `requires_human_review`) más `checks_performed`, `checks_pending`, `criteria`, `comparison_with_previous` y `model_usage`.
- `severity` va en inglés (`critical/high/medium/low`) para JARVIS; el panel lo muestra en español.
- `requirements_met` puede ser `null`, que significa «sin verificar del todo».
- El identificador del agente es `pf-quality` (con guion, como el resto del ecosistema). El ejemplo de la especificación usaba `pf_quality`.

Si `JARVIS_URL` está configurado, cada informe se envía también a `POST {JARVIS_URL}/v1/agent-results`. Es la misma suposición que en los demás agentes. **JARVIS no se ha modificado**: este punto se ajustará cuando se conozca su arquitectura.

## Agentes

| Agente | Estado | Variables |
|---|---|---|
| PF COMMERCE, PF CONTACT RESEARCHER, PF EMAIL WRITER | Existen: lectura de su API ya implementada | `COMMERCE_*`, `CR_*`, `WRITER_*` |
| PF RESEARCH, PF ANALYSIS, PF DESIGN, PF DEV | Envían el trabajo en la petición y consultan la decisión | no hace falta |
| Documentos, Productividad, Sistema, Automatización, Integraciones, PF PROMPT | Aún no existen: usan la interfaz común (envían el resultado en la petición o exponen `/v1/tasks/{id}/results`) | `DOCUMENTS_AGENT_*`… |
| JARVIS | Coordinador: envía trabajos y recibe informes | `JARVIS_*` |

## Ejemplos ficticios

Todos se marcan como **[DEMO]** y FICTICIO. «Villaficticia» no existe, y los resultados de pruebas son inventados.

| Ejemplo | Qué demuestra | Resultado |
|---|---|---|
| A · Web de peluquería | v1 sin viewport, «lorem ipsum», botón sin destino, imagen sin alt, precios pese a «Sin precios», sin galería ni páginas legales | v1 **REJECTED**; v2 corregida **APPROVED_WITH_NOTES** (no hay pruebas aportadas) |
| B · 5 de 20 negocios de PF COMMERCE | Duplicado por teléfono, uno sin fuente (lo corrige PF CONTACT RESEARCHER), uno sin justificar | **NEEDS_REVISION** |
| C · Correo de PF EMAIL WRITER | «la mejor agencia», «40% garantizado», sin baja (LSSI), sin destinatario. Solo se revisa: no se envía | **NEEDS_REVISION** |
| D · App de reservas (PWA) | Sin service worker y 2 pruebas fallidas; tras dos correcciones sigue fallando una | 3 rondas → **Límite de rondas: decide una persona** |
| E · Presupuesto | IVA mal calculado (crítico); v2 correcta | **NEEDS_REVISION** → **APPROVED_WITH_NOTES** |

## Configuración (.env)

Consulta `.env.example`. Lo principal:
- `MAX_ROUNDS`, `APPROVE_MIN_SCORE`, `MIN_COVERAGE`, `MAX_RETRIES` (llamadas a otros agentes, limitadas a 0–5), `MAX_RESULT_KB`.
- `REVIEW_DEPTH`.
- Presupuestos de modelos.
- URL y token de cada agente.

Las credenciales solo van en `.env` o en variables de entorno, nunca en el código ni en el navegador.

## Limitaciones conocidas (v0.1)

- **Análisis estático.** No abre la web en un navegador ni ejecuta el código o las pruebas: usa los resultados de pruebas que le envían (`artifacts.tests`). Por eso «cada botón hace lo que debe» aparece como pendiente.
- **Coincidencia de texto.** Indica que un tema aparece, no que esté bien resuelto. Para más profundidad hace falta el modelo (con presupuesto) o una persona.
- **Contraste.** Solo se mide cuando el CSS da color y fondo en la misma regla.
- **Comprobaciones legales.** Son orientativas (LSSI, páginas legales) y no sustituyen el asesoramiento jurídico.
- **Pesos y umbrales.** Son un punto de partida razonable, no calibrado con datos reales; ajústalos con `criterios.json` cuando haya historial.
