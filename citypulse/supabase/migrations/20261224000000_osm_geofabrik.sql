-- ============================================================================
-- CITYPULSE · Fase 4b: OpenStreetMap desde el extracto de Geofabrik.
--
-- La instancia pública de Overpass no admite uso automatizado. Un trabajo semanal de
-- GitHub Actions descarga el extracto de Andalucía, lo recorta con osmium y ENVÍA el
-- resultado a la Edge Function `ingest` (fuente `osm.geofabrik`), autenticado con un
-- secreto propio guardado en Vault (`citypulse_push_secret`), distinto del de pg_cron.
-- ============================================================================

-- 1. Quién lanza cada programación: pg_cron (la función descarga) o GitHub Actions
--    (la función recibe los datos). El script de pg_cron sólo sincroniza las primeras.
alter table public.ingestion_schedules
  add column runner text not null default 'pg_cron' check (runner in ('pg_cron', 'github_actions'));

-- 2. Secreto de envío (mismas reglas que el de cron; lo genera la BD, nunca el repositorio).
create or replace function public.verify_push_secret(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_secret) >= 32 and exists (
    select 1 from vault.decrypted_secrets where name = 'citypulse_push_secret' and decrypted_secret = p_secret), false);
$$;
revoke all on function public.verify_push_secret(text) from public, anon, authenticated;
grant execute on function public.verify_push_secret(text) to service_role;

-- 3. La cobertura OSM se calcula con la nueva fuente.
create or replace function public.osm_coverage(p_city_id text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with osm as (
    select * from public.establishments
    where city_id = p_city_id and source_id = 'osm.geofabrik' and missing_since is null
  ),
  ref as (
    select r.id, r.location,
           exists (select 1 from osm o where o.sector = 'accommodation'
                   and extensions.st_dwithin(o.location::extensions.geography, r.location::extensions.geography, 60)) as matched
    from public.establishments r
    where r.city_id = p_city_id and r.source_id = 'junta.rta' and r.sector = 'accommodation' and r.missing_since is null
  )
  select jsonb_build_object(
    'cityId', p_city_id,
    'osmRetrievedAt', (select max(retrieved_at) from osm),
    'sectors', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.osm desc, g.sector)
      from (select o.sector, count(*) as osm,
                   count(*) filter (where o.name is not null) as "withName",
                   count(*) filter (where o.raw_attributes ? 'opening_hours') as "withOpeningHours",
                   count(*) filter (where o.raw_attributes ?| array['website', 'contact:website']) as "withWebsite"
            from osm o group by o.sector) g), '[]'::jsonb),
    'reference', case when exists (select 1 from ref) then jsonb_build_object(
      'sector', 'accommodation', 'sourceId', 'junta.rta',
      'official', (select count(*) from ref), 'matched', (select count(*) from ref where matched),
      'method', 'Establecimientos de alojamiento del Registro de Turismo (hoteles, apartamentos, campings, complejos rurales) con un elemento OSM de alojamiento a ≤ 60 m. Estimación: no compara nombres; excluye viviendas turísticas.'
    ) end
  );
$$;

-- 4. El Data Center muestra quién lanza cada programación.
create or replace function public.data_center()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'generatedAt', now(),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'hasBoundary', c.boundary is not null) order by c.name)
                        from public.cities c), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'publisher', s.publisher, 'kind', s.kind, 'homepage', s.homepage,
        'license', s.license, 'attribution', s.attribution, 'updateFrequency', s.update_frequency,
        'termsReviewed', s.terms_reviewed, 'termsNotes', s.terms_notes, 'enabled', s.enabled,
        'schedules', coalesce((select jsonb_agg(jsonb_build_object('cityId', x.city_id, 'cron', x.cron, 'description', x.description, 'enabled', x.enabled, 'runner', x.runner) order by x.city_id)
                               from public.ingestion_schedules x where x.source_id = s.id), '[]'::jsonb),
        'establishments', (select count(*) from public.establishments e where e.source_id = s.id and e.missing_since is null),
        'missing', (select count(*) from public.establishments e where e.source_id = s.id and e.missing_since is not null),
        'observations', (select count(*) from public.indicator_observations o where o.source_id = s.id),
        'runs', coalesce((
          select jsonb_agg(to_jsonb(r) order by r."createdAt" desc)
          from (select ir.id, ir.city_id as "cityId", ir.status, ir.started_at as "startedAt", ir.finished_at as "finishedAt",
                       ir.records_seen as "recordsSeen", ir.records_inserted as "recordsInserted", ir.records_updated as "recordsUpdated",
                       ir.error, ir.params -> 'stats' as stats, ir.created_at as "createdAt"
                from public.ingestion_runs ir where ir.source_id = s.id order by ir.created_at desc limit 10) r), '[]'::jsonb)
      ) order by s.name)
      from public.sources s), '[]'::jsonb)
  );
$$;

-- 5. Versión de esquema.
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
    'schemaVersion', '20261224000000',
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
