# Informe — Fase 3: Supabase, autenticación y base de datos

Fecha: 2026-12-20 · Estado: **infraestructura completada; pendiente de 3 pasos manuales del administrador**

## Proyecto Supabase

| Dato | Valor |
|---|---|
| Proyecto | `citypulse` (ref `cbuslbiijaxitcvgevla`) |
| Organización | la tercera organización conectada (plan gratuito, sin otros proyectos) |
| Región | eu-west-3 (París) |
| PostgreSQL / PostGIS | 17 / 3.3.7 |
| URL de la API | `https://cbuslbiijaxitcvgevla.supabase.co` |

El primer intento, en otra organización, fue rechazado por Supabase (límite de 2 proyectos activos
del plan gratuito). No se tocó ningún proyecto existente.

Migraciones aplicadas, en orden: `initial_schema`, `dashboard_snapshot`, `system_status`,
`policies_and_fk_indexes`, más `seed.sql` (2 ciudades, 9 fuentes **todas desactivadas y sin términos
revisados**, 8 definiciones de indicador). **Ninguna cifra estadística cargada**: el dashboard
mostrará estados vacíos honestos hasta la Fase 4.

## Hallazgo importante: privilegios por defecto de Supabase

Supabase concede por defecto `ALL` sobre tablas, secuencias y funciones de `public` a `anon` y
`authenticated`. Con eso, las concesiones por columna (p. ej. el admin sólo puede cambiar
`opportunities.status`, no las evidencias) y la protección de `integration_clients` **no servían**:
RLS filtra filas, no columnas. Se reprodujo el fallo en el entorno local (el stub imita ahora esos
privilegios) y se corrigió:

- la migración inicial revoca los privilegios por defecto y concede sólo lo necesario;
- los disparadores de versionado pasan a `SECURITY DEFINER` (el cliente no escribe en `*_versions`);
- prueba 7c: el admin no puede reescribir evidencias, sí cambiar el estado, y el cambio se versiona.

## Endurecimiento tras los asesores de Supabase (migración `20261222000000`)

- Políticas `for all` divididas por acción. Efecto real: **el administrador ya no puede modificar ni
  borrar zonas oficiales** (sólo las `custom`), y los ajustes no se borran desde el cliente.
- 15 índices en claves foráneas.
- Prueba nueva `04_policies_test.sql` (zonas oficiales protegidas, ajustes sin borrado).

Asesores tras los cambios:
- **Seguridad:** sólo *"RLS enabled, no policy"* en `integration_clients` e
  `integration_audit_log` — **intencionado**: ningún cliente debe leerlas (sólo Edge Functions).
- **Rendimiento:** sólo *"unused index"*, esperable con la base vacía.

## Comprobado contra el proyecto real

| Comprobación | Resultado |
|---|---|
| `anon` sin privilegios en tablas ni funciones (SQL) | ✅ 0 concesiones |
| API REST con la clave publicable: `cities`, `integration_clients` | ✅ `permission denied` |
| RPC `dashboard_snapshot` como anónimo | ✅ `permission denied` |
| RLS forzada en todas las tablas | ✅ |
| `npm run check` (12 + 37 pruebas, lint, build) | ✅ |
| `npm run db:test` (pruebas 1–10) | ✅ |
| Login real del administrador | ⏳ requiere los pasos manuales |

## Pasos manuales pendientes (sólo el administrador puede hacerlos)

1. **Desactivar el registro público:** *Authentication → Sign In / Providers → "Allow new users to
   sign up"* → desactivado. Hoy el registro está activo (comprobado: la API de alta responde). Aunque
   alguien se registrara no vería nada (RLS + `app_admins`), pero no debe poder crear cuentas.
2. **Crear el usuario administrador:** *Authentication → Users → Add user* (email + contraseña
   robusta, "Auto confirm").
3. **Concederle acceso:** en *SQL Editor*, ejecutar `supabase/scripts/grant-admin.sql` sustituyendo
   `TU_EMAIL_AQUI` por ese email.

Después: `npm run dev`, entrar en `/login` y comprobar *Configuración* (debe mostrar base de datos
conectada y esquema `20261222000000`).

## Configuración local

`web/.env.local` (ignorado por git) contiene sólo la URL y la **clave publicable**
(`sb_publishable_…`), que está diseñada para el navegador. Ninguna clave secreta ni `service_role`
está en el repositorio ni en el frontend.

## Hecho en código (sin cambios desde el avance anterior)

- Login email/contraseña con mensaje genérico, sin registro; `AuthProvider` + `RequireAdmin`.
- Configuración con estado real de la BD, latencia, versiones y detección de migraciones pendientes.
- `config.toml` con `enable_signup = false` (para entornos locales con la CLI).
