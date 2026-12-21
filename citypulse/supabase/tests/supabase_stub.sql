-- Simula lo mínimo de Supabase para probar el esquema en un PostgreSQL local.
-- Los roles son de todo el clúster: idempotentes para poder crear varias BD (prueba de restauración).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
-- Privilegios por defecto que Supabase concede en `public` (las migraciones deben revocarlos).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- Supabase crea el esquema `extensions` y concede USAGE a los roles de la API.
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- Vault (Supabase): sólo la vista que usa verify_cron_secret.
create schema if not exists vault;
create table vault.secrets_stub (name text primary key, decrypted_secret text not null);
create view vault.decrypted_secrets as select name, decrypted_secret from vault.secrets_stub;
