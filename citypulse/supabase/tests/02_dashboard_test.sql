-- Pruebas de dashboard_snapshot(). Se ejecuta tras 01 (reutiliza sus datos).
\set ON_ERROR_STOP on
insert into public.ingestion_runs (source_id, city_id, status, started_at, finished_at, error)
values ('ine.padron', 'nerja', 'failed', now(), now(), 'timeout');

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare s jsonb := public.dashboard_snapshot();
declare nerja jsonb;
begin
  if jsonb_array_length(s->'cities') <> 2 then raise exception 'FALLO: se esperaban 2 ciudades'; end if;
  select c into nerja from jsonb_array_elements(s->'cities') c where c->>'id' = 'nerja';
  -- La revisión (valor 2) sustituye a la observación original (valor 1)
  if (select (i->>'value')::numeric from jsonb_array_elements(nerja->'indicators') i where i->>'code'='population.total') <> 2
  then raise exception 'FALLO: indicador no vigente'; end if;
  if (nerja->'indicators'->0->'provenance'->>'sourceName') is null then raise exception 'FALLO: falta procedencia'; end if;
  if (nerja->'establishments'->0->>'sourceId') <> 'osm.overpass' or (nerja->'establishments'->0->>'total')::int <> 1
  then raise exception 'FALLO: recuento de establecimientos por fuente'; end if;
  if (nerja->'opportunities'->>'open')::int <> 1 then raise exception 'FALLO: oportunidades abiertas'; end if;
  -- Torrox sin datos: listas vacías, no ceros inventados
  if (select jsonb_array_length(c->'indicators') from jsonb_array_elements(s->'cities') c where c->>'id'='torrox') <> 0
  then raise exception 'FALLO: Torrox debería no tener indicadores'; end if;
  if (select r->'lastRun'->>'status' from jsonb_array_elements(s->'sources') r where r->>'id'='ine.padron') <> 'failed'
  then raise exception 'FALLO: estado de la última ejecución'; end if;
  if jsonb_array_length(s->'activity') < 3 then raise exception 'FALLO: actividad reciente'; end if;
  if jsonb_array_length(s->'series') < 1 then raise exception 'FALLO: series'; end if;
  raise notice 'OK 8a: el administrador recibe la instantánea con procedencia';
end $$;

select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$ begin
  if jsonb_array_length(public.dashboard_snapshot()->'cities') <> 0 then raise exception 'FALLO: no admin ve datos'; end if;
  raise notice 'OK 8b: la instantánea respeta RLS (no admin no ve nada)';
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform public.dashboard_snapshot();
    raise exception 'FALLO: anon puede ejecutar dashboard_snapshot';
  exception when insufficient_privilege then raise notice 'OK 8c: anon no puede ejecutarla';
  end;
end $$;
reset role;
\echo 'OK: pruebas del dashboard superadas'
