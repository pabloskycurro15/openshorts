-- ============================================================================
-- Fase 4 — Ingesta, programación y lectura para mapa y Data Center.
--
-- Escritura: SÓLO funciones `ingest_*`, ejecutables únicamente por service_role
-- (Edge Function `ingest`). Reglas:
--   · idempotentes: reejecutar con los mismos datos no crea filas ni versiones;
--   · una revisión de la fuente crea una observación nueva que REEMPLAZA a la
--     anterior (supersedes_id): el histórico se conserva;
--   · un establecimiento que deja de aparecer se marca `missing_since`, nunca se
--     borra (ausencia en una fuente ≠ cierre del negocio).
-- ============================================================================

-- 0. Privilegios por defecto: que lo que se cree a partir de ahora NO quede
--    expuesto a anon/authenticated por defecto (trampa detectada en la Fase 3).
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant usage on schema citypulse to service_role;
grant execute on function citypulse.notify(public.notification_kind, text, text, text, text) to service_role;

-- 1. Versionado: `source_updated_at` cambia en cada descarga de OSM (marca de tiempo
--    de la base de datos de Overpass) y no es un cambio de contenido.
create or replace function citypulse.version_establishment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (to_jsonb(old) - array['last_seen_at','updated_at','retrieved_at','ingestion_run_id','source_updated_at'])
     is distinct from (to_jsonb(new) - array['last_seen_at','updated_at','retrieved_at','ingestion_run_id','source_updated_at']) then
    insert into public.establishment_versions (establishment_id, snapshot, valid_from)
    values (old.id, to_jsonb(old), old.updated_at);
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 2. Programación declarativa (la fuente de verdad que lee el script de pg_cron)
create table public.ingestion_schedules (
  source_id   text not null references public.sources(id),
  city_id     text not null references public.cities(id),
  cron        text not null check (cron ~ '^[0-9*/,\- ]+$'),
  description text not null,
  enabled     boolean not null default true,
  primary key (source_id, city_id)
);
create index ingestion_schedules_city_idx on public.ingestion_schedules (city_id);
alter table public.ingestion_schedules enable row level security;
alter table public.ingestion_schedules force row level security;
create policy admin_select on public.ingestion_schedules for select to authenticated using ((select citypulse.is_admin()));
create policy admin_update on public.ingestion_schedules for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant select, update (enabled) on public.ingestion_schedules to authenticated;

