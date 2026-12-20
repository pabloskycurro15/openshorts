-- ============================================================================
-- Fase 3 — Endurecimiento tras el asesor de Supabase.
-- 1. Políticas `for all` divididas por acción: evita dos políticas permisivas
--    para SELECT y, en zonas, impide modificar o borrar zonas oficiales
--    (sólo las `custom` del administrador).
-- 2. Índices en claves foráneas (borrados en cascada y joins del dashboard).
-- ============================================================================

-- 1. Zonas ---------------------------------------------------------------------
drop policy admin_write on public.zones;
create policy admin_insert on public.zones for insert to authenticated
  with check ((select citypulse.is_admin()) and kind = 'custom');
create policy admin_update on public.zones for update to authenticated
  using ((select citypulse.is_admin()) and kind = 'custom')
  with check ((select citypulse.is_admin()) and kind = 'custom');
create policy admin_delete on public.zones for delete to authenticated
  using ((select citypulse.is_admin()) and kind = 'custom');

-- Ajustes (no se conceden DELETE: sólo insert/update)
drop policy admin_write on public.app_settings;
create policy admin_insert on public.app_settings for insert to authenticated
  with check ((select citypulse.is_admin()));
create policy admin_update on public.app_settings for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));

-- 2. Índices de claves foráneas -------------------------------------------------
create index if not exists assistant_messages_conversation_idx on public.assistant_messages (conversation_id);
create index if not exists assistant_messages_agent_run_idx on public.assistant_messages (agent_run_id);
create index if not exists establishment_links_b_idx on public.establishment_links (b_id);
create index if not exists establishments_ingestion_run_idx on public.establishments (ingestion_run_id);
create index if not exists indicator_obs_city_idx on public.indicator_observations (city_id);
create index if not exists indicator_obs_ingestion_run_idx on public.indicator_observations (ingestion_run_id);
create index if not exists indicator_obs_source_idx on public.indicator_observations (source_id);
create index if not exists indicator_obs_supersedes_idx on public.indicator_observations (supersedes_id);
create index if not exists indicator_obs_zone_idx on public.indicator_observations (zone_id);
create index if not exists ingestion_runs_city_idx on public.ingestion_runs (city_id);
create index if not exists integration_audit_log_client_idx on public.integration_audit_log (client_id);
create index if not exists opportunities_agent_run_idx on public.opportunities (agent_run_id);
create index if not exists opportunities_zone_idx on public.opportunities (zone_id);
create index if not exists opportunity_versions_opportunity_idx on public.opportunity_versions (opportunity_id);
create index if not exists raw_snapshots_ingestion_run_idx on public.raw_snapshots (ingestion_run_id);

-- 3. Versión de esquema que informa system_status() ----------------------------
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
    'schemaVersion', '20261222000000',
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
revoke all on function public.system_status() from public, anon;
grant execute on function public.system_status() to authenticated;
