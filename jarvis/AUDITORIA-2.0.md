# JARVIS 2.0 — Fase 1: auditoría del sistema actual

Fecha: 2026-12-20 · Base auditada: JARVIS 1.4.0 (commit `2ae7374`, rama `claude/peaceful-maxwell-2nmkbw`).
Alcance: código de `jarvis/` y de las aplicaciones del ecosistema encontradas en los repositorios del usuario.

> Regla de esta auditoría: solo se marca como «existe» lo que está en el código y tiene pruebas. Lo diseñado
> pero no implementado se marca como tal.

## 1. Arquitectura actual (resumen)

Monorepo npm: `packages/shared` (contratos zod), `packages/core` (Node 22 + Fastify + SQLite `node:sqlite`),
`apps/web` (React 19 + Vite), `apps/desktop` (Electron, Windows y Mac), `apps/mobile` (Capacitor iOS / PWA).
256 pruebas (Vitest), typecheck y lint con 0 avisos.

El núcleo es un **servidor HTTP independiente** (`packages/core/src/main.ts`): el escritorio lo arranca dentro de
Electron, pero también puede ejecutarse solo con `node` en cualquier máquina. Esto es clave para el 24/7 en la nube.

## 2. Mapa de los módulos pedidos frente a lo que ya existe

| Módulo pedido (2.0) | Qué hay hoy | Dónde | Estado | Qué falta |
|---|---|---|---|---|
| JARVIS CORE | Kernel de módulos, bus de eventos, motor de chat con herramientas | `kernel/`, `ai/engine.ts`, `ai/loop.ts`, `app.ts` | ✅ Funciona | Interfaces formales entre módulos nuevos |
| MODEL ROUTER | Clasificador local gratuito (sencilla/media/compleja, acción, web, sensible) y cadenas de respaldo | `ai/router.ts`, `ai/service.ts` | ✅ Funciona | Elegir también **agente**, herramientas y prioridad; estimar coste antes; papeles por modelo (Haiku = clasificar, GPT = 2.ª opinión, Opus = planificar); modelos configurables por el usuario; caché contra llamadas duplicadas |
| Modelos | Opus 5.5, Sonnet 5.5, Haiku 5.5, GPT Terra (`gpt-6.1-terra`), Gemini 3.8 Flash y 3.5 Flash-Lite (gratis), Ollama local | `ai/anthropic.ts`, `openai.ts`, `gemini.ts`, `ollama.ts`, `pricing.ts` | ✅ Conectados (claves del usuario, separadas de Claude Code) | Catálogo editable (añadir/retirar modelos sin tocar código). Actualizar la búsqueda web de Claude a `web_search_20260318` |
| FALLBACK SYSTEM | Enfriamiento por modelo tras 429/5xx, siguiente candidato de la cadena | `ai/service.ts`, `ai/loop.ts` | ✅ Funciona | Reintentos por **agente** y por subtarea, no solo por modelo |
| Presupuesto | Límite mensual en dólares, coste por llamada, aviso al 80 % | `ai/budget.ts` | ✅ Funciona | Presupuesto por agente y por objetivo del Autopilot |
| AGENT MANAGER | 8 agentes fijos (investigador, programador, documental, productividad, analista, sistema, automatización, integraciones), activar/desactivar, estadísticas, identidad de permisos propia (`agent:<id>`) | `agents/definitions.ts`, `agents/tasks.ts` | ✅ Funciona | Agentes **configurables** (instrucciones, modelo preferido, herramientas) guardados en BD; historial por agente; agentes nuevos: supervisor, PF Business, CityPulse, Bóveda, Órbita |
| TASK ORCHESTRATOR | Coordinador que divide un objetivo en ≤ 6 subtareas, las ejecuta en orden y sintetiza | `agents/tasks.ts` | 🟡 Parcial | **Dependencias** entre subtareas y ejecución en **paralelo**; reintentos controlados; prioridad; **reanudar** tareas tras un reinicio (hoy se marcan como fallidas); paso de supervisión |
| SUPERVISOR | No existe como agente | — | ❌ | Agente revisor con criterios (cumple instrucciones, coherencia, fuentes) y bucle de corrección limitado |
| SCHEDULER | Automatizaciones: diaria, intervalo, una vez, al recibir WhatsApp o Gmail, condición de CPU/RAM, manual; historial; reintentos; máximo por día; pausar | `automations/manager.ts` | ✅ Funciona | **Lenguaje natural** → disparador; mensual («el día 25»), semanal con día concreto ya existe vía `days`; zona horaria fija Europe/Madrid (hoy usa la del equipo); protección explícita contra ejecución doble entre procesos |
| AUTOPILOT | No existe | — | ❌ | Objetivos permanentes, ciclo de trabajo, propuestas de tareas, informes; limitado por permisos y presupuesto |
| APPROVAL MANAGER | Motor de permisos con riesgo (low/medium/high/critical), aprobaciones pendientes, alto y crítico siempre preguntan, bloqueo de emergencia | `security/permissions.ts`, `tools/registry.ts` | ✅ Funciona | Mapear a los **3 niveles** pedidos (ya equivalen: low/medium = 1, high = 2, critical = 3); aprobar desde **Telegram** con botones |
| Registro de acciones | Auditoría encadenada por hash (detecta manipulación) | `security/audit.ts` | ✅ Funciona | — |
| Secretos | Bóveda cifrada AES-256-GCM; tokens nunca en código | `security/vault.ts` | ✅ Funciona | Leer también de variables de entorno en modo servidor |
| Defensa contra inyección | Contenido externo marcado como no fiable; los agentes no pueden ampliar permisos | `ai/prompt.ts`, `agents/` | ✅ Básica | Reforzar en las herramientas de apps externas (CityPulse, Bóveda…) |
| MEMORY MANAGER | Memoria semántica (embeddings locales), confirmación del usuario, olvido | `memory/` | 🟡 Parcial | Separar espacios: usuario / proyecto / agente / tarea / contexto temporal; cada agente recibe solo lo necesario |
| TELEGRAM GATEWAY | Bot propio, solo obedece al chat autorizado por el usuario, enviar avisos | `connectors/telegram.ts` | 🟡 Parcial | **Notas de voz** (descargar + transcribir), comandos `/status /agents /models /tasks /schedule /report /autopilot /pause /resume /help`, **botones de aprobación**, identificación por *user ID* además del chat |
| Voz | Reconocimiento y síntesis (ElevenLabs y del sistema), Whisper local para transcribir | `voice/` | ✅ Funciona | Reutilizar para las notas de voz de Telegram |
| NOTIFICATION MANAGER | Push (PWA/iOS), Telegram, WhatsApp, llamada (Twilio) | `notify/`, conectores | ✅ Funciona | Preferencias por tipo de aviso y canal |
| Interfaz de control | Paneles de chat, agentes, tareas, automatizaciones, memoria, seguridad, cerebro (modelos y presupuesto) | `apps/web` | 🟡 Parcial | Autopilot, cola de trabajos en vivo, registro de capacidades de apps, configuración de agentes |
| Infraestructura | SQLite + procesos dentro de Node; WebSocket/SSE para eventos | `storage/`, `server/` | ✅ Funciona en un equipo | **Servidor en la nube** para el 24/7 (ver §5) |

