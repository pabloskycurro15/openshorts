\set ON_ERROR_STOP on
-- Opportunity Radar: contexto, aplicación idempotente con histórico, vigencia, permisos y lectura.
-- Los candidatos son SINTÉTICOS (la generación real se prueba en packages/domain/src/radar.test.ts).

create or replace function pg_temp.cand(p_comp int, p_text text) returns jsonb language sql as $$
  select jsonb_build_object(
    'ruleKey', 'R1:nerja:health', 'cityId', 'nerja', 'zoneId', null, 'sector', 'health', 'type', 'service_gap',
    'name', 'Salud en Nerja: prueba', 'description', 'Descripción de prueba',
    'detectedNeed', jsonb_build_object('text', 'Necesidad de prueba', 'nature', 'hypothesis', 'refs', '[]'::jsonb),
    'evidence', jsonb_build_array(jsonb_build_object('text', p_text, 'nature', 'fact', 'refs',
                  jsonb_build_array('indicator_observations:' || (select id from public.indicator_latest where indicator_code = 'population.total' and city_id = 'nerja' order by period_start desc limit 1)))),
    'dataUsed', jsonb_build_array(
      'indicator_observations:' || (select id from public.indicator_latest where indicator_code = 'population.total' and city_id = 'nerja' order by period_start desc limit 1),
      'ingestion_runs:' || (select id from public.ingestion_runs where source_id = 'osm.geofabrik' and city_id = 'nerja' and status = 'succeeded' order by finished_at desc limit 1),
      'derived:peer_median:health:torrox'),
    'competitors', (select jsonb_agg(id) from public.establishments where original_id = 'node/102'),
    'advantages', '[]'::jsonb, 'risks', '[]'::jsonb,
    'barriers', jsonb_build_array(jsonb_build_object('text', 'Barrera', 'nature', 'hypothesis', 'refs', '[]'::jsonb)),
    'recommendations', '[]'::jsonb,
    'analyzedAt', now(), 'category', 'insufficient_evidence', 'disclaimer', 'hypothesis_for_study',
    'scores', jsonb_build_object(
      'demand', jsonb_build_object('status', 'computed', 'kind', 'demand', 'value', 65, 'methodVersion', 'demand-v1', 'inputs', '[{"name":"population","value":20000,"ref":"x"}]'::jsonb, 'missingInputs', '[]'::jsonb),
      'competition', jsonb_build_object('status', 'computed', 'kind', 'competition', 'value', p_comp, 'methodVersion', 'competition-v1', 'inputs', '[{"name":"osm_count","value":8,"ref":"y"}]'::jsonb, 'missingInputs', '[]'::jsonb),
      'potential', jsonb_build_object('status', 'computed', 'kind', 'potential', 'value', 73, 'methodVersion', 'potential-v1', 'inputs', '[]'::jsonb, 'missingInputs', '[]'::jsonb),
      'evidenceQuality', jsonb_build_object('status', 'insufficient_data', 'kind', 'evidence_quality', 'value', null, 'methodVersion', 'evidence-v1', 'inputs', '[]'::jsonb, 'missingInputs', '["oldest_input_age_days"]'::jsonb)));
$$;
grant execute on function pg_temp.cand(int, text) to service_role;

-- a) Contexto con la forma del dominio; ejecuciones no solapadas
set role service_role;
create temporary table t_srun (k text primary key, id uuid);
grant all on t_srun to service_role;
do $$
declare ctx jsonb; n jsonb;
begin
  ctx := public.radar_context();
  n := (select c from jsonb_array_elements(ctx->'cities') c where c->>'id' = 'nerja');
  if n->'population'->>'ref' <> 'indicator_observations:' || (select id from public.indicator_latest where indicator_code = 'population.total' and city_id = 'nerja' order by period_start desc limit 1)
     or (n->'touristPlaces'->>'value')::numeric <> 26480
     or n->'osm'->>'ref' not like 'ingestion_runs:%' or (n->'osm'->'sectors'->'accommodation'->>'count')::int <> 1
     or (n->'coverage'->>'ratio')::numeric <> 1 or (n->'coverage'->>'official')::int <> 1 then
    raise exception 'FALLO: contexto de Nerja %', n;
  end if;
  if (select c->'osm' from jsonb_array_elements(ctx->'cities') c where c->>'id' = 'torrox') <> 'null'::jsonb then
    raise exception 'FALLO: Torrox no tiene OSM y el contexto dice que sí';
  end if;
  raise notice 'OK 12a: contexto del radar con referencias a observaciones y ejecuciones';
