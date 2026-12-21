\set ON_ERROR_STOP on
-- Ingesta: activación, idempotencia, revisiones, desaparecidos, límites, avisos y lectura.

-- a) Fuente desactivada → no arranca
set role service_role;
do $$ begin
  begin
    perform public.ingest_begin('osm.geofabrik', 'nerja');
    raise exception 'FALLO: arranca una fuente desactivada';
  exception when sqlstate 'P0001' then null;
  end;
  raise notice 'OK 11a: una fuente sin condiciones revisadas no se ejecuta';
end $$;
reset role;
update public.sources set terms_reviewed = true, enabled = true where id in ('osm.geofabrik', 'junta.rta', 'ine.padron');

-- b) Primera carga: inserta, transforma UTM, descarta fuera de ámbito; ejecuciones no solapadas
set role service_role;
create temporary table t_run (k text primary key, id uuid);
insert into t_run values ('osm1', public.ingest_begin('osm.geofabrik', 'nerja', '{"test":true}'));
do $$
declare r jsonb;
begin
  begin
    perform public.ingest_begin('osm.geofabrik', 'nerja');
    raise exception 'FALLO: dos ejecuciones simultáneas';
  exception when sqlstate '55P03' then null;
  end;
  r := public.ingest_establishments((select id from t_run where k = 'osm1'), '[
    {"originalId":"node/101","name":"Bar Uno","sector":"food_drink","status":"unknown","lon":-3.875,"lat":36.746,"attributes":{"amenity":"bar"}},
    {"originalId":"node/102","name":"Hotel Dos","sector":"accommodation","status":"unknown","lon":-3.8765,"lat":36.7475,"attributes":{"tourism":"hotel","opening_hours":"24/7"}},
    {"originalId":"node/103","name":"Lejos","sector":"retail_other","status":"unknown","lon":-5.0,"lat":40.0,"attributes":{}}
  ]');
  if (r->>'inserted')::int <> 2 or (r->>'outOfBounds')::int <> 1 then raise exception 'FALLO: primera carga %', r; end if;
  perform public.ingest_finish((select id from t_run where k = 'osm1'), 'succeeded', null, '{"elements":3}');
  raise notice 'OK 11b: primera carga, control de ámbito y bloqueo de ejecuciones simultáneas';
end $$;

-- c) Reejecución idéntica: sin cambios ni versiones; luego desaparición y reaparición
insert into t_run values ('osm2', public.ingest_begin('osm.geofabrik', 'nerja'));
do $$
declare r jsonb; v_run uuid := (select id from t_run where k = 'osm2'); n int;
begin
  r := public.ingest_establishments(v_run, '[
    {"originalId":"node/102","name":"Hotel Dos","sector":"accommodation","status":"unknown","lon":-3.8765,"lat":36.7475,"attributes":{"tourism":"hotel","opening_hours":"24/7"},"sourceUpdatedAt":"2026-12-20T10:00:00Z"}
  ]');
  if (r->>'inserted')::int <> 0 or (r->>'changed')::int <> 0 then raise exception 'FALLO: reejecución idéntica crea cambios %', r; end if;
  n := public.ingest_mark_missing(v_run);
  -- El de la prueba 01 es de osm.overpass: otra fuente, no se toca (ámbito por fuente)
  if n <> 1 then raise exception 'FALLO: debía marcar 1 desaparecido (node/101) y marcó %', n; end if;
  perform public.ingest_finish(v_run, 'succeeded');
  raise notice 'OK 11c: reejecución idempotente; lo que deja de aparecer se marca, no se borra';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.establishments where source_id = 'osm.geofabrik') <> 2 then raise exception 'FALLO: se borró un establecimiento'; end if;
  if (select missing_since from public.establishments where original_id = 'node/101') is null then raise exception 'FALLO: missing_since'; end if;
  if (select count(*) from public.establishment_versions v join public.establishments e on e.id = v.establishment_id where e.original_id = 'node/101') <> 1 then
    raise exception 'FALLO: la desaparición debía versionarse una vez';
  end if;
  if (select count(*) from public.establishment_versions v join public.establishments e on e.id = v.establishment_id where e.original_id = 'node/102') <> 0 then
    raise exception 'FALLO: volver a ver un registro idéntico no debe versionar';
  end if;
