\set ON_ERROR_STOP on
-- Informes y notificaciones (Fase 8).

-- Datos de prueba: indicador propio con dos periodos (+15 %) y otro con +5 %.
insert into public.indicator_definitions (code, name, topic, unit, description) values
  ('test.metric', 'Métrica de prueba', 'economy', 'u.', 'Sólo para pruebas'),
  ('test.flat', 'Métrica estable', 'economy', 'u.', 'Sólo para pruebas');
insert into public.indicator_observations (indicator_code, city_id, period_start, period_end, value, nature, source_id, retrieved_at, created_at) values
  ('test.metric', 'nerja', '2023-01-01', '2023-12-31', 100, 'fact', 'ine.padron', now() - interval '400 days', now() - interval '400 days'),
  ('test.metric', 'nerja', '2024-01-01', '2024-12-31', 115, 'fact', 'ine.padron', now(), now()),
  ('test.flat',   'nerja', '2023-01-01', '2023-12-31', 100, 'fact', 'ine.padron', now() - interval '400 days', now() - interval '400 days'),
  ('test.flat',   'nerja', '2024-01-01', '2024-12-31', 105, 'fact', 'ine.padron', now(), now()),
  -- carga histórica: ambos periodos llegan a la vez (+50 % y +100 %): no debe avisar
  ('test.flat',   'torrox', '2022-01-01', '2022-12-31', 100, 'fact', 'ine.padron', now(), now()),
  ('test.flat',   'torrox', '2023-01-01', '2023-12-31', 150, 'fact', 'ine.padron', now(), now()),
  ('test.flat',   'torrox', '2024-01-01', '2024-12-31', 300, 'fact', 'ine.padron', now(), now());

-- Fuentes de prueba: una diaria sin éxito reciente y otra irregular.
insert into public.sources (id, name, publisher, kind, homepage, license, attribution, update_frequency, terms_reviewed, enabled) values
  ('test.stale', 'Fuente diaria de prueba', 'Test', 'api', 'https://example.org', 'CC BY 4.0', 'Test', 'daily', true, true),
  ('test.irregular', 'Fuente irregular de prueba', 'Test', 'api', 'https://example.org', 'CC BY 4.0', 'Test', 'irregular', true, true);
insert into public.ingestion_schedules (source_id, city_id, cron, description) values
  ('test.stale', 'nerja', '0 3 * * *', 'prueba'), ('test.irregular', 'nerja', '0 3 * * *', 'prueba');
insert into public.ingestion_runs (source_id, city_id, status, started_at, finished_at, created_at) values
  ('test.stale', 'nerja', 'succeeded', now() - interval '10 days', now() - interval '10 days', now() - interval '10 days'),
  ('test.irregular', 'nerja', 'succeeded', now() - interval '400 days', now() - interval '400 days', now() - interval '400 days');

-- a) Cambios relevantes: sólo ≥10 %, sin duplicados al repetir el escaneo
do $$
declare v_id uuid; n jsonb;
begin
  n := citypulse.scan_notifications();
  perform citypulse.scan_notifications();
  select id into v_id from public.indicator_observations where indicator_code = 'test.metric' and period_start = '2024-01-01';
  if (select count(*) from public.notifications where dedupe_key = 'change:' || v_id) <> 1 then
    raise exception 'FALLO: aviso de cambio relevante ausente o duplicado';
  end if;
  if (select title from public.notifications where dedupe_key = 'change:' || v_id) not like '%sube 15.0%%' then
    raise exception 'FALLO: título del aviso: %', (select title from public.notifications where dedupe_key = 'change:' || v_id);
  end if;
  if exists (select 1 from public.notifications n join public.indicator_observations o on n.dedupe_key = 'change:' || o.id where o.indicator_code = 'test.flat') then
    raise exception 'FALLO: aviso por un cambio inferior al umbral o por una carga histórica';
  end if;
  raise notice 'OK 15a: cambio relevante notificado una sola vez (%)', n;
end $$;

