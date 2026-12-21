-- Seguimiento comercial de prospectos y paginación/filtros (digital-v2).
--
-- 1. Estado por local: contacted | discarded | client | has_website. Sin datos personales:
--    sólo estado, quién lo marcó (la app o una clave de API por su nombre) y fecha.
--    Historial completo e inmutable en prospect_status_events.
-- 2. digital_prospects: paginación estable (offset), filtro por necesidad y sector, y por
--    defecto excluye los locales ya marcados.

create table public.prospect_status (
  establishment_id uuid primary key references public.establishments(id),
  status     text not null check (status in ('contacted', 'discarded', 'client', 'has_website')),
  set_by     text not null check (set_by = 'app' or set_by ~ '^api:.{1,80}$'),
  updated_at timestamptz not null default now()
);

create table public.prospect_status_events (
  id               bigint generated always as identity primary key,
  establishment_id uuid not null references public.establishments(id),
  status           text not null check (status in ('contacted', 'discarded', 'client', 'has_website', 'none')),
  set_by           text not null check (set_by = 'app' or set_by ~ '^api:.{1,80}$'),
  created_at       timestamptz not null default now()
);
create index prospect_status_events_est_idx on public.prospect_status_events (establishment_id, created_at desc);
create index prospect_status_events_by_idx on public.prospect_status_events (set_by, created_at desc);

create or replace function citypulse.prospect_events_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('session_replication_role') = 'replica' then return coalesce(new, old); end if;
  raise exception 'El historial de estados no se modifica ni se borra' using errcode = 'P0001';
end $$;
create trigger prospect_status_events_immutable before update or delete on public.prospect_status_events
  for each row execute function citypulse.prospect_events_immutable();

alter table public.prospect_status enable row level security;
alter table public.prospect_status_events enable row level security;
create policy prospect_status_read on public.prospect_status for select to anon, authenticated using (true);
create policy prospect_status_events_read on public.prospect_status_events for select to anon, authenticated using (true);
grant select on public.prospect_status, public.prospect_status_events to anon, authenticated, service_role;

