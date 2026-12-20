-- Fase 6 — City Comparator.
-- 1. Procedencia del límite municipal: la ejecución que lo cargó o confirmó por última vez
--    (la superficie se calcula sobre ese polígono y debe poder citarse).
-- 2. `city_comparison()`: valores de entrada del comparador con sus identificadores de
--    observación / ejecución, las fuentes y los límites simplificados. Los derivados
--    (tasas, densidades, variaciones) los calcula el dominio (`packages/domain/src/comparator.ts`).

-- 1. Procedencia del límite --------------------------------------------------------------
alter table public.cities add column if not exists boundary_run_id uuid references public.ingestion_runs(id);
create index if not exists cities_boundary_run_idx on public.cities (boundary_run_id);

create or replace function public.ingest_city_boundary(p_run_id uuid, p_geojson jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_run public.ingestion_runs := citypulse.running_run(p_run_id);
  v_city public.cities; v_geom extensions.geometry; v_changed boolean;
begin
  select * into v_city from public.cities where id = v_run.city_id;
  if not found then raise exception 'La ejecución no tiene ciudad' using errcode = 'P0001'; end if;
  v_geom := extensions.st_buildarea(extensions.st_unaryunion(extensions.st_setsrid(extensions.st_geomfromgeojson(p_geojson::text), 4326)));
  if v_geom is null or extensions.st_isempty(v_geom) then
    raise exception 'No se pudo reconstruir el polígono del límite municipal' using errcode = '22023';
  end if;
  v_geom := extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(v_geom), 3));
  if not extensions.st_intersects(v_geom, extensions.st_makeenvelope(v_city.bbox[1], v_city.bbox[2], v_city.bbox[3], v_city.bbox[4], 4326)) then
    raise exception 'El límite reconstruido no coincide con el ámbito de la ciudad' using errcode = '22023';
  end if;
  v_changed := v_city.boundary is null or not extensions.st_equals(v_city.boundary, v_geom);
  if v_changed then
    update public.cities set boundary = v_geom, boundary_run_id = p_run_id where id = v_city.id;
    update public.ingestion_runs set records_updated = records_updated + 1 where id = p_run_id;
  else
    -- Sin cambios: la ejecución más reciente confirma el mismo polígono.
    update public.cities set boundary_run_id = p_run_id where id = v_city.id;
  end if;
  return jsonb_build_object('changed', v_changed, 'areaKm2', round((extensions.st_area(v_geom::extensions.geography) / 1e6)::numeric, 2));
