\set ON_ERROR_STOP on
-- API v1 (Fase 10): claves, permisos, auditoría.

create temporary table t_api (k text primary key, v jsonb);
grant all on t_api to authenticated, service_role;

-- a) El administrador crea una clave: formato, hash y una sola vez
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
insert into t_api values ('c', public.api_client_create('JARVIS pruebas', array['stats:read', 'opportunities:read', 'stats:read']));
do $$
declare c jsonb := (select v from t_api where k = 'c');
begin
  if (c->>'key') !~ '^cp_[0-9a-f]{8}_[0-9a-f]{64}$' then raise exception 'FALLO: formato de clave %', c->>'key'; end if;
  if (select scopes from public.integration_clients where id = (c->>'id')::uuid) <> array['opportunities:read', 'stats:read'] then
    raise exception 'FALLO: scopes no normalizados';
  end if;
  begin
    perform key_hash from public.integration_clients;
    raise exception 'FALLO: el cliente web puede leer el hash de la clave';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.api_client_create('x', array['admin:all']);
    raise exception 'FALLO: scope inexistente aceptado';
  exception when check_violation then null;
  end;
  begin
    perform public.api_lookup((c->>'prefix'));
    raise exception 'FALLO: authenticated usa api_lookup';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 16a: clave cp_ generada, sólo hash almacenado, scopes validados';
end $$;
-- un usuario no admin no crea claves
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \g /dev/null
do $$
begin
  begin
    perform public.api_client_create('intruso', array['stats:read']);
    raise exception 'FALLO: un no admin crea claves';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.integration_clients) <> 0 then raise exception 'FALLO: un no admin ve clientes'; end if;
  raise notice 'OK 16b: un no admin no crea ni ve clientes';
end $$;
reset role;

-- c) La función de la API: búsqueda por prefijo, hash coincidente, auditoría y revocación
set role service_role;
do $$
declare c jsonb := (select v from t_api where k = 'c'); l jsonb; n int;
begin
  l := public.api_lookup(c->>'prefix');
  if l->>'keyHash' <> encode(extensions.digest(c->>'key', 'sha256'), 'hex') or not (l->>'active')::boolean then raise exception 'FALLO: lookup %', l; end if;
  if public.api_lookup('ffffffff') is not null then raise exception 'FALLO: prefijo inexistente'; end if;
  n := public.api_audit((c->>'id')::uuid, '/v1/stats', 200);
  n := public.api_audit((c->>'id')::uuid, '/v1/stats', 200);
  if n <> 2 or public.api_recent_calls((c->>'id')::uuid) <> 2 then raise exception 'FALLO: recuento de llamadas %', n; end if;
  raise notice 'OK 16c: búsqueda por prefijo, hash y auditoría con recuento';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare c jsonb := (select v from t_api where k = 'c');
begin
  perform public.api_client_revoke((c->>'id')::uuid);
  if (select count(*) from public.integration_audit_log) <> 2 then raise exception 'FALLO: el admin no ve la auditoría'; end if;
  begin
    update public.integration_audit_log set status_code = 500;
    raise exception 'FALLO: auditoría modificable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare c jsonb := (select v from t_api where k = 'c');
begin
  if (public.api_lookup(c->>'prefix')->>'active')::boolean then raise exception 'FALLO: la clave revocada sigue activa'; end if;
  begin
    delete from public.integration_audit_log;
    raise exception 'FALLO: auditoría borrable incluso por el propietario';
  exception when others then
    if sqlerrm like 'FALLO%' then raise; end if;
  end;
  raise notice 'OK 16d: revocación efectiva; auditoría visible para el admin e inmutable';
end $$;
