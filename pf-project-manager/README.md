# PF PROJECT MANAGER

Director de proyectos de **PF Digital**. Es un agente independiente que se integrará en JARVIS. Convierte un encargo escrito en lenguaje natural en un proyecto con tareas, subtareas, dependencias, responsables, prioridades, fechas y costes estimados. Después supervisa el avance hasta la entrega.

> **No es un segundo coordinador.** JARVIS sigue siendo el coordinador principal y es quien habla con los agentes. PF PROJECT MANAGER planifica y hace el seguimiento de cada proyecto: publica qué hay que hacer, a quién le toca y para cuándo, y recibe los informes de avance. Solo llama directamente a **PF QUALITY**, para la revisión, porque su API es conocida.

## Cómo funciona

```
JARVIS ── POST /v1/projects {request} ──▶ PF PROJECT MANAGER
                                            │ plan: tareas, dependencias, responsables, fechas, costes
JARVIS ◀─ GET /v1/assignments ──────────────┤ tareas listas, con instrucciones y entradas
agente/JARVIS ── POST /v1/tasks/{id}/report ▶ avance, resultado, fallo o bloqueo
                                            │ trabajo terminado → POST /v1/reviews a PF QUALITY
                                            │ correcciones → al mismo agente → nueva ronda (máx. 3)
persona ── clave ──▶ autoriza gastos, publicaciones y acciones externas
                                            │ aprobado por PF QUALITY → entrega → informe
JARVIS ◀─ POST /v1/agent-results (si JARVIS_URL) · GET /v1/projects/{id}/report
```

### Ejemplo: «Desarrolla una web para una peluquería»

| Paso | Qué hace el agente |
|---|---|
| 1. Crear el proyecto | Detecta el tipo (web), el cliente, la fecha límite («30 de enero», «en 2 semanas», «dd/mm/aaaa») y el presupuesto («presupuesto máximo 600 €»). Todo lo deducido queda marcado como tal. |
| 2. Identificar requisitos | Tarea automática: extrae la lista (inicio, servicios, galería…). Después una **persona** los confirma o completa. |
| 3. Preparar el diseño | Tarea con subtareas (estructura, textos, estilo) repartidas por capacidad: Agente de Programación y Agente de Documentos. |
| 4. Delegar el desarrollo | Maquetación, funciones y textos legales. JARVIS reparte las tareas y los agentes entregan `files` o `result`. Sin entregable no se acepta «completada». |
| 5. Revisión de PF QUALITY | Envía el encargo, los requisitos y los archivos a `POST /v1/reviews` y consulta la decisión cada `SYNC_SECONDS`. |
| 6. Registrar correcciones | Si PF QUALITY pide cambios, se asignan al **mismo agente** que hizo el trabajo, con la lista agrupada. La versión corregida vuelve a PF QUALITY en la misma cadena (`chainId`). Cada ronda queda registrada como decisión. |
| 7. Preparar la entrega | Reúne los entregables aprobados y el resultado de la calidad. La publicación (dominio y alojamiento) **espera la autorización** de la persona responsable. |
| 8. Informar a JARVIS | Con la aprobación de PF QUALITY y todas las tareas cerradas, el proyecto pasa a *completado* y se envía el informe. |

## Funcionalidades

- **Plantillas por tipo de proyecto:** web, app, captación comercial, documento, análisis, automatización y genérico. Todas incluyen la revisión de PF QUALITY, y en todas lo externo necesita autorización.
- **Planificador con IA opcional:** con `PLANNER=auto` solo se usa para encargos sin tipo claro, y con `modelo` siempre. Por defecto el presupuesto de IA es 0, así que no se llama a ningún modelo de pago. El plan del modelo se valida: capacidades conocidas, sin ciclos, con revisión de calidad y con autorización en lo externo. Si falla, se usa la plantilla. Admite Claude, GPT, Gemini u Ollama: no depende de un solo proveedor.
- **Dependencias y ruta crítica:** calendario de lunes a viernes con `WORK_HOURS_PER_DAY`. Calcula el inicio y el fin previstos, la fecha límite de cada tarea, la holgura y el fin previsto del proyecto.
- **Asignación por capacidades:** prefiere los agentes que existen, después los conectados y después los menos cargados. Si el agente adecuado aún no existe (Programación, Documentos, Análisis…), se asigna igualmente y se avisa: JARVIS tendrá que darle la tarea a otro agente o a una persona.
- **Estados de tarea:** pendiente, lista, asignada, en curso, en revisión, esperando correcciones, bloqueada, esperando autorización, completada, fallida y cancelada.
- **Reintentos limitados:** con `MAX_ATTEMPTS=3`, una tarea que falla vuelve a asignarse. Al tercer fallo queda *fallida*, y solo una persona puede concederle otro intento, con su clave.
- **Alertas:** bloqueos, fallos, tareas retrasadas, proyectos en riesgo (el fin previsto supera la fecha límite), tareas sin noticias (`STALE_HOURS`), agentes inexistentes o sobrecargados (`MAX_ACTIVE_PER_AGENT`), coste por encima del presupuesto y gastos sin presupuesto.
- **Decisiones y cambios de alcance:** cada cambio recalcula horas, coste y fin previsto, y queda registrado con su impacto. Si cambia el alcance después de la aprobación de PF QUALITY, hace falta una nueva revisión.
- **Autorizaciones:** gastos, publicaciones y acciones externas (envíos, accesos a terceros…). Se aprueban o rechazan con la **clave de la persona responsable** (scrypt; bloqueo de 15 minutos tras 5 fallos).
- **Presupuesto máximo:** puede venir del encargo, del campo `budgetEur` o de `PROJECT_BUDGET_MAX_EUR`. Sin presupuesto no se aprueba ningún gasto. Un gasto que haga superar el presupuesto se rechaza. Ampliar el presupuesto exige la clave y queda registrado.
- **Cierre:** el proyecto solo se completa automáticamente con la aprobación de PF QUALITY. Una persona puede cerrarlo o cancelarlo con su clave, y si lo cierra sin la aprobación queda escrito («SIN la aprobación de PF QUALITY»).
- **Historial persistente** en SQLite: proyectos, tareas, decisiones, autorizaciones, historial, eventos y consumo de IA.
- **Exportación** en JSON (informes completos) y CSV (proyectos y tareas, con `;` para Excel en español).

