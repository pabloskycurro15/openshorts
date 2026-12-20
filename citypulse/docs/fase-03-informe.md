# Informe — Fase 3: Supabase, autenticación y base de datos (EN CURSO)

Fecha: 2026-12-21

## Bloqueo

La creación del proyecto Supabase `citypulse` (organización conectada, región eu-west-3) fue
rechazada por Supabase: *"You do not have permission to perform this action"*. La organización está
en el plan gratuito y ya tiene 2 proyectos activos (límite del plan), y/o la conexión no tiene permiso
para crear proyectos. **No se ha modificado nada en Supabase.**

Sin proyecto no se puede cumplir aún el criterio de aceptación de la fase (login real, prueba de RLS
contra Supabase, asesores de seguridad).

## Hecho (verificable sin el proyecto)

- **Esquema adaptado a Supabase:** extensiones (PostGIS, pgcrypto, pg_trgm) en el esquema
  `extensions`, no en `public` (lo que marcan los asesores de seguridad de Supabase).
- **`public.system_status()`** (migración `20261221000000`): estado real para Configuración. Un no
  administrador sólo sabe que no lo es; el administrador ve versión de PostgreSQL/PostGIS, versión
  de esquema, recuentos y última ingesta.
- **`supabase/config.toml`:** registro público desactivado (`enable_signup = false`).
- **`supabase/scripts/grant-admin.sql`:** única vía para conceder acceso (alta manual en `app_admins`).
- **Frontend:**
  - Login con email/contraseña, mensaje genérico ante credenciales incorrectas, sin enlace de registro.
  - `AuthProvider` + `RequireAdmin`: sin sesión → `/login`; con sesión pero sin fila en `app_admins`
    → "Acceso restringido" con cierre de sesión; administrador → aplicación. (La protección real es
    RLS; esto es la experiencia de usuario.)
  - Configuración: comprobación real de la base de datos (latencia, versiones, **detección de
    migraciones pendientes** comparando la versión de esquema), recuentos de datos.
  - Cierre de sesión en la barra lateral.

## Comprobado

| Comprobación | Resultado |
|---|---|
| `npm run check` | ✅ |
| Pruebas web | ✅ 37 (+8): sin configuración no bloquea; sin sesión → login sin registro; login admin; credenciales incorrectas; no admin bloqueado y puede salir; estado de BD, migraciones pendientes y error de conexión |
| `npm run db:test` | ✅ esquema + dashboard + `system_status` (admin ve todo, no admin nada) |
| Revisión visual del login | ✅ |

## Pasos para completar la fase (cuando haya proyecto)

1. Crear el proyecto (o liberar un hueco: pausar un proyecto activo / plan Pro).
2. Aplicar las 3 migraciones y `seed.sql`.
3. Crear el usuario administrador en *Authentication → Users* y ejecutar `grant-admin.sql`.
4. En *Authentication → Providers/Settings*, desactivar el registro público (como en `config.toml`).
5. Configurar `web/.env.local` con la URL y la clave publicable del proyecto.
6. Verificar: login, RLS con un segundo usuario no admin, `get_advisors` (seguridad y rendimiento).
