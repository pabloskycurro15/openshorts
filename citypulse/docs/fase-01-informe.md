# Informe — Fase 1: arquitectura y estructura

Fecha: 2026-12-19

## Hecho

- Análisis de requisitos y revisión crítica (`01-analisis.md`).
- Arquitectura, estructura de carpetas, diseño del AI Core, seguridad y ADR (`02-arquitectura.md`).
- Modelo de datos completo en SQL: 23 tablas, PostGIS, RLS forzada, histórico inmutable, deduplicación de avisos, tablas de la API JARVIS (`03-modelo-datos.md`, `supabase/migrations/`).
- Catálogo inicial: 2 ciudades con identificadores verificados (INE 29075/29091, relaciones OSM 345092/347400), 9 fuentes con frecuencia real de publicación, 8 definiciones de indicadores. **Sin cifras estadísticas.**
- Integraciones y diseño de la API JARVIS (`04-integraciones.md`); riesgos (`05-riesgos-limitaciones.md`); plan por fases con criterios de aceptación (`06-plan-entregas.md`).
- Monorepo npm: `packages/domain` (contratos Zod compartidos + lógica pura) y `web` (React 19 + TypeScript + Vite + Tailwind 4 + React Router).
- Shell web responsive: barra lateral en escritorio, barra inferior en móvil, página de estado con comprobación real de configuración, módulos pendientes declarados explícitamente sin datos de ejemplo.

## Comprobado

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` (dominio + web, `strict`) | ✅ |
| `npm run lint` (oxlint) | ✅ sin avisos |
| `npm run test` — dominio | ✅ 12 pruebas (procedencia, método obligatorio en estimaciones, frecuencia efectiva, taxonomía OSM, puntuación con datos insuficientes, categoría bloqueada sin evidencia) |
| `npm run test` — web | ✅ 13 pruebas (validación de entorno y bloqueo de secretos `VITE_*`, cada ruta pendiente lo declara, ajustes muestra estado real) |
| `npm run db:test` — esquema en PostgreSQL 16 + PostGIS | ✅ 7 grupos de garantías (activación de fuentes, inmutabilidad, revisiones, versionado, no borrado, deduplicación, coherencia de puntuaciones, RLS anon / no admin / admin) |
| `npm run build` | ✅ |
| Revisión visual escritorio y móvil | ✅ |

## Pendiente / no hecho (deliberadamente)

- Ningún módulo funcional todavía: todos figuran como pendientes salvo Configuración (en curso).
- Esquema no aplicado a un Supabase real (Fase 3). El test usa un *stub* de `auth`.
- Ningún conector ni dato descargado (Fase 4). Overpass no fue accesible desde este entorno.
- Métodos concretos de puntuación (Fase 5): sólo existe el contrato y la regla de insuficiencia.
- PWA (manifest/service worker) en Fase 9.

## Decisiones que necesito del administrador antes de la Fase 3

1. ¿Creo el proyecto Supabase con la conexión disponible o usarás uno existente?
2. ¿Mantener el proyecto en `citypulse/` dentro de este repositorio o moverlo a un repositorio propio?
3. Proveedor de teselas para el mapa (o PMTiles propio).
