-- ============================================================================
-- Fase 10: API v1 para integraciones (JARVIS u otros clientes).
--  - Claves `cp_<prefijo>_<secreto>` generadas EN la BD; sólo se guarda su SHA-256.
--    La clave completa se devuelve una única vez al administrador.
--  - Autenticación en la Edge Function `api-v1` (comparación en tiempo constante).
--  - Auditoría inmutable de cada llamada y límite de tasa por cliente.
--  - El cliente de la API nunca recibe acceso a la BD ni claves de Supabase.
-- ============================================================================

-- 1. Gestión de clientes (administrador, desde la web) -------------------------
create or replace function public.api_client_create(p_name text, p_scopes text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_prefix text; v_secret text; v_key text; v_id uuid;
begin
  if not citypulse.is_admin() then raise exception 'Acceso restringido' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 80 then raise exception 'Nombre no válido' using errcode = '22023'; end if;
  if coalesce(cardinality(p_scopes), 0) = 0 then raise exception 'Indica al menos un permiso' using errcode = '22023'; end if;
  v_prefix := encode(extensions.gen_random_bytes(4), 'hex');
  v_secret := encode(extensions.gen_random_bytes(32), 'hex');
  v_key := 'cp_' || v_prefix || '_' || v_secret;
  insert into public.integration_clients (name, key_prefix, key_hash, scopes)
  values (trim(p_name), v_prefix, encode(extensions.digest(v_key, 'sha256'), 'hex'), (select array_agg(distinct s order by s) from unnest(p_scopes) s))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'name', trim(p_name), 'prefix', v_prefix, 'key', v_key,
    'warning', 'Copia la clave ahora: no se vuelve a mostrar y sólo se guarda su hash.');
end $$;

create or replace function public.api_client_revoke(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not citypulse.is_admin() then raise exception 'Acceso restringido' using errcode = '42501'; end if;
  update public.integration_clients set active = false, revoked_at = coalesce(revoked_at, now()) where id = p_id;
  if not found then raise exception 'Cliente inexistente' using errcode = 'P0002'; end if;
end $$;

-- Lectura para el administrador: nunca el hash.
create policy admin_select on public.integration_clients for select to authenticated using ((select citypulse.is_admin()));
grant select (id, name, key_prefix, scopes, active, created_at, revoked_at) on public.integration_clients to authenticated;
create policy admin_select on public.integration_audit_log for select to authenticated using ((select citypulse.is_admin()));
grant select on public.integration_audit_log to authenticated;
create index integration_audit_client_idx on public.integration_audit_log (client_id, created_at desc);

-- 2. Uso desde la Edge Function (service_role) ---------------------------------
-- Devuelve el hash para que la función compare en tiempo constante (no un booleano).
create or replace function public.api_lookup(p_prefix text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', id, 'keyHash', key_hash, 'scopes', scopes, 'active', active and revoked_at is null)
  from public.integration_clients where key_prefix = p_prefix;
$$;

-- Registra la llamada y devuelve cuántas lleva el cliente en el último minuto.
create or replace function public.api_audit(p_client uuid, p_endpoint text, p_status integer)
returns integer language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.integration_audit_log (client_id, endpoint, status_code) values (p_client, left(p_endpoint, 200), p_status);
  return (select count(*) from public.integration_audit_log where client_id = p_client and created_at > now() - interval '1 minute');
end $$;

create or replace function public.api_recent_calls(p_client uuid)
returns integer language sql stable security invoker set search_path = '' as $$
  select count(*)::integer from public.integration_audit_log where client_id = p_client and created_at > now() - interval '1 minute';
$$;

revoke all on function public.api_client_create(text, text[]) from public, anon;
revoke all on function public.api_client_revoke(uuid) from public, anon;
grant execute on function public.api_client_create(text, text[]) to authenticated;
grant execute on function public.api_client_revoke(uuid) to authenticated;
revoke all on function public.api_lookup(text) from public, anon, authenticated;
revoke all on function public.api_audit(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.api_recent_calls(uuid) from public, anon, authenticated;
grant execute on function public.api_lookup(text) to service_role;
grant execute on function public.api_audit(uuid, text, integer) to service_role;
grant execute on function public.api_recent_calls(uuid) to service_role;
grant select on public.integration_clients to service_role;
grant insert, select on public.integration_audit_log to service_role;

-- 3. Versión de esquema.
create or replace function public.system_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when not (select citypulse.is_admin()) then
    jsonb_build_object('isAdmin', false, 'serverTime', now())
  else jsonb_build_object(
    'isAdmin', true,
    'serverTime', now(),
    'postgres', current_setting('server_version'),
    'postgis', (select extversion from pg_catalog.pg_extension where extname = 'postgis'),
    'schemaVersion', '20261229000000',
    'counts', jsonb_build_object(
      'cities', (select count(*) from public.cities),
      'sources', (select count(*) from public.sources),
      'sourcesEnabled', (select count(*) from public.sources where enabled),
      'establishments', (select count(*) from public.establishments),
      'indicatorObservations', (select count(*) from public.indicator_observations),
      'opportunities', (select count(*) from public.opportunities)
    ),
    'lastIngestionAt', (select max(finished_at) from public.ingestion_runs)
  ) end;
$$;