end $$;
set role service_role;
insert into t_run values ('osm3', public.ingest_begin('osm.geofabrik', 'nerja'));
do $$ declare r jsonb; begin
  r := public.ingest_establishments((select id from t_run where k = 'osm3'), '[{"originalId":"node/101","name":"Bar Uno","sector":"food_drink","lon":-3.875,"lat":36.746,"attributes":{"amenity":"bar"}}]');
  perform public.ingest_finish((select id from t_run where k = 'osm3'), 'succeeded');
end $$;
reset role;
do $$ begin
  if (select missing_since from public.establishments where original_id = 'node/101') is not null then raise exception 'FALLO: reaparición'; end if;
  raise notice 'OK 11d: un registro que reaparece deja de estar marcado como desaparecido';
end $$;

-- e) RTA con coordenadas UTM (EPSG:25830) → WGS84
set role service_role;
insert into t_run values ('rta1', public.ingest_begin('junta.rta', 'nerja'));
do $$ declare r jsonb; begin
  -- Punto UTM a ~20 m del hotel OSM node/102 (calculado con PostGIS para que la prueba sea exacta)
  r := public.ingest_establishments((select id from t_run where k = 'rta1'), (
    select jsonb_build_array(jsonb_build_object('originalId', 'rta/1', 'name', 'HOTEL PRUEBA', 'sector', 'accommodation', 'status', 'active',
             'x', extensions.st_x(g), 'y', extensions.st_y(g), 'srid', 25830, 'attributes', '{"places":40}'::jsonb))
    from (select extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(-3.8763, 36.7475), 4326), 25830) as g) t));
  if (r->>'inserted')::int <> 1 then raise exception 'FALLO: RTA %', r; end if;
  r := public.ingest_observations((select id from t_run where k = 'rta1'), '[
    {"indicatorCode":"accommodation.registered_places","periodStart":"2026-12-20","periodEnd":"2026-12-20","value":26480,"nature":"fact","originalId":"x"}]');
  perform public.ingest_finish((select id from t_run where k = 'rta1'), 'succeeded');
end $$;
reset role;
do $$ declare lon float8; lat float8; begin
  select extensions.st_x(location), extensions.st_y(location) into lon, lat from public.establishments where original_id = 'rta/1';
  if abs(lon - (-3.8765)) > 0.01 or abs(lat - 36.747) > 0.01 then raise exception 'FALLO: transformación UTM (%, %)', lon, lat; end if;
  raise notice 'OK 11e: coordenadas UTM transformadas por PostGIS';
end $$;

-- f) Observaciones: idempotencia y revisión con histórico
set role service_role;
insert into t_run values ('ine1', public.ingest_begin('ine.padron', 'nerja'));
do $$ declare r jsonb; v uuid := (select id from t_run where k = 'ine1'); begin
  r := public.ingest_observations(v, '[
    {"indicatorCode":"population.total","periodStart":"2030-01-01","periodEnd":"2030-01-01","value":100,"nature":"fact","originalId":"S:2030"},
    {"indicatorCode":"population.total","periodStart":"2031-01-01","periodEnd":"2031-01-01","value":110,"nature":"fact","originalId":"S:2031"}]');
  if (r->>'inserted')::int <> 2 then raise exception 'FALLO: obs nuevas %', r; end if;
  begin
    perform public.ingest_observations(v, '[{"indicatorCode":"population.total","periodStart":"2032-01-01","periodEnd":"2032-01-01","value":1,"nature":"estimate","originalId":"e"}]');
    raise exception 'FALLO: un conector carga estimaciones';
  exception when sqlstate '22023' then null;
  end;
  perform public.ingest_finish(v, 'succeeded');
