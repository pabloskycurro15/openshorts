# Fase 4 — Mapas y conectores: informe

Fecha: 2026-12-20. Estado: **parcial**. Tres de los cuatro criterios se cumplen con datos reales; la cobertura OSM queda bloqueada por las condiciones de uso de Overpass (ver §3).

## 1. Hecho

| Pieza | Detalle |
|---|---|
| `packages/connectors` | Conectores **puros** (planifican peticiones y parsean; sin E/S): OSM/Overpass, INE padrón (Tempus3), Registro de Turismo de Andalucía (OpenRTA). Ejecutor `runIngestion` con dependencias inyectadas. |
| Edge Function `ingest` | Bundle generado (`npm run build:functions`, ~29 kB, sin zod). Autorización: secreto de cron (Vault, vía `verify_cron_secret`) **o** JWT de un usuario de `app_admins`. La clave de servicio no sale del servidor. |
| Migración `20261223000000` | RPC de ingesta idempotentes sólo para `service_role` (`ingest_begin/establishments/mark_missing/observations/city_boundary/raw_snapshot/finish`); bloqueo consultivo contra ejecuciones solapadas; rechazo de puntos fuera del bbox; RPC de lectura para el admin (`map_features`, `establishment_detail`, `osm_coverage`, `data_center`); tabla `ingestion_schedules`. |
| Programación | `pg_cron` + `pg_net` → `citypulse.invoke_ingest(source, city)` (script `supabase/scripts/schedule-ingestion.sql`, sólo remoto). |
| Instantáneas | Respuestas originales en el bucket privado `raw-snapshots` (gzip + sha256). De OpenRTA sólo se guarda una copia **minimizada** (sin datos de titulares). |
| City Map (`/mapa`) | MapLibre + estilo OpenFreeMap *dark* (sin clave; configurable con `VITE_MAP_STYLE_URL`, sólo https). Capas por fuente, filtros por sector, desaparecidos opcionales, límite municipal, ficha con atributos y procedencia completa, atribuciones ODbL/CC BY. MapLibre se carga de forma diferida. |
| Data Center (`/datos`) | Fuentes con licencia y notas de condiciones, activación (bloqueada si las condiciones no están revisadas), programación por ciudad, «Ejecutar ahora» con la sesión del admin, historial legible de las 10 últimas ejecuciones, tabla de cobertura OSM. |

## 2. Comprobado con datos reales (Supabase `citypulse`)

| Ejecución | Resultado |
|---|---|
| INE padrón — Nerja, Torrox | Correctas. 30 observaciones por municipio (serie anual a 1 de enero). Último año: Nerja 21.693 (2026), Torrox 22.523 (2026). |
| OpenRTA — Nerja | Correcta. 4.633 inscripciones leídas → 119 puntos (alojamiento reglado, restauración, agencias, turismo activo…), 4.505 sólo agregadas, 9 sin coordenadas. Plazas registradas 26.480; viviendas turísticas 4.422 (20.873 plazas). |
| OpenRTA — Torrox | Correcta. 2.337 inscripciones → 17 puntos insertados, **1 rechazado por caer fuera del municipio** (coordenadas erróneas en origen: se descarta en vez de dibujarse mal), 1 guía de turismo excluido. Plazas 12.649; viviendas turísticas 2.002 (9.185 plazas). |
| **Idempotencia** | Segunda ejecución OpenRTA Nerja: 119 recibidos, **0 nuevos, 0 cambiados, 4 observaciones sin cambios**. |
| Fallos registrados | Las primeras ejecuciones fallidas (OpenRTA `size` > 10.000 → HTTP 400; Overpass HTTP 406) quedaron en `ingestion_runs` con su error y generaron un único aviso `update_error`. Corregido el tamaño de página (límite real de la API: 10.000, verificado). |
| Pruebas | `npm run check` en verde (dominio 12, conectores 16, web 53 pruebas; tipos, lint, build). `npm run db:test` en verde (comprobaciones 1–10 y 11a–11j de ingesta, permisos, mapa y Data Center). |
| Interfaz | Revisada en navegador (Chromium, escritorio y móvil) con respuestas simuladas de las RPC: el mapa base, el límite, los puntos, los filtros, la ficha y el Data Center se muestran correctamente. |
| Asesores Supabase | Seguridad: sólo los avisos informativos esperados (tablas de integración sin políticas = denegar todo hasta la Fase 10). Rendimiento: índices sin usar (base de datos recién cargada). |

Las cifras anteriores son **hechos registrados** (registro ≠ actividad efectiva; una inscripción turística no prueba que el negocio opere).

## 3. Pendiente y decisiones

1. **OpenStreetMap — bloqueado por condiciones de uso.** `overpass-api.de` responde ahora que su endpoint público es para herramientas operadas por personas y que el uso automatizado requiere una instancia propia. Una ingesta programada es uso automatizado, así que **la programación OSM está desactivada** (fuente inactiva, nota en `terms_notes`). No se ha buscado otra instancia pública para esquivarlo. Por eso no hay límites municipales cargados ni cobertura OSM real, aunque el código (`osm_coverage`, prueba 11i) está hecho. Alternativas, a decidir por el administrador:
   - **Recomendada:** extracto regional de Geofabrik (ODbL, actualizado a diario), filtrado con `osmium` en un trabajo programado fuera de Supabase (p. ej. GitHub Actions semanal) y enviado a `ingest` como nueva fuente `osm.geofabrik`. Coste cero; requiere un conector nuevo.
   - Instancia Overpass propia (servidor dedicado; coste mensual).
   - Límite municipal: puede cargarse una sola vez desde el CNIG/IGN (CC BY 4.0) sin depender de OSM.
2. **IECA, SEPE y Seguridad Social: sin conector.** IECA y SEPE necesitan confirmar el formato estable de la API o descarga y su licencia; para la Seguridad Social, además, si publica datos por municipio de residencia o de cuenta de cotización. No se implementan a ciegas: aparecen en el Data Center como «conector no implementado».
3. **Mapas de calor de viviendas turísticas: aplazados.** Dibujar viviendas particulares, aunque sea como calor, exige agregarlas antes en rejilla con un umbral mínimo por celda. Hoy sólo se usan los totales municipales.
4. **Verificación con sesión real del administrador.** Depende de los pasos manuales de la Fase 3, dejados para el final: desactivar el registro público, crear el usuario y ejecutar `grant-admin.sql`. Hasta entonces el mapa y el Data Center sólo se han visto con datos simulados en el navegador y con pruebas SQL de permisos.
5. **Revisión de condiciones.** Las notas de OSM, INE y OpenRTA (2026-12-20) las redactó el asistente y están **pendientes de confirmación del administrador**.

Módulos en `registry.ts`: City Map y Data Center en `in_progress` (no `done`: falta OSM y la verificación con sesión real).
