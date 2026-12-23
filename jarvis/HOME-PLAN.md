# Jarvis Home · Plan técnico

Módulo doméstico integrado en el mismo JARVIS: mismo Core, misma base de datos, mismas tareas, mismos modelos de IA,
mismos permisos. No es otra aplicación.

## 1. Lo que ya existe y se reutiliza

| Pieza | Dónde | Qué se hace |
|---|---|---|
| Jarvis Core (coordinador) | `packages/core/src/agents/tasks.ts` | Se amplía: división PF/Home, dependencias, paralelo, revisión, reanudación |
| 8 agentes PF (Investigación, Programación, Documentos, Productividad, Análisis, Sistema, Automatización, Integraciones) | `packages/core/src/agents/definitions.ts` | **No se tocan** sus instrucciones ni herramientas; solo se etiquetan como `pf` |
| Supervisor, CityPulse, PF Business, Bóveda, Órbita | igual | No se tocan |
| Modelos de IA y presupuesto mensual | `packages/core/src/ai/` | Se reutilizan |
| Permisos, aprobaciones, auditoría, bóveda de secretos, emergencia | `packages/core/src/security/`, `tools/registry.ts` | Se reutilizan; se añade barrera PF/Home y PIN de adulto |
| Memoria | `packages/core/src/memory/` | Se añade espacio (`general`, `pf`, `home`) y rechazo de credenciales |
| Base de datos | SQLite (`storage/db.ts`) | Migración 12. Supabase solo es, y sigue siendo, destino opcional de las copias cifradas |
| Google (Gmail, Calendar, Drive), tiempo (Open-Meteo) | `connectors/google.ts`, `tools/builtin/weather.ts` | Se reutilizan; se añade Google Tasks y calendarios compartidos autorizados |

## 2. Lo que no existía

Agentes domésticos, datos del hogar, Home Assistant, Google Tasks, separación PF/Home, estados de tarea con historial,
ejecución en paralelo, revisión antes de entregar, autorización de adulto, estado de agentes para la casa 3D.

## 3. Archivos

**Nuevos** — `packages/core/src/home/` (`store.ts`, `planner.ts`, `tools.ts`, `access.ts`, `reminders.ts`),
`packages/core/src/agents/` (`home-definitions.ts`, `division.ts`, `presence.ts`, `board.ts`),
`packages/core/src/connectors/homeassistant.ts`, `packages/core/src/server/home-routes.ts`,
`apps/web/src/sections/{Hogar,ControlCenter}.tsx` y `sections/hogar/`, y sus pruebas.

**Modificados** — `packages/shared/src/index.ts` (contratos), `packages/core/src/storage/db.ts` (migración 12),
`agents/definitions.ts`, `agents/tasks.ts`, `agents/tools.ts`, `tools/registry.ts`, `memory/store.ts`, `memory/tools.ts`,
`ai/router.ts`, `ai/engine.ts`, `ai/prompt.ts`, `connectors/google.ts`, `app.ts`, `server/http.ts`, `server/agent-routes.ts`;
en la web: `App.tsx`, `sections/{registry,Home,Agents,Tasks,Security}`, `components/{Shell,CommandBar}`, `lib/{api,settings}`,
`styles/theme.css`.

## 4. Fases

1. **Base**: división PF/Home, 8 agentes domésticos, permisos por agente, barrera de datos, memoria por espacios.
2. **Datos del hogar**: almacén, herramientas de cada agente, recordatorios reales.
3. **Orquestación**: enrutado, dependencias, paralelo, revisión, 9 estados, prioridad, historial, detener y reanudar.
4. **Conexiones**: Home Assistant y Google Tasks; estado honesto de cada integración.
5. **Interfaz**: panel, sección Hogar, agentes por zona, tema azul eléctrico, modo claro/oscuro, móvil.
6. **Casa 3D y cierre**: API de estado real de agentes, documentación y pruebas finales.

Cada fase termina con `npm run check` completo (incluye las pruebas anteriores) y un informe.

## 5. Límites que se respetan

- JARVIS no compra, no paga y no mueve dinero: no existe ninguna herramienta que lo haga.
- Precios: solo los que el usuario registre. No se extraen datos de webs de supermercados.
- Nada de conexiones simuladas: lo que no está configurado lo dice y explica qué falta.
- Apple Home no ofrece una API que un servidor pueda usar; se llega a través de Home Assistant o de una app iOS con HomeKit.