end $$;
insert into t_run values ('ine2', public.ingest_begin('ine.padron', 'nerja'));
do $$ declare r jsonb; v uuid := (select id from t_run where k = 'ine2'); begin
  r := public.ingest_observations(v, '[
    {"indicatorCode":"population.total","periodStart":"2030-01-01","periodEnd":"2030-01-01","value":100,"nature":"fact","originalId":"S:2030"},
    {"indicatorCode":"population.total","periodStart":"2031-01-01","periodEnd":"2031-01-01","value":111,"nature":"fact","originalId":"S:2031"}]');
  if (r->>'unchanged')::int <> 1 or (r->>'revised')::int <> 1 or (r->>'inserted')::int <> 0 then raise exception 'FALLO: revisión %', r; end if;
  perform public.ingest_finish(v, 'succeeded');
end $$;
reset role;
do $$ begin
  if (select count(*) from public.indicator_observations where indicator_code = 'population.total' and period_start = '2031-01-01') <> 2 then
    raise exception 'FALLO: la revisión debe conservar la observación anterior';
  end if;
  if (select value from public.indicator_latest where indicator_code = 'population.total' and period_start = '2031-01-01' and source_id = 'ine.padron') <> 111 then
    raise exception 'FALLO: la vista no muestra la revisión vigente';
  end if;
  raise notice 'OK 11f: observaciones idempotentes; revisión con histórico; sólo hechos';
end $$;

-- g) Límite municipal reconstruido desde líneas (dos vías que cierran un anillo)
set role service_role;
insert into t_run values ('osm4', public.ingest_begin('osm.geofabrik', 'nerja'));
do $$ declare r jsonb; v uuid := (select id from t_run where k = 'osm4'); begin
  r := public.ingest_city_boundary(v, '{"type":"MultiLineString","coordinates":[
    [[-3.90,36.74],[-3.78,36.74],[-3.78,36.83]], [[-3.78,36.83],[-3.90,36.83],[-3.90,36.74]]]}');
  if not (r->>'changed')::boolean or (r->>'areaKm2')::numeric < 50 then raise exception 'FALLO: límite %', r; end if;
  r := public.ingest_city_boundary(v, '{"type":"MultiLineString","coordinates":[
    [[-3.90,36.74],[-3.78,36.74],[-3.78,36.83]], [[-3.78,36.83],[-3.90,36.83],[-3.90,36.74]]]}');
  if (r->>'changed')::boolean then raise exception 'FALLO: límite idéntico marcado como cambio'; end if;
  begin
    perform public.ingest_city_boundary(v, '{"type":"MultiLineString","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}');
    raise exception 'FALLO: acepta un límite fuera de la ciudad';
  exception when sqlstate '22023' then null;
  end;
  perform public.ingest_finish(v, 'succeeded');
  raise notice 'OK 11g: límite municipal reconstruido, idempotente y validado';
end $$;

-- h) Fallo → aviso agrupado (sin duplicados)
insert into t_run values ('bad1', public.ingest_begin('junta.rta', 'torrox'));
select public.ingest_finish((select id from t_run where k = 'bad1'), 'failed', 'HTTP 503') \g /dev/null
insert into t_run values ('bad2', public.ingest_begin('junta.rta', 'torrox'));
select public.ingest_finish((select id from t_run where k = 'bad2'), 'failed', 'HTTP 503') \g /dev/null
reset role;
do $$ begin
  if (select occurrences from public.notifications where dedupe_key like 'run_failed:junta.rta:torrox:%') <> 2 then
    raise exception 'FALLO: avisos de error duplicados o ausentes';
  end if;
  if not exists (select 1 from public.notifications where kind = 'data_updated' and dedupe_key like 'data_updated:osm.geofabrik:nerja:%') then
    raise exception 'FALLO: falta aviso de datos actualizados';
  end if;
  raise notice 'OK 11h: avisos de error agrupados y de actualización';
end $$;

-- i) Secreto de cron
insert into vault.secrets_stub values ('citypulse_cron_secret', repeat('a', 40));
set role service_role;
do $$ begin
  if not public.verify_cron_secret(repeat('a', 40)) or public.verify_cron_secret('corto') or public.verify_cron_secret(repeat('b', 40)) then
    raise exception 'FALLO: verify_cron_secret';
  end if;
  -- El secreto de envío (GitHub Actions) es independiente del de cron
  if public.verify_push_secret(repeat('a', 40)) then raise exception 'FALLO: el secreto de cron sirve para enviar datos'; end if;
