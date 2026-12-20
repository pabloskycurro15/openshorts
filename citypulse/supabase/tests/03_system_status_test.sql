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
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$
declare s jsonb := public.system_status();
begin
  if (s->>'isAdmin')::boolean or s ? 'counts' then raise exception 'FALLO: no admin ve detalles'; end if;
  raise notice 'OK 9b: un no admin sólo sabe que no es admin';
end $$;
reset role;
\echo 'OK: pruebas de estado del sistema superadas'
