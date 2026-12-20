-- ============================================================================
-- Fase 5 — Opportunity Radar
-- Candidatos generados por reglas deterministas (packages/domain/src/radar.ts) en la
-- Edge Function `scoring`. Aquí: contexto de entrada, aplicación idempotente con
-- histórico, ejecuciones y lecturas para el administrador.
-- ============================================================================

-- 1. Oportunidades generadas por regla: clave natural y vigencia.
alter table public.opportunities
  add column rule_key          text unique,
  add column last_detected_at  timestamptz,
  add column stale_since       timestamptz,
  add column scoring_run_id    uuid;
comment on column public.opportunities.rule_key is 'Regla y ámbito que la generan (p. ej. R1:nerja:health). Nulo si no procede de una regla.';
comment on column public.opportunities.stale_since is 'La regla se evaluó y dejó de detectarla. NO significa que la oportunidad sea falsa; el estado del administrador no se toca.';

-- Versionado sólo ante cambios de contenido: «detectada de nuevo» no crea versión.
create or replace function citypulse.version_opportunity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare bookkeeping text[] := array['updated_at', 'analyzed_at', 'last_detected_at', 'stale_since', 'scoring_run_id'];
begin
  if (to_jsonb(old) - bookkeeping) = (to_jsonb(new) - bookkeeping) then
    return new;
  end if;
  insert into public.opportunity_versions (opportunity_id, snapshot, valid_from)
  values (old.id, to_jsonb(old), old.updated_at);
  new.updated_at := now();
  return new;
end $$;

-- 2. Ejecuciones del cálculo.
create table public.scoring_runs (
  id               uuid primary key default gen_random_uuid(),
  trigger          text not null check (trigger in ('cron', 'manual')),
  status           public.run_status not null default 'running',
  ruleset_version  text,
  stats            jsonb,
  error            text,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz
);
create index scoring_runs_started_idx on public.scoring_runs (started_at desc);
alter table public.opportunities
  add constraint opportunities_scoring_run_fk foreign key (scoring_run_id) references public.scoring_runs(id);
create index opportunities_scoring_run_idx on public.opportunities (scoring_run_id);
alter table public.scoring_runs enable row level security;
alter table public.scoring_runs force row level security;
revoke all on public.scoring_runs from anon, authenticated;
create policy admin_select on public.scoring_runs for select to authenticated using ((select citypulse.is_admin()));
grant select on public.scoring_runs to authenticated;

create or replace function public.radar_begin(p_trigger text, p_ruleset_version text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('scoring'));
  update public.scoring_runs set status = 'failed', finished_at = now(), error = 'Ejecución abandonada: no finalizó en 15 minutos'
   where status in ('queued', 'running') and started_at < now() - interval '15 minutes';
  if exists (select 1 from public.scoring_runs where status in ('queued', 'running')) then
    raise exception 'Ya hay un cálculo del radar en curso' using errcode = '55P03';
  end if;
  insert into public.scoring_runs (trigger, ruleset_version) values (p_trigger, p_ruleset_version) returning id into v_id;
  return v_id;
end $$;

