# Edge Functions (Deno)

| Función | Fase | Estado | Responsabilidad |
|---|---|---|---|
| `ingest/` | 4 | desplegada | Ejecuta un conector de `@citypulse/connectors` para una fuente y ciudad. |
| `_shared/` | — | — | Utilidades compartidas futuras. |
| `scoring/` | 5 | pendiente | Métodos de puntuación deterministas. |
| `ai-orchestrator/` | 7 | pendiente | Orquestador Claude + agentes con herramientas de sólo lectura. |
| `api-v1/` | 10 | pendiente | API interna para JARVIS (clave hasheada + scopes). |

## Cómo se construye

`ingest/main.ts` es el código fuente. `ingest/index.ts` es un **bundle generado**:

```bash
npm run build:functions   # rolldown → supabase/functions/ingest/index.ts (no editar a mano)
```

El bundle incluye los conectores y la taxonomía del dominio, así el despliegue no depende
de imports fuera de `supabase/functions`. Se despliega con `verify_jwt = false`, porque la
función hace su propia autorización:

- **Cron:** cabecera `x-citypulse-cron`, comparada en la BD con el secreto de Vault `citypulse_cron_secret`.
- **Manual:** JWT de un usuario presente en `app_admins`.

## Variables (secretos de la función, nunca `VITE_`)

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`: las inyecta Supabase.
- `CITYPULSE_OSM_CONTACT` (opcional): identificador de cliente en el User-Agent, sólo ASCII y sin datos personales.

## Programación

`supabase/scripts/schedule-ingestion.sql`, sólo para el proyecto remoto: crea `pg_cron` y
`pg_net`, los secretos de Vault y `citypulse.invoke_ingest`, y sincroniza los trabajos con
`public.ingestion_schedules`. La frecuencia de comprobación no es una promesa de frescura.