### Costes: hechos, estimaciones e hipótesis

- **Coste estimado** = horas estimadas × tarifa del agente (de `tarifas.json`) + gastos externos previstos. Si un agente no tiene tarifa, aparece como «sin tarifa»: **nunca se inventa**.
- **Coste comprometido** = coste real informado por los agentes + gastos externos ya autorizados.
- **Los proyectos de demostración** usan tarifas de EJEMPLO (`EXAMPLE_RATES`), marcadas así en el panel, solo si no hay `tarifas.json`.
- Las horas de las plantillas son **estimaciones orientativas**. Ajústalas por tarea (`POST /v1/tasks/{id}/update`).

## Panel

`http://127.0.0.1:8795`. Tema oscuro con acento naranja.

- **Panel:** proyectos activos con estado, progreso, fechas, responsables y coste estimado; bloqueos y alertas; autorizaciones pendientes; tareas por estado; tareas listas para JARVIS; exportaciones.
- **Kanban:** filtros por proyecto y por responsable, y opción de ver las subtareas.
- **Calendario:** mes a mes, con las tareas previstas y las fechas límite.
- **Proyecto:** requisitos, alertas, árbol de tareas (ruta crítica, dependencias, responsables, resultados, decisiones de PF QUALITY), decisiones, autorizaciones e historial. Desde aquí se informa del avance, se reasigna, se reintenta, se cambia el alcance o el presupuesto y se cierra el proyecto.
- **Nuevo encargo**, **Responsables** (carga de trabajo), **Autorizaciones** y **Costes e integraciones** (con un botón para comprobar la conexión con cada agente).

«Cargar proyectos FICTICIOS [DEMO]» crea tres proyectos identificados como demostración. Los avances de los agentes y de PF QUALITY están simulados (actor «… (simulado)»):
1. Una web para la «peluquería Rizos» (ficticia), con una ronda de correcciones, aprobada y esperando la autorización para publicarse.
2. Una captación con un agente sin conectar (tarea bloqueada).
3. Un análisis retrasado, con una tarea que ha fallado 2 de 3 intentos.

## API

Todas las rutas `/v1/*` piden `Authorization: Bearer <AGENT_TOKEN>`. La especificación completa está en `GET /openapi.json` y el manifiesto para JARVIS en `GET /agent`.

| Método | Ruta | Uso |
|---|---|---|
| POST | `/v1/projects` | Crear un proyecto: `{request, deadline?, budgetEur?, priority?, type?, planner?, jarvisTaskId?}` |
| GET | `/v1/projects` · `/v1/projects/{id}` · `/v1/projects/{id}/report` | Listado, ficha completa e informe para JARVIS |
| POST | `/v1/projects/{id}/decisions` · `/scope` · `/budget` · `/close` | Decisión, cambio de alcance, presupuesto (clave) y cierre o cancelación (clave) |
| GET | `/v1/assignments?agent=` | Lo que JARVIS tiene que repartir ahora, con instrucciones, entradas e intento actual |
| POST | `/v1/tasks/{id}/report` | `{status: en_curso\|completada\|fallida\|bloqueada, progress, result, files, artifacts, note, actualHours, actualCostEur}` |
| POST | `/v1/tasks/{id}/retry` · `/reassign` · `/update` | Reintentar, reasignar y cambiar prioridad o estimación |
| GET/POST | `/v1/authorizations` · `/{id}/approve` · `/{id}/reject` | Autorizaciones (con clave) |
| GET | `/v1/calendar` · `/v1/agents` · `/v1/stats` · `/v1/models` · `/v1/logs` | Calendario, carga de trabajo, estadísticas, IA y registro |
| GET | `/v1/status/events?since=` · `/v1/status/stream` | Eventos para JARVIS HQ |
| GET | `/v1/export/projects.json` · `projects.csv` · `tasks.csv` | Exportaciones |

