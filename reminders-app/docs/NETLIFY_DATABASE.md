# Base de datos en Netlify (sincronización opcional)

La app es *local-first*: funciona entera sin conexión con SQLite en el dispositivo. La base de datos de Netlify sirve para **compartir tus recordatorios entre dispositivos** (móvil, web, otro móvil). Está **desactivada por defecto**.

## Qué hay en el repositorio

| Ruta | Qué es |
|---|---|
| `netlify/database/migrations/20261208120000_create_sync_items.sql` | Tabla `sync_items` (Postgres). Netlify la aplica sola al desplegar. **No se edita nunca** una vez aplicada: los cambios van en migraciones nuevas. |
| `netlify/functions/sync.ts` | `POST /api/v1/sync` (subir cambios y traer los nuevos) y `DELETE /api/v1/sync` (borrar tus datos del servidor). |
| `netlify/functions/generate.ts` | `POST /api/v1/generate`: proxy de Gemini con la clave en las variables de Netlify. Mismo protocolo que `server/gemini-proxy.mjs`. |
| `netlify/lib/http.ts` | Utilidades compartidas (no es una función). |
| `netlify/functions/health.ts` | `GET /api/health`: dice si Gemini y la base de datos están configurados (sin revelar nada). |
| `src/services/SyncService.ts` | Cliente: decide qué subir, aplica lo recibido y re-programa los avisos. |
| `src/app/settings/sync.tsx` | Pantalla Ajustes → Sincronización. |

El paquete `@netlify/database` en `package.json` es lo que hace que Netlify cree la base de datos al desplegar.

## Cómo funciona

- **Código de sincronización**: al activar la sincronización, la app genera un código aleatorio de 48 caracteres y lo guarda en el almacenamiento seguro. Para vincular otro dispositivo, copia el código y pégalo allí. El servidor solo guarda su **SHA-256**; quien no tenga el código no puede leer ni escribir.
- **Unidad**: cada recordatorio viaja con sus compleciones como un documento JSON.
- **Conflictos**: gana el cambio con la marca de tiempo (`updatedAt`) más reciente. Si editas lo mismo en dos dispositivos sin conexión, se queda la última edición.
- **Borrados**: se recuerdan con lápidas locales y se propagan.
- **Cuándo**: al abrir la app, unos segundos después de cada cambio (si «Automática» está activado) y con «Sincronizar ahora» o diciendo «sincroniza» al núcleo.
- **Validación**: todo lo que llega del servidor se valida igual que una copia de seguridad; lo no válido se ignora.

## Requisitos y limitaciones (léelos)

1. **Plan de Netlify con créditos.** Netlify Database solo está disponible en planes basados en créditos y consume créditos al usarse. Si tu cuenta no lo permite, el despliegue avisa con `database feature not available for this account` y la sincronización responde con error; el resto de la app sigue funcionando.
2. **Protección del sitio.** Si el sitio tiene activada la protección por contraseña o inicio de sesión del equipo (Visitor access / SSO), la app móvil **no puede** llamar a `/api/...`. Para sincronizar desde el móvil hay que desactivarla. El acceso a los datos sigue protegido por el código de sincronización.
3. **No es tiempo real**: los cambios llegan al sincronizar, no al instante.
4. **Relojes**: «gana el último» usa la hora de cada dispositivo. Si un reloj va muy desfasado, puede ganar el cambio equivocado.
5. **Previsualizaciones**: cada deploy preview de Netlify tiene su propia rama de base de datos, copiada de producción (puede contener tus datos).

## Gemini por Netlify (opcional)

En Netlify → *Site configuration* → *Environment variables*, añade:

- `GEMINI_API_KEY`: tu clave de <https://aistudio.google.com/apikey> (marcada como secreta).
- `PROXY_ACCESS_TOKEN`: un token largo, por ejemplo `openssl rand -hex 32`.
- `GEMINI_MODEL` (opcional).

Después, en la app: Ajustes → Gemini → modo **Proxy**, URL `https://TU-SITIO.netlify.app/api` y el mismo token. La clave de Gemini nunca llega al móvil ni al repositorio.

## Desarrollo local

```bash
npm install -g netlify-cli
netlify dev                                  # sirve la web, las funciones y una Postgres local
netlify database migrations apply            # aplica las migraciones a la base local
```

Nunca apliques cambios de esquema directamente contra la base de datos de producción: se hacen siempre con una migración nueva en `netlify/database/migrations/`.
