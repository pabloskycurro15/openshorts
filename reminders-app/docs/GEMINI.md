# Configurar Gemini

La IA es **opcional**. Sin ella, la app funciona igual: creación manual, calendario, notificaciones y un intérprete local básico de órdenes ("recuérdame mañana a las 9 llamar a mamá").

Con Gemini activado se añaden:

- **Lenguaje natural completo**: frases complejas, recurrencias, fechas relativas.
- **Organizador**: sugerencias de reorganización, conflictos y prioridades. **Nunca aplica cambios sin tu confirmación.**

## Qué datos se envían

| Función | Qué se envía | Qué NO se envía |
|---|---|---|
| Interpretar una orden | La frase que dices o escribes, la fecha/hora actual y tu zona horaria | Ningún recordatorio |
| Organizador (solo si lo pides y has dado tu consentimiento) | Título, fecha, hora, categoría y prioridad de los pendientes de los **próximos 7 días y vencidos** (máx. 40), con referencias anónimas `r1`, `r2`… | Notas, identificadores internos, completados, recordatorios más lejanos |

Las búsquedas, las listas ("¿qué tengo hoy?") y las confirmaciones se resuelven **en el móvil**, con los datos reales de la base de datos local. Gemini **no** calcula fechas: devuelve una *expresión* (p. ej. "el próximo martes") que la app resuelve localmente con tu zona horaria. Todo lo que devuelve la IA se valida antes de mostrarlo.

## Opción A: clave propia en el dispositivo (la más sencilla)

1. Crea una clave en **Google AI Studio**: <https://aistudio.google.com/apikey>.
2. En la app: **Ajustes → Gemini → Modo "Clave propia"**.
3. Pega la clave y pulsa **Guardar**, y después **Probar conexión**.

La clave se guarda en el almacenamiento seguro del sistema (Keychain en iOS, Keystore en Android) mediante `expo-secure-store`. **No** se escribe en el código, ni en `.env`, ni en las copias de seguridad exportadas.

> Inconveniente: la clave vive en el teléfono. Es razonable para uso personal; si vas a distribuir la app a otras personas, usa la opción B.

## Opción B: proxy propio (la clave nunca sale del servidor)

El repositorio incluye un proxy mínimo, sin dependencias: `server/gemini-proxy.mjs` (requiere Node 18 o superior).

```bash
cd reminders-app
cp server/.env.example server/.env    # rellena GEMINI_API_KEY y PROXY_ACCESS_TOKEN
set -a; . server/.env; set +a
npm run proxy                          # escucha en :8787
```

Genera el token de acceso con `openssl rand -hex 32`.

Qué hace el proxy:

- `GET /health` devuelve `{ ok: true, model }`.
- `POST /v1/generate` recibe `{ system, prompt }` con `Authorization: Bearer <PROXY_ACCESS_TOKEN>` y devuelve `{ text }`.
- Limita peticiones por IP (`RATE_LIMIT_PER_MINUTE`), el tamaño del cuerpo (64 KB) y el tiempo de espera (25 s).
- No guarda ni registra el contenido de las peticiones. No reenvía los errores de Google al cliente.

**Despliégalo detrás de HTTPS** (Caddy, Nginx, Fly.io, Render, Cloud Run…). Después, en la app: **Ajustes → Gemini → Modo "Proxy"**, introduce la URL y el token, y pulsa **Probar conexión**.

Si quieres que la URL venga rellenada por defecto, define `EXPO_PUBLIC_GEMINI_PROXY_URL` en `.env`. El token **no** va ahí: todo lo `EXPO_PUBLIC_*` es público dentro del paquete de la app.

## Modelo

Por defecto se usa `gemini-3.5-flash-lite`. Puedes cambiarlo en Ajustes → Gemini o con `EXPO_PUBLIC_GEMINI_MODEL` (app) / `GEMINI_MODEL` (proxy). Las peticiones piden `responseMimeType: application/json` y `temperature: 0.2`.

## Errores habituales

| Mensaje en la app | Causa probable |
|---|---|
| "La clave o el token de Gemini no son válidos." | Clave mal copiada o revocada, o token del proxy incorrecto (401/403) |
| "Se ha alcanzado el límite de uso de Gemini…" | Cuota de Gemini o límite del proxy (429) |
| "El servicio de IA no está disponible ahora mismo." | Error 5xx del servicio o del proxy; se reintenta una vez automáticamente |
| "No hay conexión con el servicio de IA…" | Sin red o tiempo de espera agotado (25 s) |
| "La IA devolvió una respuesta que no se pudo interpretar." | JSON no válido o petición bloqueada; la respuesta se descarta |

Si la IA falla, el asistente recurre al intérprete local cuando puede.
