# Base de datos en Netlify: cuentas, copia en la nube, Gemini y avisos push

La app sigue siendo *local-first* (SQLite en el dispositivo), pero ahora **cada persona crea una cuenta** antes de usarla. Las cuentas quedan registradas en la base de datos de Netlify (Postgres).

## Cuentas

- Para crear la cuenta solo hace falta **un nombre** (2–30 caracteres, único sin distinguir mayúsculas ni tildes) y **un número** de 6 a 15 cifras, que funciona como contraseña.
- El número **nunca** se guarda en claro: el servidor guarda un hash *scrypt* con sal. Tras 5 intentos fallidos, la cuenta se bloquea 15 minutos.
- Al entrar, el móvil recibe un token de sesión aleatorio (se guarda en el almacenamiento seguro); el servidor solo guarda su SHA-256.
- Con el mismo nombre y número puedes entrar desde otro móvil y recuperar tus recordatorios.
- Ajustes → Cuenta: cerrar sesión o **borrar la cuenta** (borra la cuenta y todo lo suyo del servidor; lo del móvil se queda).

## Tablas (migraciones en `netlify/database/migrations/`)

| Tabla | Qué guarda |
|---|---|
| `accounts` | id, nombre, clave única del nombre, hash y sal del número, intentos fallidos |
| `sessions` | SHA-256 del token de sesión → cuenta |
| `sync_items` | recordatorios de cada cuenta (JSON) para la copia en la nube |
| `ai_usage` | contador de peticiones a Gemini por cuenta y hora |
| `push_subscriptions` | suscripciones push de los navegadores (PWA) |
| `push_schedule` | próximos avisos calculados por la app, para enviarlos a su hora |

## Qué hay en el repositorio

| Ruta | Qué es |
|---|---|
| `netlify/database/migrations/20261208120000_create_sync_items.sql` | Tabla `sync_items` (Postgres). Netlify la aplica sola al desplegar. **No se edita nunca** una vez aplicada: los cambios van en migraciones nuevas. |
| `netlify/functions/auth.ts` | `/api/v1/auth/register`, `login`, `me`, `logout` y `account` (borrar). |
| `netlify/functions/sync.ts` | `POST /api/v1/sync` (subir cambios y traer los nuevos) y `DELETE /api/v1/sync`. Requiere sesión. |
| `netlify/functions/generate.ts` | `POST /api/v1/generate`: Gemini con la clave en las variables de Netlify. Requiere sesión (límite por hora, `AI_HOURLY_LIMIT`, por defecto 120). |
| `netlify/functions/push.ts` | `/api/v1/push/key`, `subscribe` y `schedule`. |
| `netlify/functions/push-send.ts` | Función programada (cada minuto) que envía los avisos que tocan. |
| `netlify/lib/nextFire.ts` | Pista en Netlify Blobs con la hora del próximo aviso, para no despertar la base de datos sin motivo. |
| `netlify/lib/http.ts` | Utilidades compartidas (no es una función). |
| `netlify/functions/health.ts` | `GET /api/health`: dice si Gemini y la base de datos están configurados (sin revelar nada). |
| `src/services/SyncService.ts` | Cliente: decide qué subir, aplica lo recibido y re-programa los avisos. |
| `src/app/settings/sync.tsx` | Pantalla Ajustes → Sincronización. |

El paquete `@netlify/database` en `package.json` es lo que hace que Netlify cree la base de datos al desplegar.

## Cómo funciona

- **Acceso**: con la sesión de tu cuenta. Nadie más puede leer ni escribir tus recordatorios.
- **Unidad**: cada recordatorio viaja con sus compleciones como un documento JSON.
- **Conflictos**: gana el cambio con la marca de tiempo (`updatedAt`) más reciente. Si editas lo mismo en dos dispositivos sin conexión, se queda la última edición.
- **Borrados**: se recuerdan con lápidas locales y se propagan.
- **Cuándo**: al entrar, al abrir la app, unos segundos después de cada cambio y con «Sincronizar ahora» o diciendo «sincroniza» al núcleo. Se puede desactivar en Ajustes → Cuenta.
- **Validación**: todo lo que llega del servidor se valida igual que una copia de seguridad; lo no válido se ignora.

