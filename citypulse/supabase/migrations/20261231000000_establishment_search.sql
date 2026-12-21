-- Búsqueda de negocios/locales para JARVIS (API v1) y para la app.
--
-- Caso de uso: «negocios de Nerja que necesiten web». La respuesta distingue
-- tres estados de web, porque la ausencia de dato no es ausencia de web:
--   listed      → la fuente registra una web (hecho: «la fuente dice que tiene web»).
--   not_listed  → la fuente puede registrar webs y este negocio no la tiene anotada.
--                 NO significa que no tenga web: OpenStreetMap es incompleto.
--   not_tracked → la fuente no registra webs (p. ej. Registro de Turismo): no se sabe.
-- Sin datos de contacto (teléfono, email, redes): no se almacenan (minimización).
-- `security invoker`: respeta RLS; las mismas filas que la app ya puede leer.

create or replace function public.establishments_search(
  p_city      text,
  p_sector    text    default null,
  p_web       text    default null,   -- listed | not_listed | not_tracked | null (todos)
  p_query     text    default null,   -- texto en el nombre
  p_street    text    default null,   -- texto en addr:street
  p_postcode  text    default null,   -- addr:postcode exacto
  p_chains    text    default null,   -- exclude | only | null
  p_zone      uuid    default null,   -- zona (barrio/núcleo/sección) cargada en public.zones
  p_lat       double precision default null,
  p_lon       double precision default null,
  p_radius_m  integer default null,   -- 50..5000, con p_lat/p_lon
  p_limit     integer default 50,     -- 1..500
  p_offset    integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limit  integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_like   text;
  v_street text;
  v_result jsonb;
begin
  if p_city is null or p_city !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'city no válido' using errcode = '22023';
  end if;
  if p_web is not null and p_web not in ('listed', 'not_listed', 'not_tracked') then
    raise exception 'web debe ser listed, not_listed o not_tracked' using errcode = '22023';
  end if;
  if p_chains is not null and p_chains not in ('exclude', 'only') then
    raise exception 'chains debe ser exclude u only' using errcode = '22023';
  end if;
  if (p_lat is null) <> (p_lon is null) or (p_radius_m is not null and p_lat is null) then
    raise exception 'lat, lon y radius_m van juntos' using errcode = '22023';
  end if;
  if p_lat is not null and (p_lat not between -90 and 90 or p_lon not between -180 and 180
                            or coalesce(p_radius_m, 500) not between 50 and 5000) then
    raise exception 'coordenadas o radio (50–5000 m) fuera de rango' using errcode = '22023';
  end if;

  -- Escapado de comodines LIKE en la entrada.
  v_like   := case when nullif(btrim(p_query), '') is null then null
                   else '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
  v_street := case when nullif(btrim(p_street), '') is null then null
                   else '%' || replace(replace(replace(btrim(p_street), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;

  with base as (
    select e.*,
           case
             when e.source_id like 'osm.%' then
               case when e.raw_attributes ? 'website' or e.raw_attributes ? 'contact:website' then 'listed' else 'not_listed' end
             else 'not_tracked'
           end as web_status,
           (e.raw_attributes ? 'brand' or e.raw_attributes ? 'brand:wikidata') as is_chain
      from public.establishments e
     where e.city_id = p_city
       and e.missing_since is null
       and e.status <> 'closed'
       and (p_sector is null or e.sector = p_sector)
       and (v_like is null or e.name ilike v_like)
       and (v_street is null or e.raw_attributes->>'addr:street' ilike v_street)
       and (p_postcode is null or e.raw_attributes->>'addr:postcode' = btrim(p_postcode))
       and (p_zone is null or exists (select 1 from public.zones z
                                       where z.id = p_zone and z.city_id = p_city
                                         and extensions.st_intersects(z.geom, e.location)))
       and (p_lat is null or extensions.st_dwithin(
             e.location::extensions.geography,
             extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326)::extensions.geography,
             coalesce(p_radius_m, 500)))
  ),
  filtered as (
    select * from base
     where (p_web is null or web_status = p_web)
       and (p_chains is null or (p_chains = 'only') = is_chain)
  )
  select jsonb_build_object(
    'city', p_city,
    'filters', jsonb_strip_nulls(jsonb_build_object(
      'sector', p_sector, 'web', p_web, 'query', p_query, 'street', p_street, 'postcode', p_postcode,
      'chains', p_chains, 'zone', p_zone, 'lat', p_lat, 'lon', p_lon, 'radiusM', p_radius_m)),
    'total', (select count(*) from filtered),
    'limit', v_limit,
    'offset', v_offset,
    -- Recuento por estado de web sobre los filtros SIN el de web: da el contexto.
    'webCounts', jsonb_build_object(
      'listed',      (select count(*) from base b where b.web_status = 'listed'      and (p_chains is null or (p_chains = 'only') = b.is_chain)),
      'not_listed',  (select count(*) from base b where b.web_status = 'not_listed'  and (p_chains is null or (p_chains = 'only') = b.is_chain)),
      'not_tracked', (select count(*) from base b where b.web_status = 'not_tracked' and (p_chains is null or (p_chains = 'only') = b.is_chain))),
    'notes', jsonb_build_array(
      'Negocios REGISTRADOS en las fuentes cargadas, no el censo real. Ausencia de registros no implica ausencia de negocios.',
      'web=not_listed significa que la fuente no tiene anotada una web, NO que el negocio no la tenga: requiere verificación antes de contactar.',
      'web=not_tracked: la fuente (p. ej. Registro de Turismo de Andalucía) no publica webs; se desconoce.',
      'Sin datos de contacto: CITYPULSE no almacena teléfonos, emails ni redes sociales.'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ref', 'est:' || f.id,
               'name', f.name,
               'sector', f.sector,
               'category', coalesce(f.raw_attributes->>'shop', f.raw_attributes->>'amenity', f.raw_attributes->>'tourism',
                                    f.raw_attributes->>'office', f.raw_attributes->>'healthcare', f.raw_attributes->>'craft',
                                    f.raw_attributes->>'category'),
               'status', f.status,
               'web', jsonb_strip_nulls(jsonb_build_object(
                        'status', f.web_status,
                        'nature', case f.web_status when 'listed' then 'fact' else 'unknown' end,
                        'url', case when f.web_status = 'listed'
                                    and coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') ~* '^https?://'
                                    then coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') end)),
               'isChain', f.is_chain,
               'address', jsonb_strip_nulls(jsonb_build_object(
                            'street', f.raw_attributes->>'addr:street',
                            'number', f.raw_attributes->>'addr:housenumber',
                            'postcode', f.raw_attributes->>'addr:postcode')),
               'hasOpeningHours', f.raw_attributes ? 'opening_hours',
               'checkedInSource', f.raw_attributes->>'check_date',
               'lon', round(extensions.st_x(f.location)::numeric, 5),
               'lat', round(extensions.st_y(f.location)::numeric, 5),
               'sourceRef', 'src:' || f.source_id,
               'originalId', f.original_id,
               'lastSeenAt', f.last_seen_at)
             order by f.name nulls last, f.id)
        from (select * from filtered order by name nulls last, id limit v_limit offset v_offset) f
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end
$$;

comment on function public.establishments_search is
  'Búsqueda de negocios registrados con estado de web (listed/not_listed/not_tracked). Sin datos de contacto.';

-- Zonas disponibles (barrios, núcleos, secciones) para filtrar por zona.
create or replace function public.zones_list(p_city text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'kind', z.kind, 'sourceRef', 'src:' || z.source_id)
                            order by z.kind, z.name), '[]'::jsonb)
    from public.zones z
   where z.city_id = p_city;
$$;

revoke all on function public.establishments_search(text, text, text, text, text, text, text, uuid, double precision, double precision, integer, integer, integer) from public;
grant execute on function public.establishments_search(text, text, text, text, text, text, text, uuid, double precision, double precision, integer, integer, integer) to anon, authenticated, service_role;
revoke all on function public.zones_list(text) from public;
grant execute on function public.zones_list(text) to anon, authenticated, service_role;

-- Nuevo permiso de API: places:read (búsqueda de negocios y zonas).
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.integration_clients'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%stats:read%'
  loop
    execute format('alter table public.integration_clients drop constraint %I', c);
  end loop;
end $$;
alter table public.integration_clients add constraint integration_clients_scopes_check
  check (scopes <@ array['stats:read','opportunities:read','analysis:request','compare:read','data_status:read','reports:read','places:read']::text[]);

-- Versión de esquema.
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
    'schemaVersion', '20261231000000',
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

