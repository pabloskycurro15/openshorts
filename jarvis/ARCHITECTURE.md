# Arquitectura de JARVIS

## Visión general

```
┌──────────────── Clientes ────────────────┐
│  Escritorio (Electron)   PWA    iOS (Capacitor)  │   ← misma UI React (apps/web)
└──────────────┬───────────────────────────┘
               │ REST + WebSocket (contratos @jarvis/shared, token)
┌──────────────▼──────────── Núcleo local (@jarvis/core) ─────────────────────┐
│  API (Fastify)                                                              │
│  ┌────────── Kernel ──────────┐  ┌──────── Seguridad ────────┐              │
│  │ EventBus · ModuleRegistry  │  │ PermissionEngine          │              │
│  │ Config · Logger            │  │ Approvals · AuditLog      │              │
│  └────────────────────────────┘  │ Auth · (Vault, Fase 8/11) │              │
│  ┌────────── ToolRegistry (única puerta de acción) ─────────┐              │
│  └───────────────────────────────────────────────────────────┘              │
│  Módulos: system ✔ · ai · voice · memory · agents · connectors ·            │
│           automations · windows-control · sync · backup                      │
│  Persistencia: SQLite (WAL) + FTS5 (+ sqlite-vec en Fase 6)                  │
└──────────────┬──────────────────────────────────────────────────────────────┘
               │ (solo con autorización y coste aprobado)
     Proveedores de IA · TTS/STT · APIs de conectores · nube de sincronización
```

✔ = implementado. El resto son módulos previstos con interfaz definida en las fases indicadas en ROADMAP.md.

## Principios

1. **Toda acción pasa por una herramienta.** La IA, los agentes, las automatizaciones y los
   conectores nunca ejecutan código directamente: invocan `ToolRegistry.invoke()`, que valida
   argumentos (zod), comprueba permisos, pide confirmación si procede y audita el resultado.
2. **Módulos desacoplados.** Cada módulo declara un manifiesto (`id`, `version`, `dependsOn`) y
   recibe un `ModuleContext` con los servicios del núcleo. Se comunican por el `EventBus` o
   registrando herramientas, nunca importándose entre sí. Las dependencias circulares se detectan
   al arrancar.
3. **Contratos compartidos.** Todo lo que cruza la red se define en `@jarvis/shared` con zod y se
   valida en ambos extremos.
4. **Independencia de proveedor.** `ai/provider.ts` define `AIProvider`; voz, sincronización y
   conectores seguirán el mismo patrón (interfaz + adaptadores).
5. **Fallos aislados.** Un módulo que falla queda en estado `failed`, sus dependientes no arrancan
   y el resto del sistema sigue funcionando (estado `degraded` en `/api/health`).

## Estructura de carpetas

```
jarvis/
├── packages/
│   ├── shared/          Contratos zod y tipos (estados, eventos, permisos, API)
│   └── core/
│       ├── src/
│       │   ├── kernel/      events, modules, config, logger
│       │   ├── security/    permissions, audit, auth
│       │   ├── tools/       registry + builtin/ (system)
│       │   ├── storage/     node:sqlite (envoltorio) y migraciones
│       │   ├── control/     control del equipo: config (listas blancas), paths, fs-tools, os-tools, platform
│       │   ├── voice/       ElevenLabs (vía núcleo)
│       │   ├── memory/      store (híbrido), embedder (modelo local), tools
│       │   ├── agents/      definitions (8 agentes), tasks (coordinador y ejecución), tools
│       │   ├── maintenance/ backup (copias cifradas), diagnostics (diagnóstico, limpieza, actualizaciones)
│       │   ├── notify/      push (Web Push, VAPID)
│       │   ├── automations/ manager (programador, disparadores, ejecución), tools
│       │   ├── connectors/  framework (ConnectorManager), google (OAuth), whatsapp, telegram, github, netlify, openshorts, zip, http
│       │   ├── ai/          provider, anthropic, pricing, budget, conversations, engine, prompt, service
│       │   ├── server/      API REST + WebSocket
│       │   ├── app.ts       composición del núcleo
│       │   └── main.ts      punto de entrada
│       └── test/
└── apps/
    ├── web/             Interfaz React (✔ Fase 2): src/components (AICore, Shell…), src/sections (15),
    │                    src/lib (cliente API, conexión WebSocket, ajustes, router),
    │                    src/voice (✔ Fase 4: reconocimiento, síntesis, troceado por frases, VoiceProvider)
    ├── desktop/         ✔ Electron: src/main.ts (núcleo integrado, ventana, bandeja), preload.ts, master-key.ts
    └── ios/             (Fase 10) Capacitor
```