end $$;
reset role;
insert into vault.secrets_stub values ('citypulse_push_secret', repeat('c', 40));
set role service_role;
do $$ begin
  if not public.verify_push_secret(repeat('c', 40)) or public.verify_cron_secret(repeat('c', 40)) or public.verify_push_secret('corto') then
    raise exception 'FALLO: verify_push_secret';
  end if;
end $$;
reset role;

-- j) Permisos: el cliente no escribe ni verifica secretos; el admin lee mapa, cobertura y Data Center
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare m jsonb; c jsonb; d jsonb; e jsonb;
begin
  begin perform public.ingest_begin('osm.geofabrik', 'nerja'); raise exception 'FALLO: el cliente inicia ingestas';
  exception when insufficient_privilege then null; end;
  begin perform public.verify_cron_secret(repeat('a', 40)); raise exception 'FALLO: el cliente verifica secretos';
  exception when insufficient_privilege then null; end;
  begin perform public.verify_push_secret(repeat('c', 40)); raise exception 'FALLO: el cliente verifica secretos de envío';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.ingestion_schedules where runner = 'github_actions') <> 2
     or (select s->'schedules'->0->>'runner' from jsonb_array_elements(public.data_center()->'sources') s where s->>'id' = 'osm.geofabrik') <> 'github_actions' then
    raise exception 'FALLO: programaciones de GitHub Actions';
  end if;
  m := public.map_features('nerja');
  if jsonb_array_length(m->'establishments'->'features') <> 4 or m->'boundary' is null then raise exception 'FALLO: map_features %', m; end if;
  e := public.establishment_detail((select id from public.establishments where original_id = 'node/101'));
  if e->'provenance'->>'sourceId' <> 'osm.geofabrik' or (e->>'versions')::int <> 2 then raise exception 'FALLO: detalle %', e; end if;
  c := public.osm_coverage('nerja');
  if (c->'reference'->>'official')::int <> 1 or (c->'reference'->>'matched')::int <> 1 then raise exception 'FALLO: cobertura %', c; end if;
  d := public.data_center();
  if jsonb_array_length(d->'sources') <> 10
     or (select jsonb_array_length(s->'runs') from jsonb_array_elements(d->'sources') s where s->>'id' = 'osm.geofabrik') <> 4
     or (select jsonb_array_length(s->'schedules') from jsonb_array_elements(d->'sources') s where s->>'id' = 'ine.padron') <> 2 then
    raise exception 'FALLO: data_center';
  end if;
  update public.ingestion_schedules set enabled = false where source_id = 'ine.padron' and city_id = 'torrox';
  begin
    update public.ingestion_schedules set cron = '* * * * *' where source_id = 'ine.padron';
    raise exception 'FALLO: el cliente cambia la programación';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 11i: permisos de ingesta, lectura del mapa, cobertura y Data Center';
end $$;
reset role;
set role anon;
do $$ begin
  if public.map_features('nerja') is null or jsonb_array_length(public.data_center()->'sources') <> 10 then
    raise exception 'FALLO: el visitante no ve el mapa o el Data Center';
  end if;
  begin perform public.ingest_begin('osm.geofabrik', 'nerja'); raise exception 'FALLO: el visitante inicia ingestas';
  exception when insufficient_privilege then null; end;
  begin
    update public.ingestion_schedules set cron = '* * * * *' where source_id = 'ine.padron';
    raise exception 'FALLO: el visitante cambia la programación';
  exception when insufficient_privilege then null; end;
  update public.ingestion_schedules set enabled = true where source_id = 'ine.padron' and city_id = 'torrox';
  if not (select enabled from public.ingestion_schedules where source_id = 'ine.padron' and city_id = 'torrox') then
    raise exception 'FALLO: el visitante no activa programaciones';
  end if;
  update public.ingestion_schedules set enabled = false where source_id = 'ine.padron' and city_id = 'torrox';
  raise notice 'OK 11j: el visitante ve el mapa y el Data Center y sólo activa o pausa programaciones';
end $$;
reset role;
\echo 'OK: pruebas de ingesta superadas'
