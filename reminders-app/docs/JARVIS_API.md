# Integración con JARVIS: especificación de la API v1

> **Estado:** JARVIS **todavía no existe**. La app incluye el conector y esta especificación para que, cuando se construya el servidor JARVIS, pueda conectarse sin cambiar la app. La integración viene **desactivada** y no hace ninguna petición hasta que el usuario introduce la URL y el token y la activa en **Ajustes → JARVIS**.

## Modelo de comunicación ("pull")

Un móvil no puede actuar como servidor fiable: cambia de IP, está detrás de NAT y el sistema suspende las apps. Por eso **la app siempre inicia las conexiones** y JARVIS solo responde:

```
App ──GET  /api/v1/health──────────────────▶ JARVIS   (prueba de conexión)
App ──POST /api/v1/devices/register────────▶ JARVIS   (alta del dispositivo)
App ──POST /api/v1/events──────────────────▶ JARVIS   (cambios en recordatorios)
App ──GET  /api/v1/commands?deviceId=…─────▶ JARVIS   (¿hay órdenes para mí?)
App ──POST /api/v1/commands/{id}/result────▶ JARVIS   (resultado de cada orden)
```

- **Cuándo consulta órdenes**: cada `pollSeconds` (60 s por defecto, mínimo 15 s), **solo con la app en primer plano**. Con la app cerrada no se consulta; las órdenes esperan en JARVIS hasta la siguiente consulta.
- **Eventos**: cada cambio genera un evento. Si no se puede enviar, se guarda en una cola local (máx. 200; se descartan los más antiguos) y se reintenta en el siguiente envío o consulta.
- Se procesan como máximo **20 órdenes** por consulta.

## Transporte y seguridad

| | |
|---|---|
| Esquema | **HTTPS** obligatorio. HTTP solo se acepta para `localhost`, `*.local` y rangos privados (10/8, 172.16/12, 192.168/16) |
| Autenticación | `Authorization: Bearer <token>`. El token lo genera JARVIS y el usuario lo pega en la app, que lo guarda en el almacenamiento seguro |
| Versión | Cabecera `X-Api-Version: 1.0` en todas las peticiones; prefijo de ruta `/api/v1` |
| Formato | `Content-Type: application/json` |
| Tiempo de espera | 15 s por petición |
| Permisos | Por defecto **solo lectura**. Las operaciones de escritura exigen que el usuario active "Permitir cambios" (`allowWrite`). Si no, la app responde `forbidden` |

Las copias de seguridad exportadas **no** incluyen la URL ni el token de JARVIS.

### Códigos HTTP que la app interpreta

| Código | Efecto en la app |
|---|---|
| 2xx | OK (un cuerpo vacío también es válido) |
| 401 / 403 | Error de autenticación ("revisa el token") |
| Otros 4xx | Error de protocolo |
| 5xx / red / tiempo de espera | Error de red; los eventos quedan en cola |

## Versionado

- `GET /health` debe devolver `apiVersion`. La app acepta cualquier `1.x` y rechaza otra versión mayor.
- Cambios **compatibles** (campos nuevos opcionales, operaciones nuevas) incrementan la versión menor. La app ignora los campos que no conoce.
- Cambios **incompatibles** incrementan la mayor (`/api/v2`, `JARVIS_API_MAJOR` en `src/integrations/jarvis/protocol.ts`).

## Endpoints

### `GET /api/v1/health`

```json
{ "status": "ok", "apiVersion": "1.0", "name": "JARVIS casa" }
```

### `POST /api/v1/devices/register`

```json
{
  "deviceId": "8f0c…",
  "app": "recordatorios-ia",
  "appVersion": "1.0.0",
  "apiVersion": "1.0",
  "capabilities": ["getReminders","getTodayTasks","getNextReminder","createReminder","updateReminder","completeReminder","deleteReminder"]
}
```

`deviceId` es un UUID aleatorio generado en la instalación (no es un identificador de hardware). Respuesta: cualquier 2xx.

### `POST /api/v1/events`

```json
{
  "deviceId": "8f0c…",
  "events": [
    { "id": "uuid", "type": "reminder.created", "occurredAt": "2026-12-08T17:00:00.000Z", "reminder": { "…ReminderDTO" } },
    { "id": "uuid", "type": "reminder.completed", "occurredAt": "…", "reminder": { "…" }, "occurrenceDate": "2026-12-08" },
    { "id": "uuid", "type": "reminder.deleted", "occurredAt": "…", "reminderId": "…" },
    { "id": "uuid", "type": "reminders.imported", "occurredAt": "…" }
  ]
}
```