create or replace function public.radar_finish(p_run_id uuid, p_status public.run_status, p_error text, p_stats jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_status not in ('succeeded', 'partial', 'failed') then raise exception 'Estado final no válido: %', p_status; end if;
  update public.scoring_runs set status = p_status, error = p_error, stats = p_stats, finished_at = now()
   where id = p_run_id and status = 'running';
  if not found then raise exception 'La ejecución % no está en curso', p_run_id using errcode = 'P0002'; end if;
  if p_status = 'failed' then
    perform citypulse.notify('update_error', 'Error al calcular el radar de oportunidades', left(p_error, 500), '/radar', 'scoring:error');
  end if;
end $$;

-- 3. Contexto de entrada de las reglas (forma RadarContext del dominio).
create or replace function public.radar_context()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with pop as (
    select distinct on (city_id) city_id, id, value, source_id, period_start, period_end
    from public.indicator_latest where indicator_code = 'population.total'
    order by city_id, period_start desc
  ),
  pop_past as (
    select o.city_id, o.id, o.value, o.source_id, o.period_end
    from public.indicator_latest o join pop p on p.city_id = o.city_id
    where o.indicator_code = 'population.total' and o.period_start = (p.period_start - interval '5 years')::date
  ),
  places as (
    select distinct on (city_id) city_id, id, value, source_id, period_end
    from public.indicator_latest where indicator_code = 'accommodation.registered_places'
    order by city_id, period_start desc
  ),
  osm_run as (
    select distinct on (city_id) city_id, id, coalesce((params -> 'stats' ->> 'osmTimestamp')::timestamptz, finished_at) as data_at
    from public.ingestion_runs where source_id = 'osm.geofabrik' and status in ('succeeded', 'partial')
    order by city_id, finished_at desc
  ),
  osm_sectors as (
    select city_id, jsonb_object_agg(sector, jsonb_build_object('count', n, 'ids', ids)) as sectors
    from (select city_id, sector, count(*) as n, jsonb_agg(id order by id) as ids
          from public.establishments where source_id = 'osm.geofabrik' and missing_since is null
          group by city_id, sector) s
    group by city_id
  ),
  rta_run as (
    select distinct on (city_id) city_id, id, finished_at
    from public.ingestion_runs where source_id = 'junta.rta' and status in ('succeeded', 'partial')
    order by city_id, finished_at desc
  ),
  cov as (
    select r.city_id, count(*) as official,
           count(*) filter (where exists (
             select 1 from public.establishments o
             where o.city_id = r.city_id and o.source_id = 'osm.geofabrik' and o.missing_since is null and o.sector = 'accommodation'
               and extensions.st_dwithin(o.location::extensions.geography, r.location::extensions.geography, 60))) as matched
    from public.establishments r
    where r.source_id = 'junta.rta' and r.sector = 'accommodation' and r.missing_since is null
    group by r.city_id
  )
  select jsonb_build_object('cities', coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'population', case when p.id is not null then jsonb_build_object('value', p.value, 'ref', 'indicator_observations:' || p.id, 'sourceId', p.source_id, 'date', p.period_end) end,
    'populationPast', case when pp.id is not null then jsonb_build_object('value', pp.value, 'ref', 'indicator_observations:' || pp.id, 'sourceId', pp.source_id, 'date', pp.period_end) end,
    'touristPlaces', case when pl.id is not null then jsonb_build_object('value', pl.value, 'ref', 'indicator_observations:' || pl.id, 'sourceId', pl.source_id, 'date', pl.period_end) end,
    'osm', case when orun.id is not null and os.sectors is not null then jsonb_build_object(
      'ref', 'ingestion_runs:' || orun.id, 'sourceId', 'osm.geofabrik', 'date', to_char(orun.data_at at time zone 'UTC', 'YYYY-MM-DD'), 'sectors', os.sectors) end,
    'coverage', case when rr.id is not null and cv.official > 0 then jsonb_build_object(
      'ratio', round(cv.matched::numeric / cv.official, 4), 'official', cv.official, 'matched', cv.matched,
      'ref', 'ingestion_runs:' || rr.id, 'sourceId', 'junta.rta', 'date', to_char(rr.finished_at at time zone 'UTC', 'YYYY-MM-DD')) end
  ) order by c.id), '[]'::jsonb))
  from public.cities c
  left join pop p on p.city_id = c.id
  left join pop_past pp on pp.city_id = c.id
  left join places pl on pl.city_id = c.id
  left join osm_run orun on orun.city_id = c.id
  left join osm_sectors os on os.city_id = c.id
  left join rta_run rr on rr.city_id = c.id
  left join cov cv on cv.city_id = c.id;
$$;

