# Fase 4 — Mapas y conectores: informe

Fecha: 2026-12-20. Estado: **parcial**. Los cuatro criterios de la fase se cumplen con datos reales, OSM incluido desde el extracto de Geofabrik (§4). Siguen pendientes los conectores IECA, SEPE y Seguridad Social y la verificación con la sesión real del administrador (§3).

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
| Pruebas | `npm run check` en verde (dominio 12, conectores 25, web 54 pruebas; tipos, lint, build). `npm run db:test` en verde (comprobaciones 1–10 y 11a–11j de ingesta, permisos, mapa y Data Center). |
| Interfaz | Revisada en navegador (Chromium, escritorio y móvil) con respuestas simuladas de las RPC: el mapa base, el límite, los puntos, los filtros, la ficha y el Data Center se muestran correctamente. |
| Asesores Supabase | Seguridad: sólo los avisos informativos esperados (tablas de integración sin políticas = denegar todo hasta la Fase 10). Rendimiento: índices sin usar (base de datos recién cargada). |

Las cifras anteriores son **hechos registrados** (registro ≠ actividad efectiva; una inscripción turística no prueba que el negocio opere).

## 3. Pendiente y decisiones

1. **OpenStreetMap por Overpass: descartado.** `overpass-api.de` indica que su endpoint público es para herramientas operadas por personas y que el uso automatizado requiere una instancia propia. La fuente `osm.overpass` y su programación están **desactivadas** (el código se conserva). OSM llega ahora por el extracto de Geofabrik (§4).
2. **IECA, SEPE y Seguridad Social: sin conector.** IECA y SEPE necesitan confirmar el formato estable de la API o descarga y su licencia; para la Seguridad Social, además, si publica datos por municipio de residencia o de cuenta de cotización. No se implementan a ciegas: aparecen en el Data Center como «conector no implementado».
3. **Mapas de calor de viviendas turísticas: aplazados.** Dibujar viviendas particulares, aunque sea como calor, exige agregarlas antes en rejilla con un umbral mínimo por celda. Hoy sólo se usan los totales municipales.
4. **Verificación con sesión real del administrador.** Depende de los pasos manuales de la Fase 3, dejados para el final: desactivar el registro público, crear el usuario y ejecutar `grant-admin.sql`. Hasta entonces el mapa y el Data Center sólo se han visto con datos simulados en el navegador y con pruebas SQL de permisos.
5. **Revisión de condiciones.** Las notas de OSM, INE y OpenRTA (2026-12-20) las redactó el asistente y están **pendientes de confirmación del administrador**.

## 4. OpenStreetMap desde el extracto de Geofabrik (fuente `osm.geofabrik`)

**Flujo.** Un trabajo semanal de GitHub Actions (`.github/workflows/citypulse-osm.yml`, lunes 02:37 UTC, también manual) ejecuta `scripts/osm-weekly.sh`:

1. Descarga `andalucia-latest.osm.pbf` de Geofabrik (comprueba el MD5; si Geofabrik falla, usa la réplica de openstreetmap.fr) y verifica el fichero con `osmium fileinfo -e`.
2. Por ciudad, `scripts/osm-extract.sh` recorta al **límite municipal real** (relación OSM) con `osmium extract --strategy smart`, se queda con `amenity/shop/tourism/office/healthcare/leisure` y elimina ya en origen los teléfonos, correos, fax, mensajería, redes sociales y `operator`/`owner`.
3. Envía el resultado comprimido a la función `ingest` con la cabecera `x-citypulse-push` (secreto de Vault `citypulse_push_secret`, distinto del de pg_cron).

**En el servidor.** El conector vuelve a validar el envío: formato, que la relación sea la de esa ciudad, tamaño máximo de 25 MB comprimido, 150 MB descomprimido y 50.000 elementos. Clasifica con la misma taxonomía que el resto, vuelve a quitar las etiquetas de contacto y prefiere el área a la línea cuando un edificio llega duplicado. Guarda una instantánea minimizada y reconstruye el límite municipal. **Si el envío llega vacío, no marca nada como desaparecido.** Las fuentes de envío no se pueden lanzar desde la app ni desde pg_cron, y el secreto de envío no sirve para ninguna otra fuente. Cada programación tiene ahora un campo `runner` (`pg_cron` | `github_actions`). En el Data Center, en lugar de «Ejecutar ahora», aparece «Se ejecuta desde GitHub Actions», y la programación se puede pausar.

**Comprobado con datos reales.** El extracto se descargó **una sola vez** de la réplica de openstreetmap.fr, porque Geofabrik no es accesible desde el entorno de desarrollo. Son datos OSM a **2026-12-07 02:32 UTC**. Se enviaron a la función desplegada:

| Ciudad | Elementos recortados | Establecimientos | Con nombre | Con horario | Con web | Límite |
|---|---|---|---|---|---|---|
| Nerja | 3.045 | 672 | 591 | 85 | 76 | 85,13 km² |
| Torrox | 2.484 | 414 | 363 | 169 | 91 | 50,49 km² |

- Sectores con más elementos: Nerja, restauración 249, otro comercio 120, alojamiento 95. Torrox, restauración 153, otro comercio 51, alojamiento 42.
- Ningún punto fuera del límite municipal. Ninguna etiqueta de contacto almacenada: sólo quedan referencias a organizaciones (`operator:wikidata`, `atm:operator`).
- **Idempotencia:** el segundo envío para Nerja dio 672 recibidos, **0 nuevos, 0 cambiados**, la observación sin cambios y el límite sin cambios.
- **Rechazos comprobados:**
  - secreto incorrecto → 401;
  - secreto de envío con una fuente de descarga → 400;
  - cuerpo que no es gzip → 400;
  - extracto de otra ciudad → ejecución registrada como fallida y nada modificado.
- El secreto temporal usado en la prueba se **sustituyó** por uno generado dentro de la base de datos. Se comprobó que el antiguo devuelve 401.

**Qué significan estas cifras.** Es el contenido de OpenStreetMap, no un censo de negocios. Que falte un negocio en OSM **no prueba que no exista**. Por eso el estado de estos establecimientos es «desconocido» y la cobertura se presenta como completitud de los datos de OSM.

**Para activarlo (administrador):**
1. Copiar el secreto en GitHub → *Settings → Secrets and variables → Actions* como `CITYPULSE_PUSH_SECRET`. El valor se lee en el editor SQL de Supabase con `select decrypted_secret from vault.decrypted_secrets where name = 'citypulse_push_secret';`.
2. GitHub sólo ejecuta los trabajos programados desde la **rama por defecto** (`main`): el flujo funcionará cuando esta rama se fusione. Después se puede lanzar a mano desde *Actions → CityPulse OSM semanal → Run workflow*.

Módulos en `registry.ts`: City Map y Data Center en `in_progress` (no `done`: faltan los conectores IECA/SEPE/SS y la verificación con sesión real).
