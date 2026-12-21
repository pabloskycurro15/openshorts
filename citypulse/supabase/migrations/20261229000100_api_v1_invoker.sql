-- Gestión de claves con SECURITY INVOKER: la autorización la impone RLS (sólo el
-- administrador inserta o revoca), no una comprobación dentro de una función privilegiada.
create policy admin_insert on public.integration_clients for insert to authenticated with check ((select citypulse.is_admin()));
create policy admin_update on public.integration_clients for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant insert (name, key_prefix, key_hash, scopes) on public.integration_clients to authenticated;
grant update (active, revoked_at) on public.integration_clients to authenticated;
alter function public.api_client_create(text, text[]) security invoker;
alter function public.api_client_revoke(uuid) security invoker;