-- Escritura única: valida, limita el ritmo y deja historial.
create or replace function citypulse.prospect_set(p_establishment uuid, p_status text, p_set_by text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  if p_status is null or p_status not in ('contacted', 'discarded', 'client', 'has_website', 'none') then
    raise exception 'status debe ser contacted, discarded, client, has_website o none' using errcode = '22023';
  end if;
  if not exists (select 1 from public.establishments e where e.id = p_establishment) then
    raise exception 'Local inexistente' using errcode = 'P0002';
  end if;
  -- Límite de abuso (la app es pública): 300 cambios por hora y origen.
  if (select count(*) from public.prospect_status_events
       where set_by = p_set_by and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Demasiados cambios de estado en la última hora' using errcode = '54000';
  end if;
  select status into v_prev from public.prospect_status where establishment_id = p_establishment;
  if p_status = 'none' then
    delete from public.prospect_status where establishment_id = p_establishment;
  else
    insert into public.prospect_status (establishment_id, status, set_by, updated_at)
    values (p_establishment, p_status, p_set_by, now())
    on conflict (establishment_id) do update set status = excluded.status, set_by = excluded.set_by, updated_at = excluded.updated_at;
  end if;
  insert into public.prospect_status_events (establishment_id, status, set_by) values (p_establishment, p_status, p_set_by);
  return jsonb_build_object('ref', 'est:' || p_establishment, 'status', case when p_status = 'none' then null else p_status end,
                            'previous', v_prev, 'setBy', p_set_by, 'at', now());
end $$;

-- Desde la app (visitante): queda registrado como «app». La parte privilegiada vive en el
-- esquema citypulse (no expuesto por la API REST); la función pública es invoker.
create or replace function citypulse.prospect_set_app(p_establishment uuid, p_status text)
returns jsonb language sql security definer set search_path = '' as $$
  select citypulse.prospect_set(p_establishment, p_status, 'app');
$$;
create or replace function public.prospect_set_status(p_establishment uuid, p_status text)
returns jsonb language sql security invoker set search_path = '' as $$
  select citypulse.prospect_set_app(p_establishment, p_status);
$$;
-- Desde la API v1 (service_role): queda registrado con el nombre de la clave, leído de la BD.
create or replace function public.prospect_set_status_api(p_establishment uuid, p_status text, p_client uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.integration_clients where id = p_client and active and revoked_at is null;
  if v_name is null then raise exception 'Cliente de API no válido' using errcode = '42501'; end if;
  return citypulse.prospect_set(p_establishment, p_status, 'api:' || left(v_name, 80));
end $$;

-- Sólo las dos envolturas (definer) llegan a prospect_set: el visitante no puede firmar
-- como una clave de API, y la variante _api sólo la usa la Edge Function (service_role).
revoke all on function citypulse.prospect_set(uuid, text, text) from public, anon, authenticated;
revoke all on function citypulse.prospect_set_app(uuid, text) from public;
grant execute on function citypulse.prospect_set_app(uuid, text) to anon, authenticated, service_role;
revoke all on function public.prospect_set_status(uuid, text) from public;
grant execute on function public.prospect_set_status(uuid, text) to anon, authenticated, service_role;
revoke all on function public.prospect_set_status_api(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prospect_set_status_api(uuid, text, uuid) to service_role;

-- Permiso de API para escribir estados.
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
  check (scopes <@ array['stats:read','opportunities:read','analysis:request','compare:read','data_status:read','reports:read',
                         'places:read','prospects:write']::text[]);

-- Copias de seguridad: incluir el seguimiento.
create or replace function citypulse.backup_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'cities', 'sources', 'indicator_definitions', 'zones', 'ingestion_runs', 'ingestion_schedules', 'raw_snapshots',
    'establishments', 'establishment_versions', 'establishment_links', 'indicator_observations',
    'scoring_runs', 'agent_runs', 'agent_results', 'opportunities', 'opportunity_versions', 'opportunity_scores',
    'reports', 'notifications', 'app_settings', 'prospect_status', 'prospect_status_events'
  ]::text[];
$$;

-- digital-v2: misma puntuación que digital-v1; cambia la selección.
drop function if exists public.digital_prospects(text[], integer, integer);

create or replace function public.digital_prospects(
  p_cities         text[]  default null,  -- null: todos
  p_limit          integer default 20,    -- 1..100
  p_per_need       integer default 3,     -- variedad: bloques de N por necesidad y municipio
  p_offset         integer default 0,     -- paginación estable: 0, 20, 40…
  p_needs          text[]  default null,  -- citas, restauracion, pedidos, alojamiento, socios, servicios, comercio
  p_sector         text    default null,
  p_include_marked boolean default false  -- por defecto excluye contactados/descartados/clientes/con web
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_cities text[];
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_cap    integer := least(greatest(coalesce(p_per_need, 3), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_n      integer;
  v_result jsonb;
begin
  if p_cities is not null and exists (select 1 from unnest(p_cities) c where c !~ '^[a-z0-9-]{1,40}$') then
    raise exception 'municipio no válido' using errcode = '22023';
  end if;
  if p_needs is not null and exists (select 1 from unnest(p_needs) n
                                      where n not in (select distinct r.need_code from public.digital_need_rules() r)) then
    raise exception 'necesidad no válida' using errcode = '22023';
  end if;
  select coalesce(array_agg(c.id order by c.id), '{}') into v_cities
    from public.cities c where p_cities is null or c.id = any (p_cities);
  v_n := cardinality(v_cities);
  if v_n = 0 then
    raise exception 'ningún municipio coincide' using errcode = '22023';
  end if;

  with cand as (
    select e.*, r.need_code, r.need_label, r.tier_points,
           coalesce(e.raw_attributes->>'shop', e.raw_attributes->>'amenity', e.raw_attributes->>'tourism',
                    e.raw_attributes->>'office', e.raw_attributes->>'healthcare', e.raw_attributes->>'craft',
                    e.raw_attributes->>'leisure') as cat,
           (e.raw_attributes ? 'website' or e.raw_attributes ? 'contact:website') as has_web,
           ps.status as mark, ps.set_by as mark_by, ps.updated_at as mark_at
      from public.establishments e
      join public.digital_need_rules() r
        on r.category = coalesce(e.raw_attributes->>'shop', e.raw_attributes->>'amenity', e.raw_attributes->>'tourism',
                                 e.raw_attributes->>'office', e.raw_attributes->>'healthcare', e.raw_attributes->>'craft',
                                 e.raw_attributes->>'leisure')
      left join public.prospect_status ps on ps.establishment_id = e.id
     where e.city_id = any (v_cities)
       and e.missing_since is null
       and e.status <> 'closed'
       and e.source_id like 'osm.%'
       and nullif(btrim(e.name), '') is not null
       and not (e.raw_attributes ? 'brand' or e.raw_attributes ? 'brand:wikidata')
       and (p_needs is null or r.need_code = any (p_needs))
       and (p_sector is null or e.sector = p_sector)
       and (p_include_marked or ps.status is null)
  ),
  scored as (
    select c.*,
           (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array[
             case when not c.has_web then jsonb_build_object('rule', 'sin_web_anotada', 'points', 40, 'nature', 'unknown',
               'evidence', 'OpenStreetMap no tiene anotada una web (sin verificar: puede tenerla)') end,
             jsonb_build_object('rule', 'categoria_' || c.need_code, 'points', c.tier_points, 'nature', 'hypothesis',
               'evidence', 'Categoría «' || c.cat || '»: necesidad digital habitual en su sector'),
             case when c.raw_attributes ? 'opening_hours' then jsonb_build_object('rule', 'horario_publicado', 'points', 10, 'nature', 'fact',
               'evidence', 'Tiene horario publicado en OSM (indicio de actividad)') end,
             case when (c.raw_attributes->>'check_date') >= '2024-01-01' then jsonb_build_object('rule', 'revisado_reciente', 'points', 10, 'nature', 'fact',
               'evidence', 'Revisado en OSM el ' || (c.raw_attributes->>'check_date')) end,
             case when c.raw_attributes ? 'addr:street' then jsonb_build_object('rule', 'direccion', 'points', 5, 'nature', 'fact',
               'evidence', 'Dirección conocida (se puede visitar)') end
           ]) x where x is not null) as breakdown
      from cand c
  ),
  totals as (
    select s.*, (select coalesce(sum((b->>'points')::int), 0) from jsonb_array_elements(s.breakdown) b) as score
      from scored s
  ),
  ranked as (
    select t.*,
           row_number() over (partition by t.city_id, t.need_code
                              order by t.score desc, t.raw_attributes->>'check_date' desc nulls last, t.name, t.id) as rn_need
      from totals t
  ),
  -- Variedad sin descartar a nadie: primero los N mejores de cada necesidad, luego los siguientes N…
  by_city as (
    select r.*,
           row_number() over (partition by r.city_id
                              order by ceil(r.rn_need::numeric / v_cap), r.score desc,
                                       r.raw_attributes->>'check_date' desc nulls last, r.name, r.id) as rn_city
      from ranked r
  ),
  -- Reparto entre municipios: 1.º de cada uno, 2.º de cada uno… (orden global estable)
  ordered as (
    select b.*, row_number() over (order by b.rn_city, b.score desc, b.city_id, b.id) as pos
      from by_city b
  ),
  page as (
    select * from ordered where pos > v_offset and pos <= v_offset + v_limit
  )
  select jsonb_build_object(
    'method', jsonb_build_object(
      'version', 'digital-v2',
      'rules', jsonb_build_array(
        'sin_web_anotada +40 (desconocido: OSM no tiene la web anotada)',
        'categoría con necesidad digital habitual +30 (citas, restauración, pedidos, alojamiento, socios) o +20 (servicios, comercio)',
        'horario publicado +10', 'revisado en OSM desde 2024 +10', 'dirección conocida +5'),
      'selection', format('Orden estable: se alternan municipios y, en cada uno, bloques de %s por tipo de necesidad; dentro de cada bloque, por puntuación.', v_cap),
      'excluded', 'Cadenas y marcas, servicios públicos, registros sin nombre, Registro de Turismo'
                  || case when p_include_marked then '.' else ' y locales ya marcados (contactado, descartado, cliente, ya tiene web).' end),
    'cities', to_jsonb(v_cities),
    'filters', jsonb_strip_nulls(jsonb_build_object('needs', to_jsonb(p_needs), 'sector', p_sector, 'includeMarked', p_include_marked)),
    'candidates', (select count(*) from ordered),
    'marked', (select count(*) from public.prospect_status ps join public.establishments e on e.id = ps.establishment_id
                where e.city_id = any (v_cities)),
    'offset', v_offset,
    'limit', v_limit,
    'nextOffset', case when (select count(*) from ordered) > v_offset + v_limit then v_offset + v_limit end,
    'notes', jsonb_build_array(
      'Las necesidades son HIPÓTESIS por categoría, no necesidades comprobadas del negocio.',
      '«Sin web anotada» no prueba que no tenga web: verifícalo antes de contactar.',
      'La puntuación ordena a quién estudiar primero; no mide el interés real del negocio.',
      'Sin datos de contacto: CITYPULSE no almacena teléfonos ni emails. En España no se pueden enviar emails comerciales sin consentimiento (LSSI).'),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'position', f.pos,
        'ref', 'est:' || f.id,
        'city', f.city_id,
        'name', f.name,
        'sector', f.sector,
        'category', f.cat,
        'address', jsonb_strip_nulls(jsonb_build_object(
                     'street', f.raw_attributes->>'addr:street', 'number', f.raw_attributes->>'addr:housenumber',
                     'postcode', f.raw_attributes->>'addr:postcode')),
        'web', jsonb_strip_nulls(jsonb_build_object(
                 'status', case when f.has_web then 'listed' else 'not_listed' end,
                 'nature', case when f.has_web then 'fact' else 'unknown' end,
                 'url', case when f.has_web and coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') ~* '^https?://'
                             then coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') end)),
        'need', jsonb_build_object('code', f.need_code, 'label',
                  case when f.has_web then f.need_label || ' (ya tiene web anotada: ofrecer la automatización, no una web nueva)'
                       else f.need_label end,
                  'nature', 'hypothesis'),
        'score', f.score,
        'scoreBreakdown', f.breakdown,
        'tracking', case when f.mark is null then null
                         else jsonb_build_object('status', f.mark, 'setBy', f.mark_by, 'at', f.mark_at) end,
        'lon', round(extensions.st_x(f.location)::numeric, 5),
        'lat', round(extensions.st_y(f.location)::numeric, 5),
        'sourceRef', 'src:' || f.source_id,
        'originalId', f.original_id)
      order by f.pos) from page f), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

comment on function public.digital_prospects is
  'Prospectos digitales (digital-v2): paginación estable, filtros por necesidad/sector y exclusión de locales ya marcados.';

revoke all on function public.digital_prospects(text[], integer, integer, integer, text[], text, boolean) from public;
grant execute on function public.digital_prospects(text[], integer, integer, integer, text[], text, boolean) to anon, authenticated, service_role;