-- b) Fuentes sin actualizar: diaria con 10 días sin éxito sí; irregular no; agrupadas
do $$
begin
  if (select occurrences from public.notifications where dedupe_key = format('stale:test.stale:nerja:%s', to_char(now(), 'IYYY-IW'))) <> 2 then
    raise exception 'FALLO: aviso de fuente sin actualizar ausente o no agrupado';
  end if;
  if exists (select 1 from public.notifications where dedupe_key like 'stale:test.irregular:%') then
    raise exception 'FALLO: aviso para una fuente de frecuencia irregular';
  end if;
  raise notice 'OK 15b: fuentes sin datos recientes notificadas y agrupadas';
end $$;

-- c) Registro de informes e investigación (service_role)
set role service_role;
do $$
declare v_run uuid; r jsonb; b jsonb;
begin
  perform public.report_record('00000000-0000-4000-8000-0000000000aa', 'territorial', 'Informe territorial: Nerja',
    '{"kind":"territorial","city":"nerja"}', '2026/territorial/00000000-0000-4000-8000-0000000000aa.pdf', array['src:ine.padron'], now());
  if (select count(*) from public.reports where id = '00000000-0000-4000-8000-0000000000aa') <> 1 then raise exception 'FALLO: informe no registrado'; end if;
  begin
    perform public.report_record(gen_random_uuid(), 'territorial', 'x', '{}', '../../etc/passwd', '{}', now());
    raise exception 'FALLO: ruta de almacenamiento arbitraria aceptada';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.report_record(gen_random_uuid(), 'inventado', 'x', '{}', '2026/inventado/00000000-0000-4000-8000-0000000000ab.pdf', '{}', now());
    raise exception 'FALLO: tipo de informe desconocido aceptado';
  exception when check_violation then null;
  end;
  b := public.ai_begin(null, '¿Qué falta en Nerja?', 'test-model');
  v_run := (b->>'runId')::uuid;
  perform public.ai_record_result(v_run, '00000000-0000-4000-8000-0000000000b1', 'need_detector', '{"question":"x"}',
    '{"findings":[{"text":"Hecho de prueba","nature":"fact","refs":["src:ine.padron"]}],"dataGaps":["Sin datos de empleo"]}', 'ok', '[]', null);
  perform public.ai_finish(v_run, 'succeeded', '{"tasks":[]}', '{}', null, '{"text":"Respuesta [src:ine.padron]","refs":[{"ref":"src:ine.padron","label":"INE"}]}');
  r := public.report_research(v_run);
  if r->>'question' <> '¿Qué falta en Nerja?' or r->'answer'->>'text' <> 'Respuesta [src:ine.padron]'
     or jsonb_array_length(r->'findings') <> 1 or r->'findings'->0->'dataGaps'->>0 <> 'Sin datos de empleo' then
    raise exception 'FALLO: report_research %', r;
  end if;
  if public.report_research('99999999-9999-4999-8999-999999999999') is not null then raise exception 'FALLO: ejecución inexistente'; end if;
  if public.opportunity_detail((select id from public.opportunities limit 1)) is null then raise exception 'FALLO: opportunity_detail para service_role'; end if;
  raise notice 'OK 15c: informes registrados con ruta validada; investigación reconstruida desde la BD';
end $$;
reset role;

-- d) Permisos: el administrador lee informes y marca avisos; no registra informes ni escanea
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
begin
  if (select count(*) from public.reports) < 1 then raise exception 'FALLO: el admin no ve los informes'; end if;
  update public.notifications set read_at = now() where read_at is null;
  if exists (select 1 from public.notifications where read_at is null) then raise exception 'FALLO: el admin no marca avisos como leídos'; end if;
  begin
    perform public.report_record(gen_random_uuid(), 'territorial', 'x', '{}', '2026/territorial/00000000-0000-4000-8000-0000000000ac.pdf', '{}', now());
    raise exception 'FALLO: authenticated registra informes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform citypulse.scan_notifications();
    raise exception 'FALLO: authenticated lanza el escaneo';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.notifications set title = 'x';
    raise exception 'FALLO: authenticated modifica el título de un aviso';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 15d: lectura y marcado para el admin; escritura sólo en servidor';
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$
begin
  if (select count(*) from public.reports) <> 0 or (select count(*) from public.notifications) <> 0 then
    raise exception 'FALLO: un usuario no admin ve informes o avisos';
  end if;
  raise notice 'OK 15e: un usuario no admin no ve informes ni avisos';
end $$;
reset role;
