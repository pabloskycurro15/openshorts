\set ON_ERROR_STOP on
-- City Comparator: procedencia del límite y contenido / permisos de `city_comparison()`.
-- Se apoya en los datos de prueba que dejan 05 (ingesta) y 06 (radar).

-- a) El límite municipal guarda la ejecución que lo cargó o confirmó
set role service_role;
create temporary table t_crun (k text primary key, id uuid);
grant all on t_crun to service_role;
insert into t_crun values ('b1', public.ingest_begin('osm.geofabrik', 'nerja'));
do $$ declare v uuid := (select id from t_crun where k = 'b1'); begin
  perform public.ingest_city_boundary(v, '{"type":"MultiLineString","coordinates":[
    [[-3.90,36.74],[-3.78,36.74],[-3.78,36.83]], [[-3.78,36.83],[-3.90,36.83],[-3.90,36.74]]]}');
  if (select boundary_run_id from public.cities where id = 'nerja') <> v then
    raise exception 'FALLO: el límite sin cambios no registra la ejecución que lo confirma';
  end if;
  perform public.ingest_finish(v, 'succeeded');
  raise notice 'OK 13a: procedencia del límite municipal';
end $$;
reset role;

-- b) El admin recibe valores con identificadores resolubles
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare d jsonb; n jsonb; t jsonb; o jsonb;
begin
  d := public.city_comparison();
  n := (select c from jsonb_array_elements(d->'cities') c where c->>'id' = 'nerja');
  t := (select c from jsonb_array_elements(d->'cities') c where c->>'id' = 'torrox');
  if n is null or t is null then raise exception 'FALLO: faltan ciudades %', d; end if;
  -- superficie con su ejecución, y la ejecución listada
  if (n->'area'->>'km2')::numeric < 50 or n->'area'->>'runId' is null
     or not exists (select 1 from jsonb_array_elements(d->'runs') r where r->>'id' = n->'area'->>'runId') then
    raise exception 'FALLO: superficie sin procedencia %', n->'area';
  end if;
  if t->'area' <> 'null'::jsonb or t->'boundary' <> 'null'::jsonb then raise exception 'FALLO: Torrox no tiene límite'; end if;
  -- últimas observaciones: la revisión vigente (2031 = 111) y su id real
  o := (select x from jsonb_array_elements(n->'latest') x where x->>'code' = 'population.total');
  if (o->>'value')::numeric <> 111 or o->>'id' <> (select id::text from public.indicator_latest
       where city_id = 'nerja' and indicator_code = 'population.total' order by period_start desc limit 1) then
    raise exception 'FALLO: última población %', o;
  end if;
  if jsonb_array_length(n->'population') <> (select count(*) from public.indicator_latest where city_id = 'nerja' and indicator_code = 'population.total') then
    raise exception 'FALLO: serie de población incompleta';
  end if;
  -- establecimientos por fuente con su ejecución
  if not exists (select 1 from jsonb_array_elements(n->'establishments') e
                 where e->>'sourceId' = 'osm.geofabrik' and e->>'runId' is not null and (e->'sectors'->>'accommodation')::int >= 1) then
    raise exception 'FALLO: establecimientos OSM %', n->'establishments';
  end if;
  if n->'coverage'->>'official' is null or n->'coverage'->>'osmRunId' is null then raise exception 'FALLO: cobertura %', n->'coverage'; end if;
  if not exists (select 1 from jsonb_array_elements(d->'definitions') x where x->>'code' = 'population.total' and x->>'unit' is not null)
     or not exists (select 1 from jsonb_array_elements(d->'sources') x where x->>'id' = 'ine.padron' and x->>'license' is not null) then
    raise exception 'FALLO: definiciones o fuentes';
  end if;
  raise notice 'OK 13b: comparador con observaciones, ejecuciones, fuentes y límites';
end $$;

-- c) Un usuario autenticado que no es admin no recibe nada
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$ begin
  if public.city_comparison() is not null then raise exception 'FALLO: un no admin ve el comparador'; end if;
  raise notice 'OK 13c: un no admin no ve el comparador';
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.city_comparison(); raise exception 'FALLO: anon ejecuta el comparador';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 13d: anon no puede ejecutar el comparador';
end $$;
reset role;
\echo 'OK: pruebas del comparador superadas'