## Requisitos y limitaciones (léelos)

1. **Plan de Netlify con créditos.** Netlify Database solo está disponible en planes basados en créditos y consume créditos al usarse. Si tu cuenta no lo permite, el despliegue avisa con `database feature not available for this account` y la sincronización responde con error; el resto de la app sigue funcionando.
2. **Protección del sitio.** Si el sitio tiene activada la protección por contraseña o inicio de sesión del equipo (Visitor access / SSO), nadie de fuera de tu equipo de Netlify puede abrir la web ni crear cuentas, y la app móvil no puede llamar a `/api/...`. Para que otras personas se registren, hay que desactivarla.
3. **No es tiempo real**: los cambios llegan al sincronizar, no al instante.
4. **Relojes**: «gana el último» usa la hora de cada dispositivo. Si un reloj va muy desfasado, puede ganar el cambio equivocado.
5. **Previsualizaciones**: cada deploy preview de Netlify tiene su propia rama de base de datos, copiada de producción (puede contener tus datos).

## Gemini

La app usa Gemini **a través de tu cuenta**: la clave vive solo en Netlify.

1. Netlify → recordatorios-ia → *Site configuration* → *Environment variables* → *Add a variable*.
2. Nombre `GEMINI_API_KEY`, valor: tu clave de <https://aistudio.google.com/apikey>. Márcala como secreta si tu plan lo permite.
3. Vuelve a desplegar (o espera al siguiente despliegue).

Mientras no esté puesta, el núcleo funciona con su intérprete local. Opcional: `GEMINI_MODEL`, `AI_HOURLY_LIMIT`.

## Avisos push de la web instalada (PWA)

- La web incluye manifiesto, iconos y *service worker*: se puede **instalar** («Añadir a pantalla de inicio»).
- Al abrirla con la cuenta iniciada, pregunta **«¿Quieres activar las notificaciones?»**. Al aceptar, el navegador se suscribe a push y la app sube su plan de avisos; la función programada `push-send` los envía a su hora **aunque la app esté cerrada** (retraso de hasta ~1 minuto).
- Variables: `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (ya configuradas en el sitio; si las cambias, los navegadores tienen que volver a suscribirse). Opcional `VAPID_SUBJECT`.
- Límites reales: en **iPhone** solo funciona con la web añadida a la pantalla de inicio (iOS 16.4 o superior). En Android y escritorio funciona en Chrome, Edge y Firefox. El sistema puede retrasar avisos en modo ahorro de batería. La función programada se ejecuta cada minuto y consume créditos de Netlify.

### Coste de las notificaciones

Enviar una notificación push no cuesta nada por sí mismo. Lo que gasta es **comprobar** cada minuto si toca enviar algo. Para que eso sea barato:

1. La función mira primero una pista en **Netlify Blobs** (store `push-state`, clave `next`) con la hora del próximo aviso. Si aún no toca, termina **sin despertar la base de datos**.
2. Cuando alguien cambia sus avisos, el servidor marca la pista como «sucia» después de guardarlos. Al minuto siguiente la función consulta la base de datos y guarda la nueva hora.
3. La función solo guarda la hora si nadie tocó la pista mientras consultaba (`onlyIfMatch`). Si hubo un cambio entre medias, la pista sigue sucia y se vuelve a mirar. Así no se pierde ningún aviso.
4. Ante cualquier duda (pista ausente o ilegible, error de Blobs) se consulta la base de datos. Además, hay una comprobación de seguridad cada hora.
5. Si no se puede marcar la pista, el servidor responde con un error y la app reintenta la subida (de 30 s a 5 min).

La base de datos sigue siendo la única fuente de verdad. La pista solo ahorra consultas.

## Desarrollo local

```bash
npm install -g netlify-cli
netlify dev                                  # sirve la web, las funciones y una Postgres local
netlify database migrations apply            # aplica las migraciones a la base local
```

Nunca apliques cambios de esquema directamente contra la base de datos de producción: se hacen siempre con una migración nueva en `netlify/database/migrations/`.