## 3. Aplicaciones del ecosistema

| App | Dónde está | Arquitectura real | ¿Tiene API para JARVIS? | Integración propuesta |
|---|---|---|---|---|
| **Órbita** (Recordatorios IA) | Rama `claude/reminders-ai-mobile-app-odl9y3` → `reminders-app/`. **Publicada**: orbita-recordatorios.ample.run | Expo (Android/iOS) + PWA, SQLite en el móvil, servidor Node en Ample, copia en Netlify DB / Supabase | ✅ **Especificada y ya programada en la app**: `docs/JARVIS_API.md` v1. La app llama a JARVIS (modelo *pull*): `/api/v1/health`, `devices/register`, `events`, `commands`, `commands/{id}/result`. Operaciones: leer, crear, actualizar, completar y borrar recordatorios; escritura solo si el usuario activa «Permitir cambios» | Implementar en JARVIS el **lado servidor** de esa API v1 (cola de órdenes por dispositivo, eventos deduplicados por `id`) y un agente Órbita que use esas órdenes. Recordatorios de JARVIS ↔ Scheduler central |
| **Bóveda de apps** | Rama `claude/reminders-ai-mobile-app-odl9y3` → `boveda/` | Netlify Functions + Netlify DB (Postgres) + Netlify Blobs; un propietario con código de acceso (scrypt, cookie de sesión) | 🟡 API REST existe (`/api/items`, `/api/files`), pero **solo con cookie de sesión** tras introducir el código | Añadir a la Bóveda un **token de servicio** de solo lectura (cabecera Bearer, hash en BD) para que JARVIS consulte el catálogo sin guardar el código maestro. Agente Bóveda: buscar apps, leer su ficha y capacidades |
| **CityPulse** | Rama `claude/busy-ride-kbyp5a` → `citypulse/` | Supabase (Postgres + PostGIS, Edge Functions Deno) + web React; dominio con puntuación determinista | ❌ **Aún no**. Está en la Fase 3 de 10: base de datos y panel listos; **los conectores de fuentes (OSM, INE, IECA…) y la API para JARVIS (`api-v1`, Fase 10) solo están diseñados**. No hay todavía «motores de búsqueda» que reutilizar | Cuando exista `api-v1` (clave `cp_…` con *scopes*), JARVIS la usará como herramientas. Mientras tanto: el agente CityPulse puede leer solo lo que ya está en su BD, o esperar. **No duplicaré** sus conectores en JARVIS |
| **PF Business** | ❓ **No encontrada** en los repositorios a los que tengo acceso (openshorts, aplicacionesssssz —vacío—, Aplicaciones- —vacío—) ni en Netlify/Ample por nombre | — | — | Necesito saber dónde está (repositorio, URL o plataforma) |
| OpenShorts, GitHub, Netlify, Google, WhatsApp, Spotify… | `connectors/` | — | ✅ Ya son conectores de JARVIS | Registrarlos en el registro central de capacidades |