end $$;
insert into t_srun values ('r1', public.radar_begin('manual'));
do $$ begin
  begin perform public.radar_begin('cron'); raise exception 'FALLO: dos cálculos simultáneos';
  exception when sqlstate '55P03' then null; end;
end $$;

-- b) Primera aplicación: inserta, 4 puntuaciones, aviso de nueva oportunidad
do $$
declare r jsonb; v_run uuid := (select id from t_srun where k = 'r1');
begin
  r := public.radar_apply(v_run, jsonb_build_object('candidates', jsonb_build_array(pg_temp.cand(20, 'Hecho A')),
                                                    'evaluated', '[{"cityId":"nerja","sector":"health"}]'::jsonb));
  if (r->>'inserted')::int <> 1 or (r->>'scoresInserted')::int <> 4 then raise exception 'FALLO: primera aplicación %', r; end if;
  perform public.radar_finish(v_run, 'succeeded', null, r);
  raise notice 'OK 12b: primera aplicación con puntuaciones y aviso';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notifications where dedupe_key = 'opportunity:R1:nerja:health' and kind = 'new_opportunity') <> 1 then
    raise exception 'FALLO: aviso de nueva oportunidad';
  end if;
  if (select scoring_run_id from public.opportunities where rule_key = 'R1:nerja:health') is null then raise exception 'FALLO: ejecución enlazada'; end if;
end $$;
-- El administrador la descarta: el radar no debe reabrirla
update public.opportunities set status = 'dismissed' where rule_key = 'R1:nerja:health';

-- c) Misma entrada: sin versiones ni puntuaciones nuevas; d) cambio: versión y sólo la puntuación que cambia
set role service_role;
insert into t_srun values ('r2', public.radar_begin('cron'));
do $$
declare r jsonb; v_run uuid := (select id from t_srun where k = 'r2'); v_versions int; v_detected timestamptz;
begin
  v_versions := (select count(*) from public.opportunity_versions v join public.opportunities o on o.id = v.opportunity_id where o.rule_key = 'R1:nerja:health');
  v_detected := (select last_detected_at from public.opportunities where rule_key = 'R1:nerja:health');
  perform pg_sleep(0.01);
  r := public.radar_apply(v_run, jsonb_build_object('candidates', jsonb_build_array(pg_temp.cand(20, 'Hecho A')),
                                                    'evaluated', '[{"cityId":"nerja","sector":"health"}]'::jsonb));
  if (r->>'unchanged')::int <> 1 or (r->>'scoresInserted')::int <> 0 then raise exception 'FALLO: reaplicación idéntica %', r; end if;
  if (select count(*) from public.opportunity_versions v join public.opportunities o on o.id = v.opportunity_id where o.rule_key = 'R1:nerja:health') <> v_versions then
    raise exception 'FALLO: «detectada de nuevo» creó una versión';
  end if;
  if (select last_detected_at from public.opportunities where rule_key = 'R1:nerja:health') <= v_detected then raise exception 'FALLO: fecha de detección'; end if;

  r := public.radar_apply(v_run, jsonb_build_object('candidates', jsonb_build_array(pg_temp.cand(30, 'Hecho B')),
                                                    'evaluated', '[{"cityId":"nerja","sector":"health"}]'::jsonb));
  if (r->>'updated')::int <> 1 or (r->>'scoresInserted')::int <> 1 then raise exception 'FALLO: cambio de contenido %', r; end if;
  if (select count(*) from public.opportunity_versions v join public.opportunities o on o.id = v.opportunity_id where o.rule_key = 'R1:nerja:health') <> v_versions + 1 then
    raise exception 'FALLO: el cambio de evidencia no versionó';
  end if;
  if (select count(*) from public.opportunity_scores s join public.opportunities o on o.id = s.opportunity_id where o.rule_key = 'R1:nerja:health') <> 5 then
    raise exception 'FALLO: histórico de puntuaciones';
  end if;
  if (select status from public.opportunities where rule_key = 'R1:nerja:health') <> 'dismissed' then raise exception 'FALLO: el radar cambió el estado del administrador'; end if;
  perform public.radar_finish(v_run, 'succeeded', null, r);
  raise notice 'OK 12c: reaplicación idempotente; cambios versionados; el estado del administrador se respeta';
end $$;

