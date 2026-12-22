# PF REPORTS

Módulo de informes de PF Digital, pensado para integrarse en JARVIS. Reúne los resultados de otros agentes y los convierte en informes claros, verificables y reutilizables: diarios, semanales y por proyecto.

**No publica ni envía ningún informe.** Genera borradores. Una persona los aprueba con su clave, y entonces JARVIS puede recogerlos. Tampoco contrata servicios, no usa modelos de IA y no calcula cifras propias: copia los datos de cada agente, indica de dónde salen y avisa cuando faltan o no cuadran.

## Qué hace

- **Recibe resultados estructurados.** Los lee él mismo de PF PROJECT MANAGER, PF FINANCE, PF COMMERCE y PF QUALITY, solo con GET. También los acepta por `POST /v1/results`, la vía del agente de Análisis y de cualquier otro agente.
- **Unifica cada proyecto.** El mismo proyecto tiene un nombre y un id distintos en cada agente; PF REPORTS los reúne (ver «Reglas de unificación»).
- **Genera el resumen ejecutivo** con frases deterministas. Cada frase indica su base (Hecho, Estimación o Hipótesis) y el agente del que sale.
- **Muestra** estado, resultados, decisiones, problemas, próximos pasos, tablas y gráficos, cada dato con su fuente, su fecha y el agente responsable.
- **Detecta datos contradictorios** (dos agentes dicen cosas distintas) **e incompletos**: agentes que faltan, datos clave vacíos, resultados sin proyecto, datos desactualizados y mezcla de datos reales con datos de demostración.
- **Dibuja gráficos** solo con 2 valores o más. Si no hay suficientes, lo dice.
- **Exporta** a Markdown, JSON, CSV, HTML y PDF. El PDF solo funciona si hay un Chromium o Chrome sin interfaz en el servidor.
- **Guarda versiones e historial.** Cada regeneración con datos distintos crea una versión nueva con el resumen de cambios. El historial registra quién hizo qué y cuándo.
- **Tiene plantillas editables** (secciones, título y gráficos), también versionadas.
- **Publica eventos para JARVIS HQ** con `agent_id`, `task_id`, `status`, `current_activity`, `progress`, `started_at` y `updated_at`.

## Qué no hace

- No envía, publica ni comparte informes. «Aprobar» solo deja la versión disponible para que JARVIS la recoja.
- No inventa datos para completar informes. Lo que falta aparece como «sin dato», nunca como 0, y en «Datos contradictorios o incompletos». La falta de datos de un agente no se presenta como falta de actividad.
- No duplica cálculos. Márgenes, salud, progreso y medias son los de cada agente; PF REPORTS solo cuenta elementos (por ejemplo, «3 problemas abiertos»).
- No simula el agente de Análisis, que todavía no existe. Cuando exista, sus resultados aparecerán en la sección «Análisis».
- No modifica JARVIS ni los demás agentes: solo los lee.
- No usa IA, para que los informes sean reproducibles y no dependan de un proveedor.

## Puesta en marcha

Requiere Node 22.5 o superior y ninguna dependencia npm.

```bash
cd pf-reports
cp .env.example .env        # rellena las URL de los agentes que quieras leer
npm run autorizador         # persona que aprueba los informes (clave; nunca se guarda en claro)
npm start                   # http://127.0.0.1:8799
```

En el panel, «Conexiones y registro» tiene los botones «Cargar demostración» y «Leer ahora».

Pruebas: `npm run check` (sintaxis y 11 pruebas con agentes falsos, sin red ni secretos).

Docker: `docker build -t pf-reports . && docker run -p 8799:8799 -e AGENT_TOKEN=… -v pfrep:/data pf-reports`. La imagen no incluye navegador, así que no exporta a PDF (ver «PDF»).

## Formato de un resultado (`POST /v1/results`)

