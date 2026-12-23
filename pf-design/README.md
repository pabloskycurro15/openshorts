# PF DESIGN

Agente de **Diseño** de PF Digital (`pf-design`, puerto 8802). Prepara guías de estilo, maquetas y piezas para redes con el contraste comprobado. Trabaja con plantillas y reglas, sin IA y sin coste.

## Qué hace

- **Guía de estilo:** colores, letra y botones a partir de un color de marca (o de uno propuesto).
- **Maqueta de una web:** página HTML adaptable a móviles. PF DEV puede construir la web con ella.
- **Piezas para redes:** SVG para publicación, historia, reel, cuadrado, horizontal y evento. Recoge los encargos de PF MARKETING y se los devuelve.

## Qué no hace

- No genera fotos ni aparenta que lo son: deja un hueco marcado para una foto real.
- No inventa textos del negocio: lo que falta sale como `[PENDIENTE: …]` y bloquea la aprobación.
- No publica nada.

## Arranque

Hace falta Node 22.13 o posterior. Sin dependencias obligatorias.

```bash
cd pf-design
cp .env.example .env
npm run autorizador     # tu nombre y tu clave para aprobar (mínimo 10 caracteres)
npm start               # http://127.0.0.1:8802
npm run check           # sintaxis y pruebas, sin red ni gasto
```

Con Docker: `docker build -t pf-design . && docker run -p 8802:8802 -e AGENT_TOKEN=… -v pf-design-data:/data pf-design`. Si `HOST` no es local, `AGENT_TOKEN` es obligatorio.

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

`QUALITY_*` para la revisión y `MARKETING_*` para los encargos (`_URL` y `_TOKEN`), opcionales.

## Limitaciones

- No crea logotipos, ilustraciones ni vídeos.
- Las piezas son SVG con hueco para la foto: hay que añadirla y exportar a PNG o JPG antes de publicar.
- Son plantillas correctas y legibles, no un trabajo creativo a medida.
- No está conectado a JARVIS. La ruta de avisos a JARVIS es una suposición, porque su API aún no se conoce.

`src/core/`, `public/` y `test/helpers.js` son copias de [`pf-core`](../pf-core/README.md): no se editan aquí.
