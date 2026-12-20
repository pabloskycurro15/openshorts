# Edge Functions (Deno)

| Función | Fase | Estado | Responsabilidad |
|---|---|---|---|
| `ingest/` | 4 | desplegada | Ejecuta un conector de `@citypulse/connectors` para una fuente y ciudad. |
| `_shared/` | — | — | Utilidades compartidas futuras. |
| `scoring/` | 5 | desplegada | Radar de oportunidades: lee `radar_context()`, aplica los métodos v1 y la regla R1 (`@citypulse/domain`) y escribe con `radar_apply()`. Autorización: secreto de cron o JWT de admin. |
| `ai-orchestrator/` | 7 | pendiente | Orquestador Claude + agentes con herramientas de sólo lectura. |
| `api-v1/` | 10 | pendiente | API interna para JARVIS (clave hasheada + scopes). |

## Cómo se construye

`ingest/main.ts` es el código fuente. `ingest/index.ts` es un **bundle generado**:

```bash
npm run build:functions   # rolldown → supabase/functions/{ingest,scoring}/index.ts (no editar a mano)
```

El bundle incluye los conectores y la taxonomía del dominio, así el despliegue no depende
de imports fuera de `supabase/functions`. Se despliega con `verify_jwt = false`, porque la
función hace su propia autorización:

- **Cron:** cabecera `x-citypulse-cron`, comparada en la BD con el secreto de Vault `citypulse_cron_secret`.
- **Manual:** JWT de un usuario presente en `app_admins`.
- **Envío (push):** cabecera `x-citypulse-push`, comparada con el secreto de Vault `citypulse_push_secret` (`verify_push_secret`). Sólo vale para las fuentes de envío (hoy `osm.geofabrik`). Formato: `POST ?source=…&city=…` con un cuerpo JSON en gzip (máximo 25 MB comprimido y 150 MB descomprimido). Lo usa `scripts/osm-weekly.sh` desde GitHub Actions. Esas fuentes no se pueden lanzar en modo cron ni manual, y las demás no aceptan cuerpo.

## Variables (secretos de la función, nunca `VITE_`)

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`: las inyecta Supabase.
- `CITYPULSE_OSM_CONTACT` (opcional): identificador de cliente en el User-Agent, sólo ASCII y sin datos personales.

## Programación

`supabase/scripts/schedule-ingestion.sql`, sólo para el proyecto remoto: crea `pg_cron` y
`pg_net`, los secretos de Vault y `citypulse.invoke_ingest`, y sincroniza los trabajos con
`public.ingestion_schedules` con `runner = 'pg_cron'`. Las programaciones `github_actions` las lanza el flujo de GitHub, y aquí sólo sirve su `enabled`. La frecuencia de comprobación no es una promesa de frescura.

El mismo script crea `citypulse.invoke_scoring()` y el trabajo `citypulse-radar` (martes 05:37 UTC, tras las ingestas del lunes y del martes). Su nombre lleva guion para que la sincronización de `citypulse:%` no lo borre. Métodos y regla: [docs/07-metodos-puntuacion.md](../../docs/07-metodos-puntuacion.md).