```json
{
  "sourceAgent": "analysis-agent",
  "kind": "analisis_resenas",
  "title": "Análisis de reseñas de marzo",
  "producedAt": "2026-12-22T10:00:00Z",
  "project": { "ref": "id-en-el-agente", "name": "Web Peluquería Rizos", "pmRef": "id-en-PF-PROJECT-MANAGER" },
  "period": { "from": "2026-12-01", "to": "2026-12-21" },
  "facts": [{ "key": "ana.resenas", "label": "Reseñas analizadas", "value": 120, "basis": "hecho", "at": "2026-12-22" }],
  "items": [{ "section": "problema", "text": "…", "severity": "alta", "owner": "…", "due": "2027-01-10" }],
  "tables": [{ "title": "…", "columns": ["A", "B"], "rows": [["1", "2"]] }],
  "series": [{ "title": "…", "unit": "EUR", "basis": "hecho", "points": [{ "label": "2026-11", "value": 660 }] }],
  "sources": [{ "label": "Exportación de reseñas", "ref": "lote-42" }],
  "example": false
}
```

Reglas del formato:

- `basis` es obligatorio en cada dato: `hecho`, `estimacion` o `hipotesis`.
- `value: null` significa sin dato.
- Una serie no admite puntos vacíos: se omiten, no se ponen a 0.
- Hace falta al menos una fuente.
- `sourceAgent` tiene que ser un agente conocido: `pf-project-manager`, `pf-finance`, `pf-commerce`, `pf-quality`, `analysis-agent` o `jarvis`.
- Sin `project`, el resultado es general de la agencia.
- Los datos personales (emails, teléfonos, IBAN, DNI, tarjetas, contraseñas) se ocultan al recibirlos.
- Un resultado idéntico no crea nada nuevo. Uno más reciente con el mismo `sourceAgent`, `kind` y `externalRef` sustituye al anterior, que se conserva en el historial.

## Reglas de unificación de proyectos

Para cada resultado de proyecto se prueba, en este orden:

1. Un alias con el mismo agente y la misma referencia, es decir, ya visto antes.
2. `pmRef`: la referencia de PF PROJECT MANAGER. PF FINANCE la trae en `externalRef` cuando importó el proyecto desde el PM.
3. El mismo nombre exacto, normalizado (mayúsculas, acentos y marca [DEMO]).
4. Si trae referencia y nombre, se crea un proyecto nuevo. Si su nombre se parece a otro, se avisa de un posible duplicado.
5. En otro caso queda **sin asignar**. Una persona lo asigna en «Proyectos», o une dos proyectos duplicados. PF REPORTS no adivina.

## Contradicciones y huecos

- **Contradicción:** el mismo dato comparable tiene valores distintos en el último resultado de cada agente. Hoy hay 3 datos comparables entre agentes: proyecto abierto, presupuesto de coste (EUR) y calidad aprobada. Los demás datos llevan prefijo de agente (`pm.`, `fin.`, `com.`, `q.`) y no se comparan, para evitar falsas alarmas entre conceptos que solo se parecen.
- **Incompleto:**
  - falta un agente que la plantilla espera;
  - un dato clave está vacío en todos los agentes;
  - no hay análisis;
  - hay resultados sin proyecto.
- **Desactualizado:** el último dato de un agente tiene más de `STALE_DAYS` días.
- **Datos de demostración:** cada informe dice si es ficticio o si mezcla datos ficticios y reales.

## Informes, versiones y aprobación

- **Tipos:**
  - `diario`, para una fecha;
  - `semanal`, de lunes a domingo, o un periodo de hasta 31 días;
  - `proyecto`, de un proyecto, con periodo opcional.
- **Periodo:** el estado, los problemas y los próximos pasos son la situación al generar el informe. Los resultados y las decisiones son los fechados dentro del periodo; los que no tienen fecha se excluyen y el informe lo indica.
- **Versiones:** regenerar con los mismos datos no crea ninguna versión. Con datos distintos se crea la versión N+1 con el resumen de cambios, y el informe vuelve a borrador.
- **Aprobación:**
  1. Se pide con `request-approval`, que publica el evento `esperando_aprobacion` para JARVIS.
  2. Se aprueba con la clave de la persona responsable y siempre sobre una versión concreta, que tiene que ser la actual.
  3. Si el informe tiene contradicciones, huecos o datos desactualizados, la aprobación exige marcar que se han revisado (`acknowledgeWarnings`).
  4. Una clave errónea devuelve 403. Tras 5 fallos se bloquea 15 minutos.
- **Entregable:** `GET /v1/reports/{id}/deliverable?format=md|json|csv|html|pdf` solo responde si el informe está aprobado, y siempre entrega la versión aprobada. Es lo que JARVIS debe recoger. Las exportaciones normales (`/export.*`) sirven cualquier versión, marcada como BORRADOR si no está aprobada.