-- 4. Aplicación idempotente del resultado.
--    · Contenido igual → sólo se actualiza la fecha de detección (sin versión).
--    · Puntuaciones: se inserta una fila sólo si cambia respecto a la última.
--    · «Ya no detectada» sólo para pares (ciudad, sector) EVALUADOS en esta ejecución:
--      si un municipio no se pudo evaluar por falta de datos, sus oportunidades no se tocan.
create or replace function public.radar_apply(p_run_id uuid, p_result jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  c jsonb; v_id uuid; v_old public.opportunities; v_new public.opportunities;
  k text; v_score jsonb; v_kind public.score_kind;
  v_keys text[] := '{}';
  n_ins int := 0; n_upd int := 0; n_same int := 0; n_stale int := 0; n_scores int := 0;
begin
  if not exists (select 1 from public.scoring_runs where id = p_run_id and status = 'running') then
    raise exception 'La ejecución % no está en curso', p_run_id using errcode = 'P0002';
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_result -> 'candidates', '[]'::jsonb)) loop
    v_keys := v_keys || (c ->> 'ruleKey');
    select * into v_old from public.opportunities where rule_key = c ->> 'ruleKey';
    insert into public.opportunities as o (rule_key, city_id, zone_id, sector, type, name, description, detected_need, evidence,
        data_used, competitors, advantages, risks, barriers, recommendations, category, analyzed_at, last_detected_at, stale_since, scoring_run_id)
    values (c ->> 'ruleKey', c ->> 'cityId', (c ->> 'zoneId')::uuid, c ->> 'sector', c ->> 'type', c ->> 'name', c ->> 'description',
        c -> 'detectedNeed', c -> 'evidence', c -> 'dataUsed',
        coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(c -> 'competitors') x), '{}'),
        c -> 'advantages', c -> 'risks', c -> 'barriers', c -> 'recommendations',
        (c ->> 'category')::public.opportunity_category, (c ->> 'analyzedAt')::timestamptz, now(), null, p_run_id)
    on conflict (rule_key) do update set
        city_id = excluded.city_id, sector = excluded.sector, type = excluded.type, name = excluded.name,
        description = excluded.description, detected_need = excluded.detected_need, evidence = excluded.evidence,
        data_used = excluded.data_used, competitors = excluded.competitors, advantages = excluded.advantages,
        risks = excluded.risks, barriers = excluded.barriers, recommendations = excluded.recommendations,
        category = excluded.category, analyzed_at = excluded.analyzed_at, last_detected_at = now(),
        stale_since = null, scoring_run_id = p_run_id
    returning * into v_new;
    v_id := v_new.id;
    if v_old.id is null then
      n_ins := n_ins + 1;
      perform citypulse.notify('new_opportunity', 'Nueva oportunidad detectada: ' || v_new.name,
        'Hipótesis de estudio generada por la regla ' || split_part(v_new.rule_key, ':', 1) || '. Revisa la evidencia y los riesgos antes de sacar conclusiones.',
        '/radar?o=' || v_id, 'opportunity:' || v_new.rule_key);
    elsif v_new.updated_at is distinct from v_old.updated_at then
      n_upd := n_upd + 1;
    else
      n_same := n_same + 1;
    end if;

    foreach k in array array['demand', 'competition', 'potential', 'evidenceQuality'] loop
      v_score := c -> 'scores' -> k;
      v_kind := case k when 'evidenceQuality' then 'evidence_quality' else k end::public.score_kind;
      if not exists (
        select 1 from (select * from public.opportunity_scores s where s.opportunity_id = v_id and s.kind = v_kind
                       order by s.computed_at desc limit 1) l
        where l.status = v_score ->> 'status' and l.value is not distinct from (v_score ->> 'value')::smallint
          and l.method_version = v_score ->> 'methodVersion' and l.inputs = v_score -> 'inputs'
          and l.missing_inputs = coalesce((select array_agg(x) from jsonb_array_elements_text(v_score -> 'missingInputs') x), '{}')
      ) then
        insert into public.opportunity_scores (opportunity_id, kind, value, status, method_version, inputs, missing_inputs)
        values (v_id, v_kind, (v_score ->> 'value')::smallint, v_score ->> 'status', v_score ->> 'methodVersion', v_score -> 'inputs',
                coalesce((select array_agg(x) from jsonb_array_elements_text(v_score -> 'missingInputs') x), '{}'));
        n_scores := n_scores + 1;
      end if;
    end loop;
  end loop;

  with evaluated as (
    select e ->> 'cityId' as city_id, e ->> 'sector' as sector
    from jsonb_array_elements(coalesce(p_result -> 'evaluated', '[]'::jsonb)) e
  ), upd as (
    update public.opportunities o set stale_since = now()
    from evaluated e
    where o.rule_key like 'R1:%' and o.city_id = e.city_id and o.sector = e.sector
      and o.stale_since is null and not (o.rule_key = any (v_keys))
    returning o.id
  ) select count(*) into n_stale from upd;

  return jsonb_build_object('inserted', n_ins, 'updated', n_upd, 'unchanged', n_same, 'stale', n_stale, 'scoresInserted', n_scores);
end $$;

-- 5. Lecturas del administrador (SECURITY INVOKER: RLS decide).
create or replace function citypulse.latest_scores(p_opportunity_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_object_agg(case l.kind when 'evidence_quality' then 'evidenceQuality' else l.kind::text end, jsonb_build_object(
    'status', l.status, 'value', l.value, 'methodVersion', l.method_version, 'inputs', l.inputs,
    'missingInputs', to_jsonb(l.missing_inputs), 'computedAt', l.computed_at)), '{}'::jsonb)
  from (select distinct on (kind) * from public.opportunity_scores where opportunity_id = p_opportunity_id
        order by kind, computed_at desc) l;
