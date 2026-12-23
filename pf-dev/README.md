# PF DEV

Agente de **Desarrollo** web de PF Digital (`programming-agent`, puerto 8803). Construye webs estáticas completas y revisa webs ya hechas. Trabaja con plantillas y reglas, sin IA y sin coste.

## Qué hace

- **Construir una web:** inicio, servicios, quiénes somos, contacto, textos legales de base, página 404, sitemap e icono. Si se pide, se puede instalar y abrir sin conexión. Usa los colores, la letra y los textos de PF DESIGN.
- **Comprobarla:** enlaces, títulos, móvil, contraste, sintaxis y archivos que faltan.
- **Revisar una web hecha:** analiza sus archivos y lista los fallos.

## Qué no hace

- No publica ni contrata alojamiento: entrega un ZIP que sube una persona.
- No hace aplicaciones con servidor, base de datos, pagos ni inicio de sesión.
- No inventa datos: si falta el NIF, por ejemplo, no se puede aprobar.
- No ejecuta el código que recibe, solo lo analiza.

## Arranque

Hace falta Node 22.13 o posterior. Sin dependencias obligatorias.

```bash
cd pf-dev
cp .env.example .env
npm run autorizador     # tu nombre y tu clave para aprobar (mínimo 10 caracteres)
npm start               # http://127.0.0.1:8803
npm run check           # sintaxis y pruebas, sin red ni gasto
```

Con Docker: `docker build -t pf-dev . && docker run -p 8803:8803 -e AGENT_TOKEN=… -v pf-dev-data:/data pf-dev`. Si `HOST` no es local, `AGENT_TOKEN` es obligatorio.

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

`DESIGN_*` para el diseño (`designWorkId`) y `QUALITY_*` para la revisión (`_URL` y `_TOKEN`), opcionales.

## Limitaciones

- Los textos legales son una base: los debe revisar un profesional.
- Las comprobaciones leen los archivos, no abren un navegador. Hay que probar la web en un móvil antes de publicarla.
- No lleva formulario de contacto, porque necesitaría un servidor: usa correo, teléfono y WhatsApp.
- No está conectado a JARVIS. La ruta de avisos a JARVIS es una suposición, porque su API aún no se conoce.

`src/core/`, `public/` y `test/helpers.js` son copias de [`pf-core`](../pf-core/README.md): no se editan aquí.