## PDF

El PDF se genera imprimiendo el HTML del informe con Chromium o Chrome sin interfaz (`PDF_BROWSER`, o se busca en el PATH). No se contrata ningún servicio externo. Si no hay navegador, `export.pdf` responde 501, y la alternativa es exportar a HTML e imprimirlo.

## API (cabecera `Authorization: Bearer AGENT_TOKEN`)

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/health`, `/agent`, `/openapi.json` | Salud, manifiesto y contrato (sin token) |
| GET | `/v1/status`, `/v1/status/events`, `/v1/status/stream` | Estado y eventos para JARVIS HQ (SSE en `stream`) |
| GET | `/v1/agents` (`?probe=1`) | Agentes configurados, comprobación y lecturas |
| POST/GET | `/v1/results`, `/v1/results/{id}` | Enviar y consultar resultados |
| POST | `/v1/results/{id}/project` | Asignar un resultado a un proyecto |
| POST | `/v1/sync` | Leer ahora los agentes configurados |
| GET/PATCH | `/v1/projects`, `/v1/projects/{id}` | Proyectos unificados, renombrar |
| POST | `/v1/projects/{id}/merge` | Unir proyectos duplicados |
| GET/POST/PUT | `/v1/templates`, `/v1/templates/{id}` | Plantillas (versionadas) |
| POST/GET | `/v1/reports`, `/v1/reports/{id}` (`?version=`) | Generar, listar (filtros: tipo, proyecto, estado, fechas, texto) y ver |
| GET | `/v1/reports/{id}/versions`, `/history` | Versiones e historial |
| POST | `/v1/reports/{id}/regenerate`, `/request-approval`, `/approve`, `/reject`, `/archive` | Ciclo del informe |
| GET | `/v1/reports/{id}/export.{md,json,csv,html,pdf}` | Exportar cualquier versión |
| GET | `/v1/reports/{id}/deliverable?format=` | Solo la versión aprobada |
| POST/GET | `/v1/tasks`, `/v1/tasks/{id}` | Tareas de JARVIS: `generar_informe`, `sincronizar`, `sincronizar_y_generar` |
| POST | `/v1/demo/load`, `/v1/demo/clear` | Datos de demostración |
| GET | `/v1/logs`, `/v1/export/reports.csv` | Registro y listado de informes |

## Eventos para JARVIS HQ

Cada cambio de actividad publica un evento con este formato:

```json
{ "agent_id": "pf-reports", "task_id": "jarvis-42", "status": "generando", "current_activity": "Generando informe semanal", "progress": 60, "started_at": "…", "updated_at": "…" }
```

- Los eventos se consultan en `GET /v1/status/events` o en directo por `GET /v1/status/stream`.
- Si JARVIS crea la tarea con su propio `task_id`, los eventos llevan ese id.
- Una tarea termina en `esperando_aprobacion`, porque el informe queda como borrador.
- PF REPORTS no envía nada a JARVIS por su cuenta: su API todavía no se conoce.

## Datos de demostración

`POST /v1/demo/load` crea 9 resultados **ficticios**, todos marcados con `[DEMO]` y `example: true`:

- 2 proyectos inventados, uno de ellos con dos contradicciones a propósito;
- un resultado sin asignar;
- datos generales de la agencia.

No incluye resultados del agente de Análisis, porque ese agente no existe. Los informes con estos datos llevan el aviso FICTICIO. `POST /v1/demo/clear` borra solo los datos ficticios.

## Limitaciones conocidas

- Solo 3 datos se comparan entre agentes. Otras contradicciones (por ejemplo, fechas distintas en el PM y en un agente futuro) no se detectan hasta que se acuerden datos comunes.
- La unificación por nombre es exacta. Los nombres parecidos solo generan un aviso, y la decisión la toma una persona.
- PF COMMERCE no tiene datos por proyecto, solo generales. PF QUALITY guarda el proyecto como texto libre, por eso algunas revisiones quedan sin asignar.
- El agente de Análisis, PF DESIGN y el agente de desarrollo todavía no existen.
- El PDF depende de que haya Chromium o Chrome instalado en el servidor.
- La integración real con JARVIS está pendiente de conocer su arquitectura.
