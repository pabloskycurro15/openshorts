-- ============================================================================
-- Acceso sin inicio de sesión y retirada del asistente IA (decisión de la propietaria,
-- 2026-12-21). El análisis con IA lo hará JARVIS a través de la API v1.
--
--  1. Se eliminan las tablas, columnas y funciones exclusivas del asistente.
--     Se conservan las funciones de lectura `ai_*` porque las usan los informes y la API v1.
--  2. `citypulse.is_admin()` pasa a significar «puede usar la aplicación» y devuelve
--     siempre true. Así se abren de una vez todas las políticas RLS y las RPC que ya lo
--     comprobaban.
--  3. Las políticas y permisos de `authenticated` se extienden a `anon`, que es el rol
--     de un visitante sin sesión. Las escrituras siguen limitadas a las mismas columnas
--     que antes: activar fuentes y programaciones, estado de oportunidades, avisos leídos,
--     zonas propias y ajustes.
--  4. Se mantiene cerrado:
--     - las escrituras de datos (sólo Edge Functions);
--     - el hash de las claves de la API;
--     - la gestión de claves de la API: sólo service_role o el editor SQL,
--       nunca desde el navegador.
--     Las acciones costosas (ingesta manual, recálculo e informes) tienen límites
--     en las Edge Functions.
--
-- Para volver a exigir sesión: nueva migración que restaure is_admin() con app_admins
-- y quite anon de las políticas (app_admins se conserva vacía para eso).
-- ============================================================================

-- 1. Retirada del asistente -----------------------------------------------------
drop function if exists public.ai_begin(uuid, text, text);
drop function if exists public.ai_record_result(uuid, uuid, public.agent_id, jsonb, jsonb, text, jsonb, text);
drop function if exists public.ai_finish(uuid, public.run_status, jsonb, jsonb, text, jsonb);
drop function if exists public.report_research(uuid);
alter table public.agent_runs drop column if exists conversation_id;
drop table if exists public.assistant_messages;
drop table if exists public.assistant_conversations;
-- No hay informes de investigación guardados (comprobado antes de aplicar).
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('opportunity', 'comparison', 'sector', 'territorial'));

-- 2. Acceso sin sesión -----------------------------------------------------------
create or replace function citypulse.is_admin()
returns boolean language sql immutable security invoker set search_path = '' as $$
  select true;
$$;
grant usage on schema citypulse to anon;
grant execute on function citypulse.is_admin() to anon, authenticated, service_role;

-- 3. Gestión de claves de la API: fuera del navegador
drop policy if exists admin_insert on public.integration_clients;
drop policy if exists admin_update on public.integration_clients;
revoke insert, update on public.integration_clients from anon, authenticated;
revoke all on function public.api_client_create(text, text[]) from public, anon, authenticated;
revoke all on function public.api_client_revoke(uuid) from public, anon, authenticated;
grant execute on function public.api_client_create(text, text[]) to service_role;
grant execute on function public.api_client_revoke(uuid) to service_role;
grant insert (name, key_prefix, key_hash, scopes), update (active, revoked_at) on public.integration_clients to service_role;

-- 4. Políticas: authenticated -> anon y authenticated
do $$
declare r record;
begin
  for r in
    select tablename, policyname from pg_policies
     where schemaname = 'public' and roles = '{authenticated}'::name[] and policyname like 'admin\_%'
  loop
    execute format('alter policy %I on public.%I to anon, authenticated', r.policyname, r.tablename);
  end loop;
end $$;

-- 5. Permisos: anon recibe exactamente lo que tenía authenticated (salvo app_admins
--    y las claves de integración, que se tratan aparte).
do $$
declare r record;
begin
  for r in
    select table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and table_name not in ('app_admins', 'integration_clients')
  loop
    execute format('grant %s on public.%I to anon', r.privilege_type, r.table_name);
  end loop;
  for r in
    select table_name, privilege_type, string_agg(format('%I', column_name), ', ') cols
      from information_schema.column_privileges
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type in ('INSERT', 'UPDATE')
       and table_name not in ('app_admins', 'integration_clients')
     group by 1, 2
  loop
    execute format('grant %s (%s) on public.%I to anon', r.privilege_type, r.cols, r.table_name);
  end loop;
  for r in
    select p.oid::regprocedure fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'citypulse') and p.prokind = 'f'
       and has_function_privilege('authenticated', p.oid, 'execute')
       and p.proname not like 'api\_client\_%'
  loop
    execute format('grant execute on function %s to anon', r.fn);
  end loop;
end $$;
grant select (id, name, key_prefix, scopes, active, created_at, revoked_at) on public.integration_clients to anon;

-- 6. Versión de esquema.
create or replace function public.system_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when not (select citypulse.is_admin()) then
    jsonb_build_object('isAdmin', false, 'serverTime', now())
  else jsonb_build_object(
    'isAdmin', true,
    'serverTime', now(),
    'postgres', current_setting('server_version'),
    'postgis', (select extversion from pg_catalog.pg_extension where extname = 'postgis'),
    'schemaVersion', '20261230000000',
    'counts', jsonb_build_object(
      'cities', (select count(*) from public.cities),
      'sources', (select count(*) from public.sources),
      'sourcesEnabled', (select count(*) from public.sources where enabled),
      'establishments', (select count(*) from public.establishments),
      'indicatorObservations', (select count(*) from public.indicator_observations),
      'opportunities', (select count(*) from public.opportunities)
    ),
    'lastIngestionAt', (select max(finished_at) from public.ingestion_runs)
  ) end;
$$;