-- e) Vigencia: sólo los pares evaluados pueden dejar de detectarse
insert into t_srun values ('r3', public.radar_begin('cron'));
do $$
declare r jsonb; v_run uuid := (select id from t_srun where k = 'r3');
begin
  r := public.radar_apply(v_run, jsonb_build_object('candidates', '[]'::jsonb, 'evaluated', '[{"cityId":"torrox","sector":"health"}]'::jsonb));
  if (r->>'stale')::int <> 0 then raise exception 'FALLO: marcó como no detectada una oportunidad no evaluada %', r; end if;
  r := public.radar_apply(v_run, jsonb_build_object('candidates', '[]'::jsonb, 'evaluated', '[{"cityId":"nerja","sector":"health"}]'::jsonb));
  if (r->>'stale')::int <> 1 then raise exception 'FALLO: vigencia %', r; end if;
  r := public.radar_apply(v_run, jsonb_build_object('candidates', jsonb_build_array(pg_temp.cand(30, 'Hecho B')),
                                                    'evaluated', '[{"cityId":"nerja","sector":"health"}]'::jsonb));
  if (select stale_since from public.opportunities where rule_key = 'R1:nerja:health') is not null then raise exception 'FALLO: reaparición'; end if;
  perform public.radar_finish(v_run, 'failed', 'Error de prueba', null);
  begin perform public.radar_finish(v_run, 'succeeded', null, null); raise exception 'FALLO: se cerró dos veces';
  exception when sqlstate 'P0002' then null; end;
  raise notice 'OK 12d: «ya no detectada» sólo tras evaluar; reaparición; ejecución cerrada una vez';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notifications where dedupe_key = 'scoring:error') <> 1 then raise exception 'FALLO: aviso de error del radar'; end if;
end $$;

-- f) Permisos y lectura
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare o jsonb; d jsonb;
begin
  begin perform public.radar_context(); raise exception 'FALLO: el cliente lee el contexto interno';
  exception when insufficient_privilege then null; end;
  begin perform public.radar_begin('manual'); raise exception 'FALLO: el cliente lanza el radar';
  exception when insufficient_privilege then null; end;
  begin perform public.radar_apply(gen_random_uuid(), '{}'); raise exception 'FALLO: el cliente escribe oportunidades';
  exception when insufficient_privilege then null; end;
  begin insert into public.scoring_runs (trigger) values ('manual'); raise exception 'FALLO: el cliente crea ejecuciones';
  exception when insufficient_privilege then null; end;
  o := public.radar_overview();
  if o->'lastRun'->>'status' <> 'failed'
     or (select x->'scores'->'competition'->>'value' from jsonb_array_elements(o->'opportunities') x where x->>'ruleKey' = 'R1:nerja:health') <> '30'
     or (select x->'scores'->'evidenceQuality'->>'status' from jsonb_array_elements(o->'opportunities') x where x->>'ruleKey' = 'R1:nerja:health') <> 'insufficient_data' then
    raise exception 'FALLO: radar_overview %', o;
  end if;
  d := public.opportunity_detail((select id from public.opportunities where rule_key = 'R1:nerja:health'));
  if d->>'cityName' <> 'Nerja' or (d->>'versions')::int < 1 or (d->>'competitorCount')::int <> 1
     or jsonb_array_length(d->'competitors') <> 1 or d->'competitors'->0->>'lat' is null
     or (select count(*) from jsonb_array_elements(d->'sources') s where s->>'kind' = 'observation' and s->>'source' is not null) <> 1
     or (select count(*) from jsonb_array_elements(d->'sources') s where s->>'kind' = 'ingestion') <> 1
     or d->'scores'->'evidenceQuality'->'missingInputs'->>0 <> 'oldest_input_age_days' then
    raise exception 'FALLO: ficha %', d;
  end if;
  update public.opportunities set status = 'open' where rule_key = 'R1:nerja:health';
  begin update public.opportunities set stale_since = null where rule_key = 'R1:nerja:health'; raise exception 'FALLO: el cliente cambia la vigencia';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 12e: el admin lee radar y ficha con fuentes resueltas; escrituras internas vetadas';
end $$;
reset role;
set role anon;
do $$ begin
  if jsonb_array_length(public.radar_overview()->'opportunities') = 0
     or public.opportunity_detail((select id from public.opportunities limit 1)) is null then
    raise exception 'FALLO: el visitante no ve el radar';
  end if;
  begin update public.opportunities set stale_since = null; raise exception 'FALLO: el visitante cambia la vigencia';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 12f: el visitante ve el radar; escrituras internas vetadas';
end $$;
reset role;
\echo 'OK: pruebas del radar superadas'
