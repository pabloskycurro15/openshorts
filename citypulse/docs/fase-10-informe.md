# Fase 10 — Pruebas, copias de seguridad y API para JARVIS: informe

Fecha: 2026-12-21. Estado: **completada en lo técnico**. La integración concreta con JARVIS sigue pendiente a propósito, porque su arquitectura todavía no se conoce.

## 1. Hecho

| Pieza | Detalle |
|---|---|
| E2E Playwright (`web/e2e`, `npm run e2e`) | Se ejecutan sobre el *build* de producción con un **Supabase falso interceptado en la red**: se ejercita el cliente real `supabase-js` sin tocar datos reales. Hay dos proyectos: escritorio y móvil (Pixel 7). Cubren acceso (sin sesión, credenciales malas, no administrador, administrador y salida), todas las rutas sin errores de JavaScript ni desbordamiento, avisos, barra móvil, instalabilidad PWA y modo sin conexión. |
| API v1 (`supabase/functions/api-v1`) | Sólo lectura: `cities`, `stats`, `opportunities`, `opportunities/{id}`, `compare`, `data-status` y `reports/{id}` (URL firmada). Clave `cp_<prefijo>_<secreto>`, de la que se guarda sólo el SHA-256 en la BD; búsqueda por prefijo y comparación en tiempo constante, calculando el *hash* también cuando el prefijo no existe. *Scopes* mínimos, límite de 60 llamadas por minuto, auditoría inmutable de toda llamada autenticada, errores sin detalles internos y validación de parámetros. OpenAPI 3.1 en `GET /v1/openapi.json`. **`POST /v1/analysis` responde 501 a propósito** (ver el apartado 3). |
| Gestión de claves (Ajustes → Integraciones) | El administrador crea una clave (se muestra **una sola vez**), elige los permisos, ve las llamadas de las últimas 24 h y la revoca. Las funciones son `SECURITY INVOKER` y la autorización la impone RLS. El cliente web nunca puede leer el *hash*. |
| Estado de la IA en Ajustes | Ahora es real: consulta la función `assistant` y dice si falta `ANTHROPIC_API_KEY`. Antes decía «Comprobación en la Fase 7». |
| Copias de seguridad | `scripts/backup.sh` (datos de `public` y `citypulse`, formato *custom*, permisos 600, cifrado opcional con `age` y suma SHA-256) y `scripts/restore.sh` (con `session_replication_role=replica`, **sin superusuario**, que es lo que permite Supabase). El esquema se reconstruye con las migraciones. |
| Prueba de restauración (`npm run db:restore-test`) | Crea una BD con todos los datos de prueba, saca una copia con el mismo formato y la restaura **con `scripts/restore.sh`** en una BD nueva que sólo tiene las migraciones. Compara cada tabla por número de filas y **huella MD5 del contenido** y comprueba que la RLS y la inmutabilidad siguen activas. |
| CI (`.github/workflows/citypulse-ci.yml`) | `check`, BD (PostgreSQL 16 + PostGIS), prueba de restauración y E2E en cada *push* que toque `citypulse/`. No usa secretos. |
| Asesores | Seguridad: **0 avisos** (desaparecen también los 2 informativos que arrastraba el proyecto). Rendimiento: eliminados 3 índices redundantes. Quedan avisos de «índice sin usar», normales con el poco tráfico actual. |

## 2. Comprobado

| Prueba | Resultado |
|---|---|
| E2E | **15 superadas** (3 omitidas por diseño: sólo móvil o sólo escritorio). Encontraron 2 errores reales, corregidos en la Fase 9. |
| API, unitarias (12) | 401 sin clave, con formato erróneo, con prefijo desconocido, con secreto incorrecto o con clave revocada (sin auditar). 403 sin *scope*. 429 al alcanzar el límite. 405, 404 y 500 sin filtrar SQL. Validación de municipio, sector e id. Filtro por categoría. 501 en el análisis. OpenAPI coherente con las rutas. |
| API, BD (`db:test` 16a–16d) | Formato de clave, sólo *hash*, *scopes* normalizados y validados, un no administrador no crea ni ve claves, revocación efectiva, auditoría visible para el administrador e inmutable. |
| **API real en producción** | Con una clave temporal (generada aquí y **revocada al terminar**): OpenAPI 200; sin clave o con clave falsa 401; `stats` 200 con datos reales y referencias `obs:`; *scope* ausente 403; inyección en `city` 400; ráfaga de 62 llamadas → **59 × 200 y 3 × 429**; clave revocada 401 «revocada». Las 68 llamadas quedaron auditadas. |
| Restauración | **25 tablas y 122 filas idénticas** (recuento y MD5); RLS activa e histórico inmutable después de restaurar. |
| `npm run check` | En verde: dominio 49, conectores 47, funciones 17, web 75. |

## 3. Pendiente y decisiones

1. **`POST /v1/analysis` (análisis bajo demanda) no está implementado y responde 501.** Depende de que el asistente funcione con la clave real de la API de IA (sin probar todavía), de la ejecución asíncrona (límite de tiempo de las Edge Functions) y del protocolo que necesite JARVIS (sondeo, *webhook*, formato). El *prompt* maestro prohíbe una integración ficticia.
2. **Conectar JARVIS:** crear su clave en Ajustes con los permisos mínimos y darle el documento OpenAPI. Nada más se expone.
3. **Copias reales:** el plan gratuito de Supabase no ofrece copias descargables. Hay que ejecutar `scripts/backup.sh` con la cadena de conexión (secreto, fuera del repositorio) de forma periódica y guardar la copia cifrada **fuera de GitHub**. El repositorio es público y los artefactos de CI no son un lugar seguro. Con el plan Pro hay copias diarias o PITR. La restauración sobre un proyecto Supabase real (rol `postgres` no superusuario) sigue el método documentado por Supabase, pero aquí sólo se ha probado en PostgreSQL local.
4. El límite de 60/min es aproximado con llamadas concurrentes (en la ráfaga pasaron 62 en el minuto: se comprueba antes de registrar). Para un único cliente como JARVIS es suficiente; si hiciera falta, un contador atómico.
5. CI confirmado: primera ejecución en GitHub en verde (check 35 s, BD + restauración 31 s, E2E 42 s).