end $$;
revoke all on function public.ingest_city_boundary(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_city_boundary(uuid, jsonb) to service_role;

-- Relleno: los límites actuales los cargó el extracto de Geofabrik (Fase 4b) o, antes, Overpass.
update public.cities c set boundary_run_id = r.id
from (
  select distinct on (city_id) city_id, id
  from public.ingestion_runs
  where source_id in ('osm.geofabrik', 'osm.overpass') and status in ('succeeded', 'partial')
  order by city_id, (source_id = 'osm.geofabrik') desc, finished_at desc
) r
where r.city_id = c.id and c.boundary is not null and c.boundary_run_id is null;

-- 2. Datos del comparador -----------------------------------------------------------------
create or replace function public.city_comparison()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with latest as (
    select distinct on (city_id, indicator_code) *
    from public.indicator_latest
    where zone_id is null
    order by city_id, indicator_code, period_start desc, period_end desc
  ),
  est_run as (
    select distinct on (city_id, source_id) city_id, source_id, id
    from public.ingestion_runs
    where status in ('succeeded', 'partial') and city_id is not null
    order by city_id, source_id, finished_at desc
  ),
  est as (
    select e.city_id, e.source_id, jsonb_object_agg(e.sector, e.n order by e.sector) as sectors, sum(e.n)::int as total
    from (select city_id, source_id, sector, count(*)::int as n
          from public.establishments where missing_since is null group by 1, 2, 3) e
    group by 1, 2
  ),
  cov as (
    select r.city_id, count(*)::int as official,
           count(*) filter (where exists (
             select 1 from public.establishments o
             where o.city_id = r.city_id and o.source_id = 'osm.geofabrik' and o.missing_since is null and o.sector = 'accommodation'
               and extensions.st_dwithin(o.location::extensions.geography, r.location::extensions.geography, 60)))::int as matched
    from public.establishments r
    where r.source_id = 'junta.rta' and r.sector = 'accommodation' and r.missing_since is null
    group by r.city_id
  ),
  used_runs as (
    select boundary_run_id as id from public.cities where boundary_run_id is not null
    union select er.id from est_run er join est on est.city_id = er.city_id and est.source_id = er.source_id
  )
  select case when not (select citypulse.is_admin()) then null else jsonb_build_object(
    'generatedAt', now(),
    'definitions', coalesce((
      select jsonb_agg(jsonb_build_object('code', d.code, 'name', d.name, 'unit', d.unit, 'topic', d.topic, 'description', d.description,
               'hasData', exists (select 1 from latest l where l.indicator_code = d.code)) order by d.code)
      from public.indicator_definitions d), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'publisher', s.publisher, 'homepage', s.homepage,
                                          'license', s.license, 'attribution', s.attribution) order by s.id)
      from public.sources s), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object('id', ir.id, 'sourceId', ir.source_id, 'cityId', ir.city_id,
               'startedAt', ir.started_at, 'finishedAt', ir.finished_at,
               'dataAt', coalesce((ir.params -> 'stats' ->> 'osmTimestamp')::timestamptz, ir.finished_at)) order by ir.finished_at)
      from public.ingestion_runs ir where ir.id in (select id from used_runs)), '[]'::jsonb),
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'ineCode', c.ine_code,
        'area', case when c.boundary is not null and c.boundary_run_id is not null then jsonb_build_object(
          'km2', round((extensions.st_area(c.boundary::extensions.geography) / 1e6)::numeric, 2), 'runId', c.boundary_run_id) end,
        'boundary', case when c.boundary is not null
          then extensions.st_asgeojson(extensions.st_simplifypreservetopology(c.boundary, 0.0005), 5)::jsonb end,
        'latest', coalesce((
          select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.indicator_code, 'value', l.value, 'nature', l.nature,
                   'method', l.method, 'periodStart', l.period_start, 'periodEnd', l.period_end, 'sourceId', l.source_id,
                   'retrievedAt', l.retrieved_at) order by l.indicator_code)
          from latest l where l.city_id = c.id), '[]'::jsonb),
        'population', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'periodStart', p.period_start, 'periodEnd', p.period_end,
                   'value', p.value, 'nature', p.nature, 'sourceId', p.source_id) order by p.period_start)
          from public.indicator_latest p
          where p.city_id = c.id and p.zone_id is null and p.indicator_code = 'population.total'), '[]'::jsonb),
        'establishments', coalesce((
          select jsonb_agg(jsonb_build_object('sourceId', e.source_id, 'runId', er.id, 'total', e.total, 'sectors', e.sectors) order by e.source_id)
          from est e join est_run er on er.city_id = e.city_id and er.source_id = e.source_id
          where e.city_id = c.id), '[]'::jsonb),
        'coverage', (
          select jsonb_build_object('official', cv.official, 'matched', cv.matched,
                   'rtaRunId', (select id from est_run where city_id = c.id and source_id = 'junta.rta'),
                   'osmRunId', (select id from est_run where city_id = c.id and source_id = 'osm.geofabrik'))
          from cov cv where cv.city_id = c.id and cv.official > 0
            and exists (select 1 from est_run where city_id = c.id and source_id = 'osm.geofabrik'))
      ) order by c.name)
      from public.cities c), '[]'::jsonb)
  ) end;
$$;
revoke all on function public.city_comparison() from public, anon;
grant execute on function public.city_comparison() to authenticated;

-- 3. Versión de esquema.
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
    'schemaVersion', '20261226000000',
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
