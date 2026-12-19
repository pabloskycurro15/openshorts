-- ============================================================================
-- Fase 2 — Instantánea del centro de control.
-- Una única función de lectura (SECURITY INVOKER: respeta RLS) que devuelve
-- todo lo que el dashboard muestra, siempre con procedencia. Si no hay datos,
-- devuelve listas vacías y valores nulos: nunca cifras por defecto.
-- ============================================================================

create or replace function public.dashboard_snapshot(p_series_codes text[] default array[
  'population.total', 'employment.registered_unemployed', 'employment.ss_affiliates'
])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with
latest as (
  -- Última observación vigente por (ciudad, indicador, zona municipal = null)
  select distinct on (l.city_id, l.indicator_code)
         l.*, d.name as indicator_name, d.unit, d.topic, s.name as source_name, s.attribution
  from public.indicator_latest l
  join public.indicator_definitions d on d.code = l.indicator_code
  join public.sources s on s.id = l.source_id
  where l.zone_id is null
  order by l.city_id, l.indicator_code, l.period_end desc, l.retrieved_at desc
),
est as (
  -- Recuento de REGISTROS por fuente y sector (no "negocios": una fuente es una muestra)
  select e.city_id, e.source_id, s.name as source_name, e.sector,
         count(*) filter (where e.missing_since is null and e.status <> 'closed') as n,
         max(e.retrieved_at) as retrieved_at
  from public.establishments e
  join public.sources s on s.id = e.source_id
  group by e.city_id, e.source_id, s.name, e.sector
),
series as (
  select l.city_id, l.indicator_code,
         jsonb_agg(jsonb_build_object(
           'periodEnd', l.period_end, 'value', l.value, 'nature', l.nature, 'sourceId', l.source_id
         ) order by l.period_end) as points
  from public.indicator_latest l
  where l.zone_id is null and l.indicator_code = any (p_series_codes)
  group by l.city_id, l.indicator_code
),
last_runs as (
  select distinct on (r.source_id) r.source_id, r.status, r.started_at, r.finished_at, r.error, r.records_seen
  from public.ingestion_runs r
  order by r.source_id, r.created_at desc
),
activity as (
  select * from (
    select 'ingestion'::text as kind, r.id::text as id, r.created_at as at,
           r.status::text as status, s.name as title, r.error as detail
    from public.ingestion_runs r join public.sources s on s.id = r.source_id
    union all
    select 'notification', n.id::text, n.last_seen_at, n.kind::text, n.title, n.body
    from public.notifications n
    union all
    select 'opportunity', o.id::text, o.created_at, o.category::text, o.name, null
    from public.opportunities o
  ) a
  order by at desc
  limit 12
)
select jsonb_build_object(
  'generatedAt', now(),
  'cities', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'ineCode', c.ine_code,
      'indicators', coalesce((
        select jsonb_agg(jsonb_build_object(
          'code', l.indicator_code, 'name', l.indicator_name, 'unit', l.unit, 'topic', l.topic,
          'value', l.value, 'nature', l.nature, 'method', l.method,
          'periodStart', l.period_start, 'periodEnd', l.period_end,
          'observationId', l.id,
          'provenance', jsonb_build_object(
            'sourceId', l.source_id, 'sourceName', l.source_name, 'attribution', l.attribution,
            'retrievedAt', l.retrieved_at, 'sourceUpdatedAt', l.source_updated_at)
        ) order by l.indicator_code)
        from latest l where l.city_id = c.id), '[]'::jsonb),
      'establishments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'sourceId', x.source_id, 'sourceName', x.source_name, 'total', x.total,
          'retrievedAt', x.retrieved_at, 'bySector', x.by_sector))
        from (
          select e.source_id, e.source_name, sum(e.n)::int as total, max(e.retrieved_at) as retrieved_at,
                 jsonb_agg(jsonb_build_object('sector', e.sector, 'count', e.n) order by e.n desc, e.sector) as by_sector
          from est e where e.city_id = c.id
          group by e.source_id, e.source_name
        ) x), '[]'::jsonb),
      'opportunities', jsonb_build_object(
        'open', (select count(*) from public.opportunities o where o.city_id = c.id and o.status = 'open'),
        'byCategory', coalesce((
          select jsonb_object_agg(k.category, k.n)
          from (select o.category::text as category, count(*) as n
                from public.opportunities o where o.city_id = c.id and o.status = 'open'
                group by o.category) k), '{}'::jsonb))
    ) order by c.name)
    from public.cities c), '[]'::jsonb),
  'series', coalesce((
    select jsonb_agg(jsonb_build_object('cityId', s.city_id, 'indicatorCode', s.indicator_code, 'points', s.points)
                     order by s.indicator_code, s.city_id)
    from series s), '[]'::jsonb),
  'sources', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'updateFrequency', s.update_frequency,
      'enabled', s.enabled, 'termsReviewed', s.terms_reviewed,
      'lastRun', case when r.source_id is null then null else jsonb_build_object(
        'status', r.status, 'startedAt', r.started_at, 'finishedAt', r.finished_at,
        'error', r.error, 'recordsSeen', r.records_seen) end
    ) order by s.name)
    from public.sources s left join last_runs r on r.source_id = s.id), '[]'::jsonb),
  'activity', coalesce((
    select jsonb_agg(jsonb_build_object('kind', a.kind, 'id', a.id, 'at', a.at, 'status', a.status,
                                        'title', a.title, 'detail', a.detail) order by a.at desc)
    from activity a), '[]'::jsonb),
  'unreadNotifications', (select count(*) from public.notifications n where n.read_at is null)
);
$$;

revoke all on function public.dashboard_snapshot(text[]) from public, anon;
grant execute on function public.dashboard_snapshot(text[]) to authenticated;