Tipos: `reminder.created`, `reminder.updated`, `reminder.completed`, `reminder.deleted`, `reminders.imported`. JARVIS debe deduplicar por `id` del evento, porque tras un fallo de red puede recibir el mismo evento dos veces.

### `GET /api/v1/commands?deviceId=…`

```json
{
  "commands": [
    { "id": "cmd-1", "op": "getTodayTasks" },
    { "id": "cmd-2", "op": "createReminder", "params": { "data": { "title": "Llamar a Ana", "date": "2026-12-09", "time": "18:30" } } }
  ]
}
```

JARVIS debe entregar cada orden hasta recibir su resultado. Sin órdenes: `{ "commands": [] }`.

### `POST /api/v1/commands/{id}/result`

```json
{ "deviceId": "8f0c…", "id": "cmd-1", "ok": true, "data": [ { "…ReminderDTO" } ] }
```

```json
{ "deviceId": "8f0c…", "id": "cmd-2", "ok": false, "error": { "code": "forbidden", "message": "El usuario no ha autorizado a JARVIS a modificar recordatorios" } }
```

Códigos de error: `bad_request`, `not_found`, `forbidden`, `validation`, `unsupported`, `internal`.

## Operaciones

| `op` | Escritura | `params` | `data` devuelto |
|---|---|---|---|
| `getReminders` | No | `{ status?: "pending" \| "completed" }` | `ReminderDTO[]` |
| `getTodayTasks` | No | — | `ReminderDTO[]` (pendientes con aparición hoy) |
| `getNextReminder` | No | — | `ReminderDTO \| null` |
| `createReminder` | Sí | `{ data: ReminderFields }` (`title`, `date`, `time` obligatorios) | `ReminderDTO` |
| `updateReminder` | Sí | `{ id, data: Partial<ReminderFields> }` | `ReminderDTO` |
| `completeReminder` | Sí | `{ id }`; en recurrentes completa la aparición actual | `ReminderDTO` |
| `deleteReminder` | Sí | `{ id }` | `{ "deleted": true }` |

`ReminderFields` (solo se aceptan estas claves; el resto se ignora):

```ts
{
  title: string;            // 1–200 caracteres
  notes?: string;           // ≤ 2000
  category?: 'study'|'exam'|'homework'|'appointment'|'event'|'habit'|'daily'|'other'|`custom:${string}`;
  priority?: 'low'|'medium'|'high'|'urgent';
  date: 'YYYY-MM-DD';       // hora local del dispositivo
  time: 'HH:mm';            // 24 h, hora local
  recurrence?: { freq: 'none'|'daily'|'weekly'|'monthly'; interval: number; weekdays: number[] /*0=domingo*/; until: 'YYYY-MM-DD'|null };
}
```

Todo se valida con las mismas reglas que la app (`src/domain/validation.ts`). Un fallo devuelve `validation`.

### `ReminderDTO`

```ts
{
  id: string;
  title: string;
  notes: string;
  category: string;
  priority: 'low'|'medium'|'high'|'urgent';
  startDate: 'YYYY-MM-DD';   // primera aparición
  date: 'YYYY-MM-DD';        // próxima aparición pendiente
  time: 'HH:mm';
  timeZone: string;          // p. ej. "Europe/Madrid": fecha y hora son locales a esta zona
  recurrence: Recurrence;
  status: 'pending'|'completed';
  completedAt: string|null;  // ISO 8601
  updatedAt: string;         // ISO 8601
}
```

## Lo que se necesita de JARVIS para conectarlo

1. URL base pública con HTTPS (o una IP o nombre de la red local).
2. Mecanismo para emitir tokens por dispositivo, y para revocarlos.
3. Implementar los 5 endpoints anteriores con la versión `1.x`.
4. Una cola de órdenes por `deviceId`, con entrega al menos una vez y deduplicación de eventos por `id`.
5. (Opcional) Si JARVIS necesita avisar al móvil con la app cerrada, harían falta **notificaciones push** (FCM/APNs). Eso **no está implementado**: requeriría credenciales de Firebase/Apple y cambios en la app.

## Código relevante

- `src/integrations/jarvis/protocol.ts`: tipos y versión.
- `src/integrations/jarvis/JarvisConnector.ts`: HTTP, cola, estado.
- `src/integrations/jarvis/JarvisCommandHandler.ts`: ejecución de órdenes sobre `ReminderService`.
- `tests/unit/jarvis.test.ts`: pruebas con un servidor simulado.
