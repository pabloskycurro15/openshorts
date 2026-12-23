# PF RESEARCH

Agente de **Investigación** de PF Digital (`research-agent`, puerto 8800). Lee las fuentes que le das, saca las frases que responden con su cita y dice qué no ha encontrado.

## Qué hace

- **Investigar una pregunta.** Lee páginas y textos, y separa **hechos** (cita literal con fuente), **estimaciones** e **hipótesis**. Avisa si dos fuentes se contradicen y lista los puntos sin respuesta.
- **Revisar competidores.** Lee la portada de la web de cada uno y apunta señales visibles: reservas, tienda, redes… Puede tomar los negocios de CITYPULSE y devolver el resultado a PF MARKETING.

## Qué no hace

- No inventa datos: si algo no aparece, lo dice.
- No busca en internet si no hay un buscador configurado. Entonces solo lee lo que se le da.
- No rastrea webs enteras: una página por dirección, respetando `robots.txt`. Se niega a leer la red interna.
- No guarda correos ni teléfonos: los oculta.

## Arranque

Hace falta Node 22.13 o posterior. Sin dependencias obligatorias.

```bash
cd pf-research
cp .env.example .env
npm run autorizador     # tu nombre y tu clave para aprobar (mínimo 10 caracteres)
npm start               # http://127.0.0.1:8800
npm run check           # sintaxis y pruebas, sin red ni gasto
```

Con Docker: `docker build -t pf-research . && docker run -p 8800:8800 -e AGENT_TOKEN=… -v pf-research-data:/data pf-research`. Si `HOST` no es local, `AGENT_TOKEN` es obligatorio.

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

| Con | Variables | Uso |
|---|---|---|
| PF QUALITY | `QUALITY_URL`, `QUALITY_TOKEN` | Revisión |
| PF MARKETING | `MARKETING_URL`, `MARKETING_TOKEN` | Recoge sus encargos de competidores y los devuelve |
| CITYPULSE | `CITYPULSE_API_URL`, `CITYPULSE_API_TOKEN` | Negocios por municipio y tipo. La clave necesita `places:read` |
| Buscador (Brave) | `SEARCH_PROVIDER`, `SEARCH_API_KEY` | Opcional. Puede tener coste |
| IA | `USE_MODELS`, presupuesto y una clave | Opcional y apagada. Solo redacta el resumen a partir de los hallazgos |

## Limitaciones

- El buscador está probado con respuestas simuladas, **no con la API real de Brave**.
- CITYPULSE está probado con un servidor simulado que valida los mismos códigos, no con una clave real.
- Las webs que solo muestran contenido con JavaScript se leen vacías, y el agente lo avisa.
- Elige frases por coincidencia de palabras: puede pasar por alto una respuesta escrita con otros términos.
- No está conectado a JARVIS. La ruta de avisos a JARVIS es una suposición, porque su API aún no se conoce.

`src/core/`, `public/` y `test/helpers.js` son copias de [`pf-core`](../pf-core/README.md): no se editan aquí.
