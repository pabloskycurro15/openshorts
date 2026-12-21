\set ON_ERROR_STOP on
-- IA central (Fase 7): herramientas de lectura, resolución de referencias, registro y permisos.
-- Se apoya en los datos que dejan 05 (ingesta) y 06 (radar).

set role service_role;

-- a) Toda referencia que devuelven las herramientas existe (se resuelve) en la BD
do $$
declare refs text[]; resolved jsonb; t jsonb;
begin
  t := jsonb_build_array(
    public.ai_cities(),
    public.ai_latest_indicators('nerja', null),
    public.ai_indicator_series('nerja', 'population.total', 10),
    public.ai_sector_counts('nerja'),
    public.ai_search_establishments('nerja', null, null, 50),
    public.ai_opportunities(null, null),
    public.ai_data_status());
  select array_agg(distinct v #>> '{}') into refs
    from jsonb_path_query(t, 'strict $.**') v
   where jsonb_typeof(v) = 'string'
     and (v #>> '{}') ~ '^((obs|est|opp|run):[0-9a-f-]{36}|src:[a-z0-9_.-]+)$';
  if coalesce(array_length(refs, 1), 0) < 5 then raise exception 'FALLO: las herramientas devuelven pocas referencias: %', refs; end if;
  if not exists (select 1 from unnest(refs) r where r like 'obs:%') then raise exception 'FALLO: sin referencias obs'; end if;
  if not exists (select 1 from unnest(refs) r where r like 'est:%') then raise exception 'FALLO: sin referencias est'; end if;
  if not exists (select 1 from unnest(refs) r where r like 'opp:%') then raise exception 'FALLO: sin referencias opp'; end if;
  resolved := public.ai_resolve_refs(refs);
  if (select count(*) from jsonb_object_keys(resolved)) <> array_length(refs, 1) then
    raise exception 'FALLO: referencias de herramientas no resolubles: %', (select array_agg(r) from unnest(refs) r where not resolved ? r);
  end if;
  raise notice 'OK 14a: % referencias de las herramientas existen en la BD', array_length(refs, 1);
end $$;

-- b) Referencias inexistentes o mal formadas no se resuelven (y no rompen la consulta)
do $$
declare resolved jsonb;
begin
  resolved := public.ai_resolve_refs(array[
    'obs:99999999-9999-4999-8999-999999999999', 'est:00000000-0000-4000-8000-000000000000',
    'src:no.existe', 'obs:123', 'xyz:abc', 'src:ine.padron', '''; drop table x; --']);
  if resolved <> jsonb_build_object('src:ine.padron', resolved->'src:ine.padron') or resolved->'src:ine.padron' is null then
    raise exception 'FALLO: resolución de referencias inexistentes: %', resolved;
  end if;
  raise notice 'OK 14b: referencias inventadas o mal formadas descartadas';
end $$;

-- c) Búsqueda: límites, filtros y escape de comodines
do $$
declare r jsonb;
begin
  r := public.ai_search_establishments('nerja', null, null, 500);
  if jsonb_array_length(r->'items') > 50 then raise exception 'FALLO: no se respeta el límite'; end if;
  r := public.ai_search_establishments('nerja', null, '%', 50);
  if jsonb_array_length(r->'items') <> 0 then raise exception 'FALLO: el comodín %% no se escapa: %', r; end if;
  r := public.ai_search_establishments('ciudad-inexistente', null, null, 10);
  if (r->>'total')::int <> 0 then raise exception 'FALLO: municipio inexistente devuelve datos'; end if;
  raise notice 'OK 14c: búsqueda acotada y sin comodines inyectados';
end $$;

-- d) Registro: conversación, ejecución, resultado de agente, respuesta y uso
create temporary table t_ai (k text primary key, v jsonb);
grant all on t_ai to service_role;
insert into t_ai values ('b', public.ai_begin(null, '¿Cuánta población tiene Nerja?', 'test-model'));
do $$
declare b jsonb := (select v from t_ai where k = 'b'); v_run uuid := (b->>'runId')::uuid; v_conv uuid := (b->>'conversationId')::uuid;
begin
  if jsonb_array_length(b->'history') <> 0 then raise exception 'FALLO: historial de una conversación nueva'; end if;
  perform public.ai_record_result(v_run, '00000000-0000-4000-8000-000000000001', 'business_intelligence',
    '{"question":"x"}', '{"findings":[],"dataGaps":[]}', 'ok', '[{"tool":"ai_cities","argsHash":"abc"}]', null);
  perform public.ai_record_result(v_run, '00000000-0000-4000-8000-000000000001', 'business_intelligence',
    '{"question":"x"}', '{"findings":[],"dataGaps":[]}', 'ok', '[]', null); -- idempotente
  perform public.ai_finish(v_run, 'succeeded', '{"tasks":[]}', '{"model":"test-model","totals":{"inputTokens":10,"outputTokens":5}}', null,
    '{"text":"Respuesta","refs":[]}');
  if (select status from public.agent_runs where id = v_run) <> 'succeeded' or (select usage->'totals'->>'inputTokens' from public.agent_runs where id = v_run) <> '10' then
    raise exception 'FALLO: ejecución o uso no registrados';
  end if;
  if (select count(*) from public.agent_results where run_id = v_run) <> 1 then raise exception 'FALLO: resultados de agente'; end if;
  if (select count(*) from public.assistant_messages where conversation_id = v_conv) <> 2 then raise exception 'FALLO: mensajes de la conversación'; end if;
  begin
    perform public.ai_finish(v_run, 'failed', null, null, 'x', null);
    raise exception 'FALLO: se pudo cerrar dos veces una ejecución';
  exception when sqlstate 'P0002' then null;
  end;
  -- segundo turno: el historial incluye el turno anterior
  b := public.ai_begin(v_conv, 'Y Torrox?', 'test-model');
  if jsonb_array_length(b->'history') <> 2 or b->'history'->1->>'text' <> 'Respuesta' then raise exception 'FALLO: historial %', b; end if;
  perform public.ai_finish((b->>'runId')::uuid, 'failed', null, null, 'Falta ANTHROPIC_API_KEY', null);
  if (select content->>'failed' from public.assistant_messages where agent_run_id = (b->>'runId')::uuid and role = 'assistant') <> 'true' then
    raise exception 'FALLO: el fallo no queda reflejado en la conversación';
  end if;
  begin
    perform public.ai_begin(null, repeat('x', 2001), 'm');
    raise exception 'FALLO: pregunta demasiado larga aceptada';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'OK 14d: ejecución, resultados, uso y conversación registrados';
end $$;
reset role;

-- e) Permisos: el cliente (aunque sea admin) no ejecuta herramientas ni escribe; sí lee el historial
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
begin
  begin
    perform public.ai_latest_indicators('nerja', null);
    raise exception 'FALLO: authenticated ejecuta herramientas de IA';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ai_begin(null, 'x', 'm');
    raise exception 'FALLO: authenticated crea ejecuciones';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.assistant_conversations) < 1 or (select count(*) from public.agent_runs) < 2 then
    raise exception 'FALLO: el admin no ve el historial';
  end if;
  raise notice 'OK 14e: herramientas sólo para service_role; historial legible por el admin';
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$
begin
  if (select count(*) from public.assistant_conversations) <> 0 or (select count(*) from public.agent_runs) <> 0 then
    raise exception 'FALLO: un usuario no admin ve el historial del asistente';
  end if;
  raise notice 'OK 14f: un usuario no admin no ve conversaciones ni ejecuciones';
end $$;
reset role;
