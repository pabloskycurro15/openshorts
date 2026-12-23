# PF ANALYSIS

Agente de **Análisis** de PF Digital (`analysis-agent`, puerto 8801). Calcula sobre tablas y dice qué datos faltan. Los cálculos no usan IA: las mismas filas dan siempre el mismo resultado.

## Qué hace

- Lee un CSV, filas en JSON o los datos de PF FINANCE, PF COMMERCE, PF MARKETING y PF CLIENT SUPPORT (solo lectura).
- Calcula totales, medias, medianas, repartos por grupo, evolución por meses y valores muy alejados del resto.
- Separa hechos, estimaciones e hipótesis, hace gráficos SVG y envía el resultado a PF REPORTS.

## Qué no hace

- No rellena huecos: los cuenta y los enseña.
- No hace previsiones ni afirma causas a partir de una correlación.
- No analiza columnas con datos personales.

## Arranque

Hace falta Node 22.13 o posterior. Sin dependencias obligatorias.

```bash
cd pf-analysis
cp .env.example .env
npm run autorizador     # tu nombre y tu clave para aprobar (mínimo 10 caracteres)
npm start               # http://127.0.0.1:8801
npm run check           # sintaxis y pruebas, sin red ni gasto
```

Con Docker: `docker build -t pf-analysis . && docker run -p 8801:8801 -e AGENT_TOKEN=… -v pf-analysis-data:/data pf-analysis`. Si `HOST` no es local, `AGENT_TOKEN` es obligatorio.

## API para JARVIS

| Ruta | Para qué |
|---|---|
| `GET /agent` | Quién es, qué sabe hacer y qué no hace |
| `POST /v1/tasks` | Encargo: `{type, input, taskId?, requestQuality?, example?}`. Con `workId` crea una versión corregida |
| `GET /v1/tasks/{id}` | Estado e informe del encargo |
| `GET /v1/works/{id}` | El trabajo, con sus avisos y archivos |
| `GET /v1/works/{id}/export.md`, `.json`, `.zip` | Descargas |
| `POST /v1/works/{id}/quality` | Pedir la revisión de PF QUALITY |
| `POST /v1/works/{id}/approve` | Aprobar una versión, con la clave personal: `{passphrase, version, acknowledgeWarnings?}` |
| `GET /v1/status/stream` | Estado en directo (`agent_id, task_id, status, current_activity, progress, started_at, updated_at`) |
| `GET /openapi.json` | Descripción completa |

La aprobación vale solo para esa versión: si el trabajo cambia, hay que aprobarlo otra vez. JARVIS puede encargar y leer, pero no aprobar sin la clave.

## Conexiones

`QUALITY_*`, `REPORTS_*`, `FINANCE_*`, `COMMERCE_*`, `MARKETING_*` y `SUPPORT_*` (`_URL` y `_TOKEN`), todas opcionales. La IA está apagada y solo redactaría el resumen.

## Limitaciones

- No lee archivos Excel: hay que guardarlos como CSV.
- Adivina el tipo de cada columna. Lo que supone (por ejemplo, que un importe está en euros) aparece en los avisos.
- Con pocas filas describe los datos, pero no permite generalizar.
- No está conectado a JARVIS. La ruta de avisos a JARVIS es una suposición, porque su API aún no se conoce.

`src/core/`, `public/` y `test/helpers.js` son copias de [`pf-core`](../pf-core/README.md): no se editan aquí.