## 4. Código reutilizable (no se reconstruye)

- `ToolRegistry` + `PermissionEngine` + aprobaciones → base del Approval Manager y de las apps como herramientas.
- `connectors/framework.ts` → patrón para conectar PF Business, Bóveda, Órbita y CityPulse (credenciales en la bóveda, estado, herramientas con riesgo).
- `agents/tasks.ts` → se amplía a orquestador con dependencias, no se sustituye.
- `automations/manager.ts` → es el Scheduler; se le añade lenguaje natural, mensual y zona horaria.
- `ai/router.ts` + `ai/service.ts` → se amplían con papeles por modelo y decisión de agente.
- `voice/` (Whisper local) → transcripción de notas de voz de Telegram.

## 5. Decisión de infraestructura (propuesta)

- **No hace falta Redis ni PostgreSQL** para un único usuario: SQLite con transacciones y bloqueos por fila cubre colas,
  reintentos y deduplicación con muchas menos piezas. Se reconsideraría solo si hubiera varios servidores.
- **24/7 con el ordenador apagado** requiere un **servidor en la nube** que ejecute `packages/core`. Opciones:
  un VPS pequeño (~4–6 €/mes) o Ample (donde ya está Órbita). **Esto tiene coste y necesita tu autorización.**
  Hasta entonces, el modo 24/7 funciona mientras el PC/Mac esté encendido (ya existe «mantener despierto»).
- Telegram sigue funcionando por *long polling* (no exige dominio público). Órbita sí necesita que JARVIS tenga una
  URL HTTPS accesible desde el móvil → otra razón para el servidor en la nube (o Tailscale, ya documentado en TELEFONO.md).

## 6. Riesgos detectados

1. Coste: el Autopilot puede gastar sin que estés delante → presupuesto propio y tope por ejecución, desactivado por defecto.
2. Dependencias externas no listas: CityPulse (API en Fase 10) y PF Business (sin localizar).
3. Terra: en JARVIS está integrado como `gpt-6.1-terra` de OpenAI (API oficial `api.openai.com`). Se mantendrá
   configurable; si «Terra» para ti es otro servicio, se cambia en el catálogo sin tocar código (Fase 2).

## 7. Plan por fases (ajustado a lo que ya existe)

Estado a 2026-12-23: fases 2 a 9 hechas. De la 10 están las pruebas y los archivos del servidor; falta autorizar el coste.

| Fase | Contenido | Tipo |
|---|---|---|
| 2 | Router 2.0: papeles por modelo, catálogo editable, elección de agente, coste estimado, caché de duplicados, Europe/Madrid | Ampliar |
| 3 | Agent Manager 2.0 (agentes configurables en BD) + **registro central de capacidades** | Ampliar |
| 4 | Órbita (API v1 servidor), Bóveda (token de servicio), CityPulse (cuando tenga API), PF Business (cuando se localice) | Nuevo |
| 5 | Agente supervisor; investigador y analista con supervisión | Ampliar |
| 6 | Orquestador con dependencias, paralelo, reintentos, prioridad y reanudación | Ampliar |
| 7 | Autopilot + Scheduler en lenguaje natural | Nuevo + ampliar |
| 8 | Telegram 2.0: voz, comandos, aprobaciones con botones | Ampliar |
| 9 | 3 niveles de autorización visibles, memoria por espacios, refuerzo anti-inyección | Ampliar |
| 10 | Pruebas integrales y despliegue en servidor (si se autoriza el coste) | Nuevo |
