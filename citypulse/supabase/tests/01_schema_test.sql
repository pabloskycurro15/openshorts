-- Pruebas del esquema. Cada bloque lanza excepción si una garantía no se cumple.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');
insert into public.app_admins values ('11111111-1111-1111-1111-111111111111');

-- 1. Un conector no puede activarse sin revisar condiciones
do $$ begin
  begin
    update public.sources set enabled = true where id = 'ine.padron';
    raise exception 'FALLO: se activó una fuente sin terms_reviewed';
  exception when check_violation then raise notice 'OK 1: enabled exige terms_reviewed';
  end;
end $$;

-- 2. Observaciones inmutables y revisiones por supersedes
insert into public.indicator_observations (id, indicator_code, city_id, period_start, period_end, value, nature, source_id, retrieved_at)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'population.total', 'nerja', '2025-01-01', '2025-01-01', 1, 'fact', 'ine.padron', now());
do $$ begin
  begin
    update public.indicator_observations set value = 2 where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise exception 'FALLO: se modificó una observación';
  exception when sqlstate 'P0001' then raise notice 'OK 2a: observaciones inmutables';
  end;
end $$;
insert into public.indicator_observations (indicator_code, city_id, period_start, period_end, value, nature, source_id, retrieved_at, supersedes_id)
values ('population.total', 'nerja', '2025-01-01', '2025-01-01', 2, 'fact', 'ine.padron', now() + interval '1 day', 'aaaaaaaa-0000-4000-8000-000000000001');
do $$ begin
  if (select count(*) from public.indicator_latest where indicator_code='population.total' and city_id='nerja') <> 1
     or (select value from public.indicator_latest where indicator_code='population.total' and city_id='nerja') <> 2
  then raise exception 'FALLO: indicator_latest no refleja la revisión'; end if;
  raise notice 'OK 2b: revisión conserva histórico y la vista muestra la vigente';
end $$;

-- 3. Estimación sin método rechazada
do $$ begin
  begin
    insert into public.indicator_observations (indicator_code, city_id, period_start, period_end, value, nature, source_id, retrieved_at)
    values ('population.total', 'torrox', '2025-01-01', '2025-01-01', 1, 'estimate', 'ine.padron', now());
    raise exception 'FALLO: estimación sin método aceptada';
  exception when check_violation then raise notice 'OK 3: estimación exige método';
  end;
end $$;

-- 4. Versionado de establecimientos y prohibición de borrado
insert into public.establishments (id, city_id, name, sector, location, source_id, original_id, retrieved_at)
values ('bbbbbbbb-0000-4000-8000-000000000001', 'nerja', 'Prueba', 'food_drink', st_setsrid(st_makepoint(-3.87, 36.75), 4326), 'osm.overpass', 'node/1', now());
update public.establishments set last_seen_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000001';
update public.establishments set name = 'Prueba 2' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
do $$ begin
  if (select count(*) from public.establishment_versions where establishment_id = 'bbbbbbbb-0000-4000-8000-000000000001') <> 1
  then raise exception 'FALLO: versionado incorrecto'; end if;
  raise notice 'OK 4a: sólo los cambios de contenido generan versión';
  begin
    delete from public.establishments where id = 'bbbbbbbb-0000-4000-8000-000000000001';
    raise exception 'FALLO: se borró un establecimiento';
  exception when sqlstate 'P0001' then raise notice 'OK 4b: establecimientos no se borran';
  end;
end $$;

-- 5. Notificaciones deduplicadas
select citypulse.notify('update_error', 'Fallo INE', null, null, 'run_failed:ine.padron:2026-12-19') \g /dev/null
select citypulse.notify('update_error', 'Fallo INE', null, null, 'run_failed:ine.padron:2026-12-19') \g /dev/null
do $$ begin
  if (select occurrences from public.notifications where dedupe_key = 'run_failed:ine.padron:2026-12-19') <> 2
     or (select count(*) from public.notifications) <> 1
  then raise exception 'FALLO: deduplicación'; end if;
  raise notice 'OK 5: notificaciones agrupadas';
end $$;

-- 6. Puntuaciones: insuficiencia de datos coherente
do $$ begin
  insert into public.opportunities (id, city_id, sector, type, name, description, detected_need, evidence, data_used, category, analyzed_at)
  values ('cccccccc-0000-4000-8000-000000000001', 'nerja', 'health', 'service_gap', 'x', 'x', '{}', '[{"text":"x","nature":"hypothesis","refs":[]}]', '[]', 'insufficient_evidence', now());
  begin
    insert into public.opportunity_scores (opportunity_id, kind, value, status, method_version, inputs)
    values ('cccccccc-0000-4000-8000-000000000001', 'demand', 50, 'insufficient_data', 'v1', '[]');
    raise exception 'FALLO: puntuación incoherente aceptada';
  exception when check_violation then raise notice 'OK 6: insufficient_data exige value null y entradas ausentes';
  end;
end $$;

-- 7. RLS (acceso sin sesión, migración 20261230): el visitante anónimo lee, sólo escribe
--    las columnas permitidas y nunca datos, credenciales ni la tabla app_admins.
set role anon;
do $$ begin
  if (select count(*) from public.cities) <> 2 then raise exception 'FALLO: el visitante no ve cities'; end if;
  begin
    perform 1 from public.app_admins;
    raise exception 'FALLO: el visitante lee app_admins';
  exception when insufficient_privilege then null;
  end;
  begin
    perform key_hash from public.integration_clients;
    raise exception 'FALLO: el visitante lee el hash de las claves de integración';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.integration_clients (name, key_prefix, key_hash, scopes) values ('x', 'aaaaaaaa', repeat('a', 64), '{stats:read}');
    raise exception 'FALLO: el visitante crea clientes de integración';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.cities set name = 'x';
    raise exception 'FALLO: el visitante modifica ciudades';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 7a: el visitante sin sesión lee datos; credenciales y escrituras de datos vetadas';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$ begin
  if (select count(*) from public.cities) <> 2 then raise exception 'FALLO: una sesión no ve cities'; end if;
  begin
    insert into public.indicator_observations (indicator_code, city_id, period_start, period_end, value, nature, source_id, retrieved_at)
    values ('population.total', 'nerja', '2026-01-01', '2026-01-01', 1, 'fact', 'ine.padron', now());
    raise exception 'FALLO: el cliente puede escribir observaciones';
  exception when insufficient_privilege then null;
  end;
  begin
    perform key_hash from public.integration_clients;
    raise exception 'FALLO: el cliente puede leer el hash de las claves de integración';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.opportunities set evidence = '[]' where id = 'cccccccc-0000-4000-8000-000000000001';
    raise exception 'FALLO: el admin puede reescribir evidencias desde el cliente';
  exception when insufficient_privilege then null;
  end;
  update public.opportunities set status = 'dismissed' where id = 'cccccccc-0000-4000-8000-000000000001';
  update public.opportunities set status = 'open' where id = 'cccccccc-0000-4000-8000-000000000001';
  if (select count(*) from public.opportunity_versions) <> 2 then raise exception 'FALLO: el cambio de estado no versionó'; end if;
  update public.opportunities set status = 'open' where id = 'cccccccc-0000-4000-8000-000000000001';
  if (select count(*) from public.opportunity_versions) <> 2 then raise exception 'FALLO: una actualización sin cambios versionó'; end if;
  raise notice 'OK 7c: una sesión lee; escrituras de datos, columnas no permitidas y credenciales de integración vetadas al cliente';
end $$;
reset role;
\echo 'OK: pruebas de esquema superadas'