-- 3. Funciones de ingesta -------------------------------------------------------
create or replace function public.ingest_begin(p_source_id text, p_city_id text, p_params jsonb default '{}'::jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_src public.sources; v_id uuid;
begin
  select * into v_src from public.sources where id = p_source_id;
  if not found then raise exception 'Fuente desconocida: %', p_source_id using errcode = 'P0002'; end if;
  if not (v_src.enabled and v_src.terms_reviewed) then
    raise exception 'La fuente % no está activada (condiciones sin revisar o conector desactivado)', p_source_id using errcode = 'P0001';
  end if;
  if p_city_id is not null and not exists (select 1 from public.cities where id = p_city_id) then
    raise exception 'Ciudad desconocida: %', p_city_id using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingest:' || p_source_id || ':' || coalesce(p_city_id, '*')));
  update public.ingestion_runs set status = 'failed', finished_at = now(), error = 'Ejecución abandonada: no finalizó en 30 minutos'
   where source_id = p_source_id and city_id is not distinct from p_city_id
     and status in ('queued', 'running') and started_at < now() - interval '30 minutes';
  if exists (select 1 from public.ingestion_runs where source_id = p_source_id and city_id is not distinct from p_city_id and status in ('queued', 'running')) then
    raise exception 'Ya hay una ejecución en curso para % / %', p_source_id, coalesce(p_city_id, '*') using errcode = '55P03';
  end if;
  insert into public.ingestion_runs (source_id, city_id, status, started_at, params)
  values (p_source_id, p_city_id, 'running', now(), coalesce(p_params, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

create or replace function citypulse.running_run(p_run_id uuid)
returns public.ingestion_runs language plpgsql stable security invoker set search_path = '' as $$
declare v_run public.ingestion_runs;
begin
  select * into v_run from public.ingestion_runs where id = p_run_id;
  if not found or v_run.status <> 'running' then
    raise exception 'La ejecución % no está en curso', p_run_id using errcode = 'P0001';
  end if;
  return v_run;
end $$;
grant execute on function citypulse.running_run(uuid) to service_role;

create or replace function public.ingest_establishments(p_run_id uuid, p_records jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_run public.ingestion_runs := citypulse.running_run(p_run_id);
  v_city public.cities;
  v_total int; v_ins int; v_seen int; v_changed int; v_out int;
begin
  if v_run.city_id is null then raise exception 'La ejecución no tiene ciudad' using errcode = 'P0001'; end if;
  select * into v_city from public.cities where id = v_run.city_id;
  drop table if exists _rec;
  create temporary table _rec on commit drop as
  select r."originalId" as original_id, nullif(btrim(r.name), '') as name, r.sector, coalesce(r.status, 'unknown') as status,
         coalesce(r.attributes, '{}'::jsonb) as attributes, r."sourceUpdatedAt" as source_updated_at,
         case when r.lon is not null and r.lat is not null
              then extensions.st_setsrid(extensions.st_makepoint(r.lon, r.lat), 4326)
              when r.x is not null and r.y is not null and r.srid is not null
              then extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(r.x, r.y), r.srid), 4326)
         end as geom
  from jsonb_to_recordset(p_records) as r("originalId" text, name text, sector text, status text, lon float8, lat float8,
                                          x float8, y float8, srid int, attributes jsonb, "sourceUpdatedAt" timestamptz);
  get diagnostics v_total = row_count;
  if exists (select 1 from _rec where original_id is null or sector is null) then
    raise exception 'Registro sin originalId o sector' using errcode = '22023';
  end if;
  -- Control de calidad: fuera del rectángulo de la ciudad (margen ~1 km) = coordenada errónea
  delete from _rec where geom is null or not extensions.st_intersects(geom,
    extensions.st_expand(extensions.st_makeenvelope(v_city.bbox[1], v_city.bbox[2], v_city.bbox[3], v_city.bbox[4], 4326), 0.01));
  get diagnostics v_out = row_count;

  select count(*) into v_changed from public.establishment_versions where valid_to = now();
  with up as (
    insert into public.establishments as e (city_id, name, sector, raw_attributes, location, status, source_id, original_id,
                                            retrieved_at, source_updated_at, ingestion_run_id, first_seen_at, last_seen_at, missing_since)
    select v_run.city_id, r.name, r.sector, r.attributes, r.geom, r.status, v_run.source_id, r.original_id,
           now(), r.source_updated_at, p_run_id, now(), now(), null
    from _rec r
    on conflict (source_id, original_id) do update set
      city_id = excluded.city_id, name = excluded.name, sector = excluded.sector, raw_attributes = excluded.raw_attributes,
      location = excluded.location, status = excluded.status, retrieved_at = excluded.retrieved_at,
      source_updated_at = excluded.source_updated_at, ingestion_run_id = excluded.ingestion_run_id,
      last_seen_at = excluded.last_seen_at, missing_since = null
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into v_ins, v_seen from up;
  select count(*) - v_changed into v_changed from public.establishment_versions where valid_to = now();

  update public.ingestion_runs set records_seen = records_seen + v_total, records_inserted = records_inserted + v_ins,
         records_updated = records_updated + v_changed where id = p_run_id;
  return jsonb_build_object('received', v_total, 'inserted', v_ins, 'seenAgain', v_seen, 'changed', v_changed, 'outOfBounds', v_out);
end $$;

-- Sólo tras un listado COMPLETO de la fuente (los conectores fallan si llega truncado).
create or replace function public.ingest_mark_missing(p_run_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_run public.ingestion_runs := citypulse.running_run(p_run_id); v_n int;
begin
  update public.establishments set missing_since = now()
   where source_id = v_run.source_id and city_id = v_run.city_id and missing_since is null and last_seen_at < v_run.started_at;
  get diagnostics v_n = row_count;
  update public.ingestion_runs set records_updated = records_updated + v_n where id = p_run_id;
  return v_n;
end $$;

create or replace function public.ingest_observations(p_run_id uuid, p_records jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_run public.ingestion_runs := citypulse.running_run(p_run_id);
  r record; v_cur_id uuid; v_cur_val float8;
  v_new int := 0; v_rev int := 0; v_same int := 0;
begin
  if v_run.city_id is null then raise exception 'La ejecución no tiene ciudad' using errcode = 'P0001'; end if;
  for r in select * from jsonb_to_recordset(p_records) as x("indicatorCode" text, "periodStart" date, "periodEnd" date,
                                                            value float8, nature text, "originalId" text, "sourceUpdatedAt" timestamptz)
  loop
    if r.nature is distinct from 'fact' then
      raise exception 'Los conectores sólo cargan hechos publicados (nature = fact)' using errcode = '22023';
    end if;
    v_cur_id := null; v_cur_val := null;
    select l.id, l.value into v_cur_id, v_cur_val from public.indicator_latest l
     where l.indicator_code = r."indicatorCode" and l.city_id = v_run.city_id and l.zone_id is null
       and l.period_start = r."periodStart" and l.period_end = r."periodEnd" and l.source_id = v_run.source_id
     order by l.retrieved_at desc limit 1;
    if v_cur_id is not null and v_cur_val = r.value then v_same := v_same + 1; continue; end if;
    insert into public.indicator_observations (indicator_code, city_id, period_start, period_end, value, nature, source_id,
                                               original_id, retrieved_at, source_updated_at, ingestion_run_id, supersedes_id)
    values (r."indicatorCode", v_run.city_id, r."periodStart", r."periodEnd", r.value, 'fact', v_run.source_id,
            r."originalId", now(), r."sourceUpdatedAt", p_run_id, v_cur_id);
    if v_cur_id is null then v_new := v_new + 1; else v_rev := v_rev + 1; end if;
  end loop;
  update public.ingestion_runs set records_seen = records_seen + v_new + v_rev + v_same,
         records_inserted = records_inserted + v_new, records_updated = records_updated + v_rev where id = p_run_id;
  return jsonb_build_object('inserted', v_new, 'revised', v_rev, 'unchanged', v_same);
end $$;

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
    update public.cities set boundary = v_geom where id = v_city.id;
    update public.ingestion_runs set records_updated = records_updated + 1 where id = p_run_id;
  end if;
  return jsonb_build_object('changed', v_changed, 'areaKm2', round((extensions.st_area(v_geom::extensions.geography) / 1e6)::numeric, 2));
end $$;

create or replace function public.ingest_raw_snapshot(p_run_id uuid, p_storage_path text, p_sha256 text, p_bytes bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform citypulse.running_run(p_run_id);
  insert into public.raw_snapshots (ingestion_run_id, storage_path, sha256, bytes, retrieved_at)
  values (p_run_id, p_storage_path, p_sha256, p_bytes, now()) on conflict do nothing;
end $$;

create or replace function public.ingest_finish(p_run_id uuid, p_status public.run_status, p_error text default null, p_stats jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_run public.ingestion_runs; v_src text;
begin
  if p_status not in ('succeeded', 'partial', 'failed') then raise exception 'Estado final no válido: %', p_status using errcode = '22023'; end if;
  update public.ingestion_runs set status = p_status, finished_at = now(), error = left(p_error, 2000),
         params = params || jsonb_build_object('stats', coalesce(p_stats, '{}'::jsonb))
   where id = p_run_id and status = 'running' returning * into v_run;
  if not found then raise exception 'La ejecución % no está en curso', p_run_id using errcode = 'P0001'; end if;
  select name into v_src from public.sources where id = v_run.source_id;
  if p_status = 'failed' then
    perform citypulse.notify('update_error', 'Error al actualizar: ' || v_src, left(p_error, 500), '/datos',
      'run_failed:' || v_run.source_id || ':' || coalesce(v_run.city_id, '*') || ':' || current_date);
  elsif v_run.records_inserted + v_run.records_updated > 0 then
    perform citypulse.notify('data_updated', 'Datos actualizados: ' || v_src,
      format('%s · %s nuevos, %s cambios', coalesce(v_run.city_id, 'todas'), v_run.records_inserted, v_run.records_updated), '/datos',
      'data_updated:' || v_run.source_id || ':' || coalesce(v_run.city_id, '*') || ':' || current_date);
  end if;
end $$;

-- Autenticación de pg_cron → Edge Function: secreto en Vault, comparado en la BD.
create or replace function public.verify_cron_secret(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_secret) >= 32 and exists (
    select 1 from vault.decrypted_secrets where name = 'citypulse_cron_secret' and decrypted_secret = p_secret), false);
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.ingest_begin(text, text, jsonb)', 'public.ingest_establishments(uuid, jsonb)', 'public.ingest_mark_missing(uuid)',
    'public.ingest_observations(uuid, jsonb)', 'public.ingest_city_boundary(uuid, jsonb)',
    'public.ingest_raw_snapshot(uuid, text, text, bigint)', 'public.ingest_finish(uuid, public.run_status, text, jsonb)',
    'public.verify_cron_secret(text)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 4. Lectura (SECURITY INVOKER: respetan RLS; sólo el administrador ve datos) -----
create or replace function public.map_features(p_city_id text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'cityId', c.id,
    'name', c.name,
    'bbox', to_jsonb(c.bbox),
    'boundary', case when c.boundary is null then null
                     else extensions.st_asgeojson(extensions.st_simplifypreservetopology(c.boundary, 0.00005), 6)::jsonb end,
    'establishments', jsonb_build_object('type', 'FeatureCollection', 'features', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', 'Feature',
        'geometry', extensions.st_asgeojson(e.location, 6)::jsonb,
        'properties', jsonb_build_object('id', e.id, 'name', e.name, 'sector', e.sector, 'sourceId', e.source_id,
                                         'status', e.status, 'missing', e.missing_since is not null)) order by e.id)
      from public.establishments e where e.city_id = c.id), '[]'::jsonb)),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'attribution', s.attribution, 'license', s.license,
                                          'retrievedAt', x.retrieved_at, 'count', x.n) order by s.name)
      from (select e.source_id, max(e.retrieved_at) as retrieved_at, count(*) as n
            from public.establishments e where e.city_id = c.id group by e.source_id) x
      join public.sources s on s.id = x.source_id), '[]'::jsonb)
  )
  from public.cities c where c.id = p_city_id;