**Eventos para JARVIS HQ** (`agent_id`, `task_id`, `status`, `current_activity`, `progress`, `started_at`, `updated_at`):
- `task_id` es el id del proyecto.
- `progress` es el progreso real: horas terminadas entre horas totales, sin contar las canceladas.
- `status` vale `planificando`, `supervisando`, `esperando` o `completado`.

### Supuestos sobre JARVIS (pendientes de confirmar)

No se conoce todavía la arquitectura de JARVIS, así que **no se ha modificado JARVIS**. Si se define `JARVIS_URL`, se usan estas dos llamadas, que son **suposiciones** iguales a las de los demás agentes PF:
- `POST {JARVIS_URL}/v1/agent-tasks`: aviso de una tarea asignada.
- `POST {JARVIS_URL}/v1/agent-results`: informe final y aviso de autorización pendiente.

Sin `JARVIS_URL`, JARVIS puede consultar `GET /v1/assignments` y `GET /v1/projects/{id}/report`. Si la API real es distinta, solo hay que cambiar `src/integrations/agents.js`.

## Instalación

```bash
cd pf-project-manager
npm install                 # el SDK de Claude es opcional
cp .env.example .env        # ajusta lo que necesites; nunca subas .env
npm run autorizador         # persona que autoriza gastos, publicaciones y acciones externas
npm start                   # http://127.0.0.1:8795
npm run check               # sintaxis + 25 pruebas (sin red ni gasto)
```

Con Docker:

```bash
docker build -t pf-project-manager .
docker run -p 8795:8795 -e AGENT_TOKEN=... -e QUALITY_URL=... -v pfpm-data:/data pf-project-manager
docker exec -it <contenedor> npm run autorizador
```

### Configuración principal (`.env`)

| Variable | Por defecto | Uso |
|---|---|---|
| `AGENT_TOKEN` | — | Obligatorio si `HOST` no es local |
| `QUALITY_URL` / `QUALITY_TOKEN` | — | PF QUALITY (revisiones). Sin él, la revisión queda bloqueada o se informa a mano |
| `JARVIS_URL` / `JARVIS_TOKEN` | — | Avisos a JARVIS (suposición) |
| `PLANNER` | `auto` | `plantilla`, `auto` o `modelo` |
| `WORK_HOURS_PER_DAY` | 6 | Horas de trabajo por día laborable para las fechas previstas |
| `MAX_ATTEMPTS` · `MAX_REVIEW_ROUNDS` | 3 · 3 | Reintentos por tarea y rondas de revisión |
| `PROJECT_BUDGET_MAX_EUR` | vacío | Presupuesto por defecto. Vacío = sin presupuesto: los gastos quedan bloqueados |
| `RATES_FILE` | `tarifas.json` | Tarifas (plantilla: `tarifas.example.json`, todo `null`) |
| `MODEL_BUDGET_DAILY_USD` / `MONTHLY` / `PROJECT` | 0 / 0 / 0.05 | Límites de gasto en IA. Con 0 no se llama a ningún modelo de pago |

Una suscripción a la aplicación de Claude, ChatGPT o Gemini **no incluye la API**: hace falta una clave de API de cada proveedor.

## Qué NO hace

- No coordina a JARVIS ni a otros agentes por su cuenta: publica asignaciones y recibe informes.
- No ejecuta el trabajo de otros agentes ni inventa resultados.
- No gasta, publica ni actúa fuera sin la autorización de la persona responsable.
- No da un proyecto por terminado sin PF QUALITY, salvo que lo decida una persona con su clave, y entonces queda registrado.
- No inventa tarifas ni costes.
- No contrata servicios.
- No guarda datos personales: solo el nombre de la persona que autoriza y su clave cifrada (scrypt).

## Limitaciones de la versión 0.1

- Los agentes de Investigación, Programación, Documentos, Productividad, Análisis, Sistema, Automatización, Integraciones y PF PROMPT **todavía no existen**: sus tareas se asignan y se avisa de ello.
- La integración con JARVIS se basa en suposiciones (ver arriba).
- Las horas de las plantillas son orientativas, y el calendario no tiene en cuenta festivos ni vacaciones.
- Un único servidor con SQLite: no está pensado para varias instancias a la vez.
