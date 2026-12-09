-- ÓRBITA · base de datos en Supabase.
-- Cada persona solo puede ver y cambiar lo suyo (RLS con auth.uid()).
-- Los avisos push siguen el modelo de Calma: el servidor de la app llama cada minuto a claim_push_jobs
-- con un secreto. Aquí solo se guarda la huella sha256 del secreto, nunca el secreto ni la clave service_role.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ── Perfil ─────────────────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '' check (char_length(name) <= 60),
  tz         text not null default 'Europe/Madrid',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Al crear la cuenta se crea su perfil (el nombre llega en los metadatos del registro).
create or replace function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id, name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'name', ''), 60))
  on conflict do nothing;
  return new;
end $$;
revoke all on function private.on_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.on_new_user();

-- ── Recordatorios (mismo modelo que src/domain/types.ts) ───────────────────────────────────────────
create table public.reminders (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  notes        text not null default '' check (char_length(notes) <= 2000),
  category     text not null default 'other' check (char_length(category) <= 80),
  priority     text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  start_date   date not null,
  date         date not null,
  time         text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- {freq: none|daily|weekly|monthly, interval, weekdays[], until}
  recurrence   jsonb not null default '{"freq":"none","interval":1,"weekdays":[],"until":null}'::jsonb
               check (jsonb_typeof(recurrence) = 'object' and recurrence->>'freq' in ('none', 'daily', 'weekly', 'monthly')),
  status       text not null default 'pending' check (status in ('pending', 'completed')),
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index reminders_user on public.reminders (user_id, date);

-- Apariciones completadas de los recordatorios que se repiten.
create table public.completions (
  reminder_id     uuid not null references public.reminders(id) on delete cascade,
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  occurrence_date date not null,
  completed_at    timestamptz not null default now(),
  primary key (reminder_id, occurrence_date)
);
create index completions_user on public.completions (user_id);

-- Categorías propias (id «custom:…»).
create table public.custom_categories (
  id         text not null check (id ~ '^custom:' and char_length(id) <= 80),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  color      text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- updated_at automático.
create or replace function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function private.touch();
create trigger reminders_touch before update on public.reminders for each row execute function private.touch();

-- ── Avisos push ────────────────────────────────────────────────────────────────────────────────────
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

-- Próximos avisos: la app calcula las horas (con su lógica de repeticiones) y sube aquí su plan.
create table public.push_schedule (
  user_id  uuid not null references auth.users(id) on delete cascade,
  notif_id text not null check (char_length(notif_id) <= 200),
  fire_at  timestamptz not null,
  title    text not null check (char_length(title) <= 200),
  body     text not null default '' check (char_length(body) <= 500),
  url      text not null default '/' check (url ~ '^/'),
  sent_at  timestamptz,
  primary key (user_id, notif_id)
);
create index push_schedule_due on public.push_schedule (fire_at) where sent_at is null;

-- ── Uso de la IA (límite por hora) ─────────────────────────────────────────────────────────────────
create table public.ai_usage (
  user_id      uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (user_id, window_start)
);

-- ── Seguridad por filas ────────────────────────────────────────────────────────────────────────────
alter table public.profiles           enable row level security;
alter table public.reminders          enable row level security;
alter table public.completions        enable row level security;
alter table public.custom_categories  enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_schedule      enable row level security;
alter table public.ai_usage           enable row level security;

create policy "dueño ve" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueño edita" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

do $$
declare t text;
begin
  foreach t in array array['reminders', 'completions', 'custom_categories'] loop
    execute format('create policy "dueño ve" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "dueño crea" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "dueño edita" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "dueño borra" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Una compleción solo puede apuntar a un recordatorio propio.
create policy "solo recordatorios propios" on public.completions as restrictive for insert to authenticated
  with check (exists (select 1 from public.reminders r where r.id = reminder_id and r.user_id = (select auth.uid())));

-- Dispositivos y plan de avisos: se leen y borran directamente; se escriben solo con las funciones de abajo.
create policy "dueño ve" on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueño borra" on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
create policy "dueño ve" on public.push_schedule for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueño ve" on public.ai_usage for select to authenticated using ((select auth.uid()) = user_id);

-- La app no toca nada con la clave anónima sin sesión.
revoke all on all tables in schema public from anon;

-- ── Funciones para la app (con sesión) ─────────────────────────────────────────────────────────────

-- Registrar el móvil/navegador. Si ese dispositivo estaba con otra cuenta, pasa a esta. Máximo 10 por cuenta.
create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text, p_tz text, p_ua text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Dirección de avisos no válida'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> uid;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, user_agent)
  values (uid, p_endpoint, left(p_p256dh, 200), left(p_auth, 100), left(coalesce(p_ua, ''), 300))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
  if p_tz is not null and exists (select 1 from pg_timezone_names where name = p_tz) then
    update public.profiles set tz = p_tz where user_id = uid;
  end if;
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = uid order by created_at desc offset 10);
end $$;
revoke all on function public.register_push(text, text, text, text, text) from public, anon;
grant execute on function public.register_push(text, text, text, text, text) to authenticated;

-- Sustituir el plan de avisos pendientes de una vez: [{id, at, title, body, url}], máximo 200.
create or replace function public.replace_push_schedule(p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then raise exception 'Plan de avisos no válido'; end if;
  delete from public.push_schedule where user_id = uid and (sent_at is null or fire_at < now() - interval '2 days');
  insert into public.push_schedule(user_id, notif_id, fire_at, title, body, url)
  select uid, left(i->>'id', 200), (i->>'at')::timestamptz, left(i->>'title', 200), left(coalesce(i->>'body', ''), 500),
         case when coalesce(i->>'url', '/') ~ '^/' then left(coalesce(i->>'url', '/'), 300) else '/' end
  from jsonb_array_elements(p_items) i
  where i->>'id' is not null and i->>'title' is not null and (i->>'at')::timestamptz > now() - interval '10 minutes'
  on conflict (user_id, notif_id) do nothing;  -- uno ya enviado con el mismo id no se repite
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.replace_push_schedule(jsonb) from public, anon;
grant execute on function public.replace_push_schedule(jsonb) to authenticated;

-- Contar un uso de la IA. Devuelve false si ya se pasó del límite de esta hora.
create or replace function public.use_ai_quota(p_limit int default 60)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); w timestamptz := date_trunc('hour', now()); c int;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  insert into public.ai_usage(user_id, window_start, count) values (uid, w, 1)
  on conflict (user_id, window_start) do update set count = public.ai_usage.count + 1
  returning count into c;
  delete from public.ai_usage where user_id = uid and window_start < w - interval '1 day';
  return c <= least(greatest(p_limit, 1), 200);
end $$;
revoke all on function public.use_ai_quota(int) from public, anon;
grant execute on function public.use_ai_quota(int) to authenticated;

-- ── Funciones para el programador de avisos (con el secreto) ───────────────────────────────────────
create table private.push_config (key text primary key, value text not null);
revoke all on private.push_config from public, anon, authenticated;

-- Fija la huella del secreto. Solo la puede ejecutar quien administra la base.
create or replace function private.set_push_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or char_length(p_secret) < 32 then raise exception 'El secreto debe tener al menos 32 caracteres'; end if;
  insert into private.push_config(key, value) values ('cron_secret_sha256', encode(extensions.digest(p_secret, 'sha256'), 'hex'))
  on conflict (key) do update set value = excluded.value;
end $$;
revoke all on function private.set_push_secret(text) from public, anon, authenticated;

create or replace function private.push_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_secret is not null and char_length(p_secret) >= 32 and exists (
    select 1 from private.push_config where key = 'cron_secret_sha256'
      and value = encode(extensions.digest(p_secret, 'sha256'), 'hex')), false);
$$;
revoke all on function private.push_secret_ok(text) from public, anon, authenticated;

-- Avisos que tocan ahora (10 minutos de margen por si el programador se retrasa). Cada aviso se marca
-- como enviado en el mismo paso, así nunca sale dos veces. Una fila por aviso y dispositivo.
create or replace function public.claim_push_jobs(p_secret text, p_limit int default 500)
returns table (user_id uuid, endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.push_secret_ok(p_secret) then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  with due as (
    select p.user_id, p.notif_id from public.push_schedule p
    where p.sent_at is null and p.fire_at <= now() and p.fire_at > now() - interval '10 minutes'
    order by p.fire_at
    limit greatest(1, least(p_limit, 2000))
    for update skip locked
  ), claimed as (
    update public.push_schedule p set sent_at = now()
    from due d where p.user_id = d.user_id and p.notif_id = d.notif_id
    returning p.user_id, p.notif_id, p.title, p.body, p.url
  )
  select s.user_id, s.endpoint, s.p256dh, s.auth, c.title, c.body, c.url, c.notif_id
  from claimed c join public.push_subscriptions s on s.user_id = c.user_id;
end $$;
revoke all on function public.claim_push_jobs(text, int) from public, authenticated;
grant execute on function public.claim_push_jobs(text, int) to anon, service_role;

-- Resultado de cada envío: si el dispositivo ya no existe (404/410) se borra.
create or replace function public.push_result(p_secret text, p_endpoint text, p_gone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.push_secret_ok(p_secret) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_gone then delete from public.push_subscriptions where endpoint = p_endpoint;
  else update public.push_subscriptions set last_ok_at = now() where endpoint = p_endpoint; end if;
end $$;
revoke all on function public.push_result(text, text, boolean) from public, authenticated;
grant execute on function public.push_result(text, text, boolean) to anon, service_role;

-- Limpieza: avisos ya enviados o caducados de hace más de 2 días.
create or replace function public.push_cleanup(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.push_secret_ok(p_secret) then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.push_schedule where fire_at < now() - interval '2 days';
end $$;
revoke all on function public.push_cleanup(text) from public, authenticated;
grant execute on function public.push_cleanup(text) to anon, service_role;