$$;

create or replace function public.establishment_detail(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'name', e.name, 'sector', e.sector, 'status', e.status, 'cityId', e.city_id,
    'lon', extensions.st_x(e.location), 'lat', extensions.st_y(e.location),
    'attributes', e.raw_attributes, 'originalId', e.original_id,
    'firstSeenAt', e.first_seen_at, 'lastSeenAt', e.last_seen_at, 'missingSince', e.missing_since,
    'versions', (select count(*) from public.establishment_versions v where v.establishment_id = e.id),
    'provenance', jsonb_build_object('sourceId', s.id, 'sourceName', s.name, 'attribution', s.attribution, 'license', s.license,
                                     'homepage', s.homepage, 'retrievedAt', e.retrieved_at, 'sourceUpdatedAt', e.source_updated_at,
                                     'ingestionRunId', e.ingestion_run_id))
  from public.establishments e join public.sources s on s.id = e.source_id
  where e.id = p_id;
$$;

-- Cobertura de OSM: completitud de atributos por sector (medida de CALIDAD, no de
-- cobertura) y, donde existe un registro oficial comparable (alojamiento ↔ Registro
-- de Turismo), cuántos establecimientos oficiales tienen equivalente en OSM a ≤ 60 m.
create or replace function public.osm_coverage(p_city_id text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with osm as (
    select * from public.establishments
    where city_id = p_city_id and source_id = 'osm.overpass' and missing_since is null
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
        'schedules', coalesce((select jsonb_agg(jsonb_build_object('cityId', x.city_id, 'cron', x.cron, 'description', x.description, 'enabled', x.enabled) order by x.city_id)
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

do $$
declare f text;
begin
  foreach f in array array['public.map_features(text)', 'public.establishment_detail(uuid)', 'public.osm_coverage(text)', 'public.data_center()']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- 5. Versión de esquema que informa system_status()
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
    'schemaVersion', '20261223000000',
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
