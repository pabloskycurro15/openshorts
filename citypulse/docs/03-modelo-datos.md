# 3. Modelo de datos

Implementado en `supabase/migrations/20261219000000_initial_schema.sql` y probado con `npm run db:test` (PostgreSQL 16 + PostGIS efímero, con un *stub* mínimo de `auth` de Supabase).

## 3.1 Entidades

```
cities ─┬─< zones
        ├─< establishments ──< establishment_versions
        │        └── establishment_links (deduplicación entre fuentes)
        ├─< indicator_observations >── indicator_definitions
        │        └── supersedes_id (revisiones)        vista: indicator_latest
        └─< opportunities ──< opportunity_versions
                 ├──< opportunity_scores (sólo inserción)
                 └── agent_run_id ─> agent_runs ──< agent_results

sources ──< ingestion_runs ──< raw_snapshots
assistant_conversations ──< assistant_messages ─> agent_runs
reports · notifications · app_settings · app_admins
integration_clients ──< integration_audit_log   (API JARVIS)
```

## 3.2 Procedencia (en cada registro de datos)

| Campo exigido | Columna |
|---|---|
| Fuente | `source_id` → `sources` (con licencia, atribución y frecuencia) |
| Fecha de obtención | `retrieved_at` |
| Fecha de actualización en origen | `source_updated_at` (null si la fuente no la publica) |
| Identificador original | `original_id` (único por fuente en establecimientos) |
| Ciudad | `city_id` |
| Tipo de dato | `data_type` + `nature` (`fact` / `estimate` / `hypothesis`) |
| Trazabilidad | `ingestion_run_id` → ejecución y su instantánea bruta |

## 3.3 Histórico

| Tabla | Estrategia |
|---|---|
| `indicator_observations` | Sólo inserción (trigger bloquea UPDATE/DELETE). Una revisión de la fuente inserta una fila nueva con `supersedes_id`. |
| `establishments` | Estado actual; cada cambio de contenido guarda la versión anterior en `establishment_versions`. "Visto de nuevo" no genera versión. DELETE prohibido; si desaparece de la fuente se marca `missing_since` (no "cerrado"). |
| `opportunities` | Versionado por trigger en `opportunity_versions`. |
| `opportunity_scores` | Sólo inserción; una fila por cálculo con versión de método, entradas y entradas ausentes. |
| `integration_audit_log` | Sólo inserción. |

## 3.4 Garantías impuestas por la base de datos (probadas)

1. Una fuente no puede activarse sin `terms_reviewed`.
2. Observaciones inmutables; la vista `indicator_latest` devuelve la versión vigente.
3. Estimaciones e hipótesis requieren `method`.
4. Versionado sólo ante cambios de contenido; establecimientos no se borran.
5. Notificaciones deduplicadas por `dedupe_key` (se incrementa `occurrences`).
6. Puntuación `insufficient_data` ⇒ `value` nulo y entradas ausentes declaradas; `computed` ⇒ valor 0–100.
7. RLS: `anon` sin privilegios; autenticado no administrador no ve filas; el administrador lee pero no puede escribir observaciones ni leer credenciales de integración.

## 3.5 Puntuaciones (contrato; métodos en Fase 5)

| Indicador | Qué mide | Entradas previstas | Si faltan |
|---|---|---|---|
| Demanda estimada | Tamaño del público potencial | población, plazas turísticas, estacionalidad (paro/afiliación mensual como proxy), renta | `insufficient_data` si falta población |
| Nivel de competencia | Presencia de oferta similar | establecimientos del sector en radio/zona, cobertura OSM | `insufficient_data` si la cobertura del sector es desconocida |
| Potencial estimado | Combinación demanda / competencia | las dos anteriores | no se calcula sin ambas |
| Calidad de la evidencia | Fiabilidad del conjunto | nº de fuentes independientes, antigüedad, cobertura, naturaleza de las afirmaciones | — |

La **categoría** (`high` / `medium` / `low`) sólo se asigna si la calidad de evidencia ≥ 40; si no, `insufficient_evidence`. Son **índices ordinales**, no probabilidades; la UI lo indicará junto a cada valor con su desglose.

## 3.6 Lecturas agregadas

- `public.dashboard_snapshot(p_series_codes text[])` — instantánea del centro de control (Fase 2). `SECURITY INVOKER`: respeta RLS; ejecutable sólo por `authenticated`. Los recuentos de establecimientos se devuelven **por fuente** (registros de una muestra, no censo).
