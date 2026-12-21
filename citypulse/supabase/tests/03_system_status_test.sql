\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare s jsonb := public.system_status();
begin
  if not (s->>'isAdmin')::boolean or (s->'counts'->>'cities')::int <> 2 or s->>'postgis' is null
  then raise exception 'FALLO: estado para admin %', s; end if;
  raise notice 'OK 9a: el admin ve el estado completo';
end $$;
reset role;
set role anon;
do $$
declare s jsonb := public.system_status();
begin
  if (s->'counts'->>'cities')::int <> 2 or s->>'schemaVersion' <> '20261230000000' then raise exception 'FALLO: estado para el visitante %', s; end if;
  raise notice 'OK 9b: el visitante sin sesión ve el estado';
end $$;
reset role;
\echo 'OK: pruebas de estado del sistema superadas'
