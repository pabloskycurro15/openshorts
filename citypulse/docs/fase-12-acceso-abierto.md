# Cambio de rumbo (2026-12-21): sin inicio de sesión, sin asistente IA y con copia diaria pública

Lo decidió la propietaria. CITYPULSE será un agente más de su agencia y **JARVIS será el cerebro**. Por eso el asistente IA propio sobra, y la aplicación debe funcionar sin iniciar sesión.

## Qué cambia

| Área | Antes | Ahora |
|---|---|---|
| Acceso | Sólo la administradora, con email y contraseña | Cualquiera que abra la web, sin iniciar sesión |
| Asistente IA | Orquestador, 6 agentes y `ANTHROPIC_API_KEY` | **Eliminado**: código, función `assistant`, tablas y conversaciones (no había ninguna) |
| Informe de investigación | Reproducía una respuesta del asistente | Eliminado; quedan 4 tipos de PDF |
| Claves de la API v1 | Se creaban y revocaban en Ajustes | Sólo en el servidor (`supabase/scripts/api-client.sql`); Ajustes las muestra en sólo lectura |
| Copias | `backup.sh` manual, guardada fuera de GitHub | Además, **copia diaria en JSON** en la rama `citypulse-backups` del repositorio |

## Qué sigue protegido

Aunque la web es abierta:
- **Escrituras de datos** (observaciones, establecimientos, oportunidades, puntuaciones): sólo las Edge Functions con `service_role`.
- **Lo que un visitante puede cambiar**, igual que antes podía la administradora: activar o pausar fuentes y programaciones, el estado de una oportunidad, marcar avisos como leídos, sus zonas propias y los ajustes.
- **Claves de la API**: ni su hash ni su gestión llegan al navegador.
- **Acciones costosas, con límites en el servidor:**
  - ingesta manual: una por fuente y municipio cada 10 min (para no martillear las fuentes oficiales);
  - recálculo del radar: uno cada 5 min;
  - informes PDF: 30 cada 24 h.
- **El histórico** sigue siendo inmutable.

**Riesgo aceptado:** cualquiera que tenga el enlace puede ver los datos y hacer esos cambios. La web lleva `noindex`, pero eso no la oculta.

Para volver a exigir sesión, basta una migración que restaure `citypulse.is_admin()` con `app_admins` y quite `anon` de las políticas. La tabla `app_admins` se conserva vacía para eso.

## Copia diaria

- `public.backup_export()` exporta las 20 tablas públicas. Las geometrías van en EWKB hexadecimal y las filas, ordenadas por clave primaria.
- `.github/workflows/citypulse-backup.yml` hace la copia a diario a las 04:23 UTC con la clave **pública** (la misma que la web). No necesita ningún secreto.
- La copia se guarda en `backup/` de la rama `citypulse-backups`. El historial de git conserva todas las versiones y sólo se crea un *commit* si cambian los datos.
- **No incluye:** claves de la API, auditoría, Auth, Vault ni archivos de Storage. Los PDF se pueden regenerar.
- **Restaurar:** `TARGET_DB_URL=… bash scripts/restore-json.sh backup` sobre una base de datos con todas las migraciones aplicadas. `npm run db:restore-test` lo prueba de principio a fin: pasa por el rol `anon` y restaura sobre una base de datos que ya tiene el *seed*.
- Igual que la tarea semanal de OSM, **sólo se ejecuta cuando el flujo está en `main`**.

## Verificación

- `npm run check`: 163 pruebas unitarias (dominio 38, conectores 47, funciones 14 y web 64), tipos, lint y *build* en verde.
- `npm run db:test`: 43 bloques en verde (desaparece el bloque del asistente y se reescriben los de permisos para el visitante).
- `npm run db:restore-test`: la restauración completa (23 tablas) y la de la copia JSON (20 tablas) salen idénticas, contando filas y comparando la huella MD5.
- `npm run e2e`: 11 pruebas en verde y 3 omitidas a propósito. Ninguna ruta pide credenciales ni llama a Auth, y `/login` lleva al inicio.
- **Producción, con la clave pública:**
  - la lectura de ciudades y el estado responden 200;
  - el hash de las claves, `app_admins`, crear claves, escribir observaciones y `backup_import` devuelven 401;
  - la copia real tiene 1.742 filas en 20 tablas y ningún `key_hash`.
- **Funciones desplegadas** (`ingest`, `scoring` y `reports`, fijadas al *commit* `cde643b`), probadas sin sesión en producción:
  - el informe territorial de Nerja se generó con 48 fuentes citadas y se descargó el PDF; queda guardado en Informes;
  - el tipo `research` se rechaza con 400;
  - el recálculo funciona y uno repetido devuelve 429;
  - la ingesta manual de INE padrón en Nerja funciona (30 observaciones sin cambios) y una repetida devuelve 429.
- **Función `assistant`:** no se pudo borrar desde aquí (la API de gestión no aceptó la credencial). Se sustituyó por un *stub* que responde 410 «retirado», sin código de IA ni acceso a datos. Se puede borrar a mano en Supabase → Edge Functions.
- Asesores de seguridad de Supabase: 0 avisos.

## OpenStreetMap semanal sin secretos (OIDC)

Desde aquí no se pueden guardar secretos de GitHub (el proxy de la sesión lo bloquea). En su lugar, el flujo `citypulse-osm.yml` se identifica con el **token OIDC que GitHub firma en cada ejecución** (`id-token: write`, audiencia `citypulse-ingest`).

La función `ingest` comprueba la firma con las claves públicas de GitHub y exige:
- el repositorio por **id**, para que un fork o un repositorio renombrado no cuenten;
- la rama `main`;
- el archivo de flujo exacto;
- un evento `schedule` o `workflow_dispatch`.

El token caduca en minutos y se pide uno nuevo antes de cada envío. Ya **no hace falta** `CITYPULSE_PUSH_SECRET`, que sigue aceptándose como alternativa. Pruebas en `supabase/functions/ingest/oidc.test.ts`: firma falsa, clave desconocida, `alg: none`, caducado, otra rama, otro flujo, fork y *pull request*.