$$;
grant execute on function citypulse.latest_scores(uuid) to authenticated;

create or replace function public.radar_overview()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'generatedAt', now(),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.cities), '[]'::jsonb),
    'lastRun', (select jsonb_build_object('id', r.id, 'trigger', r.trigger, 'status', r.status, 'rulesetVersion', r.ruleset_version,
                       'startedAt', r.started_at, 'finishedAt', r.finished_at, 'error', r.error, 'stats', r.stats)
                from public.scoring_runs r order by r.started_at desc limit 1),
    'opportunities', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'ruleKey', o.rule_key, 'cityId', o.city_id, 'sector', o.sector, 'type', o.type, 'name', o.name,
        'category', o.category, 'status', o.status, 'analyzedAt', o.analyzed_at, 'lastDetectedAt', o.last_detected_at,
        'staleSince', o.stale_since, 'scores', citypulse.latest_scores(o.id)
      ) order by o.stale_since nulls first, o.city_id, o.name)
      from public.opportunities o), '[]'::jsonb)
  );
$$;

create or replace function public.opportunity_detail(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'ruleKey', o.rule_key, 'name', o.name, 'description', o.description, 'cityId', o.city_id,
    'cityName', c.name, 'zoneId', o.zone_id, 'sector', o.sector, 'type', o.type,
    'detectedNeed', o.detected_need, 'evidence', o.evidence, 'dataUsed', o.data_used,
    'advantages', o.advantages, 'risks', o.risks, 'barriers', o.barriers, 'recommendations', o.recommendations,
    'analyzedAt', o.analyzed_at, 'lastDetectedAt', o.last_detected_at, 'staleSince', o.stale_since,
    'category', o.category, 'status', o.status, 'scores', citypulse.latest_scores(o.id),
    'versions', (select count(*) from public.opportunity_versions v where v.opportunity_id = o.id),
    'competitorCount', cardinality(o.competitors),
    'competitors', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'sector', e.sector, 'sourceId', e.source_id,
             'missing', e.missing_since is not null,
             'lon', extensions.st_x(e.location::extensions.geometry), 'lat', extensions.st_y(e.location::extensions.geometry))
             order by e.name nulls last)
      from public.establishments e where e.id = any (o.competitors)), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(x order by x ->> 'ref')
      from (
        select jsonb_build_object('ref', r.ref, 'kind', 'observation', 'indicator', d.name, 'unit', d.unit, 'value', io.value,
               'periodStart', io.period_start, 'periodEnd', io.period_end, 'nature', io.nature,
               'source', s.name, 'attribution', s.attribution, 'license', s.license, 'retrievedAt', io.retrieved_at) as x
        from jsonb_array_elements_text(o.data_used) r(ref)
        join public.indicator_observations io on r.ref = 'indicator_observations:' || io.id
        join public.indicator_definitions d on d.code = io.indicator_code
        join public.sources s on s.id = io.source_id
        union all
        select jsonb_build_object('ref', r.ref, 'kind', 'ingestion', 'source', s.name, 'attribution', s.attribution,
               'license', s.license, 'retrievedAt', ir.finished_at)
        from jsonb_array_elements_text(o.data_used) r(ref)
        join public.ingestion_runs ir on r.ref = 'ingestion_runs:' || ir.id
        join public.sources s on s.id = ir.source_id
      ) q), '[]'::jsonb)
  )
  from public.opportunities o join public.cities c on c.id = o.city_id
  where o.id = p_id;
$$;

-- 6. Permisos: escrituras sólo service_role; lecturas sólo authenticated (RLS → admin).
revoke all on function public.radar_begin(text, text) from public, anon, authenticated;
revoke all on function public.radar_finish(uuid, public.run_status, text, jsonb) from public, anon, authenticated;
revoke all on function public.radar_context() from public, anon, authenticated;
revoke all on function public.radar_apply(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.radar_begin(text, text) to service_role;
grant execute on function public.radar_finish(uuid, public.run_status, text, jsonb) to service_role;
grant execute on function public.radar_context() to service_role;
grant execute on function public.radar_apply(uuid, jsonb) to service_role;
revoke all on function public.radar_overview() from public, anon;
revoke all on function public.opportunity_detail(uuid) from public, anon;
grant execute on function public.radar_overview() to authenticated;
grant execute on function public.opportunity_detail(uuid) to authenticated;

-- 7. Versión de esquema.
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
    'schemaVersion', '20261225000000',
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