## Módulos de la 2.0 (`packages/core/src`)
| Carpeta | Qué hace |
|---|---|
| `brain` | Mi cerebro: datos, frases, conversación y herramientas de solo lectura o propuesta para las IAs |
| `state`, `security/lock.ts` | Estados centrales y bloqueo (PIN, passkeys, sesiones) |
| `watch`, `recovery` | Vigilar aplicaciones y recuperar tareas |
| `planning`, `finance`, `reports` | Planes con dependencias, cuentas e informes con datos reales |
| `vision`, `builder` | Analizar imágenes y trabajar sobre una copia de un proyecto |
| `agents/v2-definitions.ts`, `levels.ts`, `evaluation.ts` | Agentes nuevos, niveles de permiso y autoevaluación |

Un agente nuevo es una entrada en las definiciones más sus herramientas en el `ToolRegistry`; el resto no cambia.

## API (v1)

Todas las rutas salvo `/api/ping` requieren `Authorization: Bearer <token>`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/ping` | Comprobación pública de vida |
| GET | `/api/health` | Versión, uptime, modo emergencia, estado de módulos |
| GET | `/api/modules` | Módulos registrados |
| GET | `/api/tools` | Herramientas con JSON Schema, permisos y riesgos |
| POST | `/api/tools/invoke` | `{tool, args}` → `ok` / `pending_approval` / `denied` / `error` |
| GET | `/api/approvals?status=` | Solicitudes de confirmación |
| GET | `/api/approvals/:id` | Detalle y resultado |
| POST | `/api/approvals/:id` | `{decision: approved|denied}` |
| GET | `/api/permissions` | Concesiones vigentes |
| POST | `/api/permissions/revoke` | `{principal, scope?}` — revoca una o todas las de un principal |
| POST | `/api/permissions/revoke-all` | Revoca todas las concesiones |
| GET | `/api/audit?limit=&before=` | Auditoría paginada |
| GET | `/api/audit/verify` | Verifica la cadena de hashes |
| POST | `/api/emergency` | `{lockdown: bool}` — bloqueo total de operaciones con efectos |
| GET | `/api/ai/status` | Configurado, modelo, gasto del mes, límite, avisos |
| PUT | `/api/ai/settings` | `{model?, effort?, monthlyLimitUsd?}` |
| PUT / DELETE | `/api/ai/key` | Guardar (cifrada) o borrar la clave API. Nunca se devuelve |
| POST | `/api/ai/test` | Verifica la clave sin coste (consulta el modelo) |
| GET / DELETE | `/api/conversations[/:id]` | Lista, detalle (sin contenido interno) y borrado |
| POST | `/api/chat` | `{conversationId?, message}` → flujo NDJSON de `ChatEvent` |
| POST | `/api/chat/:id/stop` | Detiene la respuesta en curso |
| GET | `/api/voice/status` | Estado de ElevenLabs y caracteres del mes |
| POST | `/api/voice/event` | Registro de uso del micrófono (auditoría) |
| PUT / DELETE | `/api/voice/elevenlabs/key` | Clave de ElevenLabs (cifrada, nunca se devuelve) |
| PUT | `/api/voice/elevenlabs/settings` | `{enabled?, voiceId?, modelId?, stability?, similarity?}` |
| GET | `/api/voice/elevenlabs/voices` | Voces disponibles |
| POST | `/api/voice/tts` | `{text}` → audio MP3 (solo si está activado) |
| GET / PUT | `/api/agents[/:id]` | Agentes (estadísticas, permisos) y activar/desactivar |
| GET / PUT | `/api/connectors[/:id]` | Conectores (estado, campos, operaciones, actividad) y guardar configuración |
| POST | `/api/connectors/:id/{enable,disable,test}` | Activar (prueba credenciales), desactivar, probar |
| POST | `/api/connectors/:id/actions/:action` | Acciones: WhatsApp `pair`/`logout`/`restart`, Telegram `authorize` |
| DELETE | `/api/connectors/:id/credentials` | Borrar credenciales (desactiva) |
| GET / POST | `/api/automations` | Listar / crear (`enable` opcional) |
| PUT / DELETE | `/api/automations/:id` | Editar (retira permisos) / borrar (revoca permisos) |
| POST | `/api/automations/:id/{enabled,run}` | Activar-desactivar (concede permisos) / ejecutar ahora |
| GET | `/api/automations/:id/runs` | Historial de ejecuciones |
| POST | `/api/automations/scopes` | Permisos que pediría una automatización |
| POST | `/api/automations/parse` | Interpreta una frase y devuelve un borrador (no guarda nada) |
| GET / PUT / POST | `/api/autopilot[/settings\|/goals\|/proposals/:id\|/run]` | Piloto automático: ajustes, objetivos, propuestas y repaso |
| GET | `/api/report`, `/api/queue` | Informe del momento; trabajo en marcha y próximo |
| POST | `/api/proactive` | Pausar o reanudar todo lo que JARVIS hace por su cuenta |
| GET / PUT | `/api/notify` | Qué avisos van al móvil y a Telegram |
| POST | `/api/pair/{start,cancel}` | Código de vinculación (+ QR si hay dirección remota) |
| POST | `/api/pair/complete` | Sin token: canjear el código por el token del dispositivo |
| GET / DELETE | `/api/devices[/:id]` · `/api/me` | Dispositivos vinculados / quién soy |
| GET / POST | `/api/push/{key,subscribe,unsubscribe,test}` | Notificaciones push |
| GET / PUT | `/api/remote` | Acceso en red local y dirección HTTPS pública |
| GET / POST | `/api/backups` | Estado y lista / crear copia (verificada) |
| PUT | `/api/backups/{settings,passphrase,supabase-key}` | Ajustes, frase y clave de Supabase |
| POST | `/api/backups/:id/{verify,restore}` · `/api/backups/supabase-test` | Verificar / preparar restauración / probar Supabase |
| GET | `/api/diagnostics` · `/api/updates` | Diagnóstico / actualizaciones |
| POST | `/api/maintenance/cleanup` | Limpieza y optimización |
| GET / POST / PUT | `/api/security/{alerts,alerts/ack,auto-lockdown}` | Alertas de actividad sospechosa |
| GET | `/oauth/:id/callback` | Vuelta de OAuth (sin token; protegida por «state» de un solo uso) |
| GET / POST | `/api/tasks` | Tareas / encargar un objetivo `{goal}` |
| GET / DELETE | `/api/tasks/:id` | Detalle con subtareas y registro / borrar |
| POST | `/api/tasks/:id/cancel` | Detener |
| GET | `/api/memory?q=&category=&project=&status=` | Búsqueda híbrida y recuentos |
| GET / POST / PATCH / DELETE | `/api/memory[/:id]` | Detalle con relaciones, crear (confirmado), editar, borrar |
| POST | `/api/memory/:id/confirm` | Confirmar una sugerencia |
| POST / DELETE | `/api/memory/links` | Relacionar / desrelacionar |
| GET / PUT | `/api/memory/settings` | Ajustes y estado del modelo de significado |
| POST | `/api/memory/semantic/load` | Descargar y preparar el modelo |
| GET / PUT | `/api/control/config` | Listas blancas de carpetas, aplicaciones y comandos (solo el usuario) |
| GET | `/api/house` | Estado real de los agentes por zona (mapa) |
| GET | `/api/office` | Casa 3D: qué hace de verdad cada agente PF y CityPulse, con los últimos movimientos |
| POST | `/api/office/order` | Encargar trabajo a un agente PF desde su sala (pasa por `pf.work`, como cualquier encargo) |
| GET | `/api/integrations` | Estado de cada integración y qué falta |
| GET / DELETE | `/api/board[/:id]` | Pendientes y objetivos de PF y Hogar |
| GET / PUT | `/api/home/settings` | Activar Jarvis Home y sus ajustes (PIN de adulto) |
| GET | `/api/home/state` | Datos del hogar para la interfaz |
| PUT | `/api/home/pin` | Crear o cambiar el PIN de adulto |
| WS | `/api/events?token=` | Flujo de eventos (`assistant.state`, `approval.*`, `tool.invoked`...) |

## Agentes PF (`packages/core/src/connectors/pf`)
| Archivo | Qué hace |
|---|---|
| `catalog.ts` | Los 14 agentes: con quién habla cada uno y qué operaciones puede pedir la IA |
| `service.ts` | Procesos, puerta de cada agente, avisos hacia JARVIS y claves |
| `connector.ts` | Herramientas `pf.agents`, `pf.guide`, `pf.read`, `pf.work`, `pf.confirm`, `pf.save` y acciones de la interfaz |

La IA de los agentes entra por `/ia/<token>` del concentrador local (`service.ts`): traduce lo que pide cada agente al
servicio de IA de JARVIS, que aplica el modelo elegido, los topes y el registro de gasto (`pf:<agente>` en `ai_usage`).

`JARVIS_PF_DIR` indica la carpeta que contiene los `pf-*`. Los datos quedan en `<datos>/pf/<agente>`.

## Modelo de datos (migración 1)

- `audit_log` — solo inserción (triggers impiden UPDATE/DELETE), `prev_hash` + `hash` SHA-256.
- `permission_grants` — (principal, ámbito, modo `allow|ask`).
- `approvals` — solicitudes de confirmación y su estado.
- `settings` — clave/valor (p. ej. `security.lockdown`).

Las migraciones se versionan con `PRAGMA user_version` y nunca se editan una vez publicadas.

## Herramientas del módulo «control» (Fase 5A)
`fs.folders`, `fs.list`, `fs.read_text` (bajo) · `fs.create_file`, `fs.make_dir`, `app.open`, `browser.open_url`,
`window.focus`, `window.minimize` (medio) · `fs.overwrite_file`, `fs.move`, `fs.delete`, `app.close`,
`command.run` (alto) · `app.list`, `command.list`, `system.processes`, `window.list` (bajo).

## Migración 2 (Fase 3)
- `secrets` — secretos cifrados (iv, tag, ciphertext).
- `conversations`, `messages` — historial de solo inserción; `raw` guarda el contenido original del proveedor.
- `ai_usage` — tokens y coste por llamada (base del control de gasto).

## Flujo de una respuesta (Fase 3)

```
POST /api/chat → ChatEngine.run
  bucle (máx. 15 pasos):
    presupuesto agotado? → error y fin
    estado "pensando" → provider.runTurn (streaming → eventos "text", estado "respondiendo")
    registrar coste → evento "usage" (aviso al cruzar el 80 %)
    negativa? → descartar parcial, informar, fin
    guardar mensaje; ¿herramientas? → estado "ejecutando"
      ToolRegistry.invoke(agent:jarvis, interactive) → ok | pregunta (espera al usuario) | denegado | error
      guardar tool_result de TODAS → siguiente paso
    sin herramientas → fin
```

## Flujo de una invocación

```
invoke(principal, tool, args)
  → ¿existe? → validar args (zod) → calcular ámbitos (pueden depender de args)
  → PermissionEngine.check
       deny  → auditar 'denied'
       ask   → crear aprobación (TTL 10 min) → evento approval.requested → auditar 'pending'
                 usuario aprueba → (re-comprobar emergencia) → ejecutar → auditar
       allow → ejecutar → auditar 'success' / 'failure'
```
