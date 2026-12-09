-- ÓRBITA v2 · Migración aditiva (no borra ni cambia datos existentes):
--   1) reminders.extra: perfil, duración, horario bloqueado, subtareas y viaje.
--   2) user_docs: almacén por cuenta para viajes, memoria, automatizaciones, objetivos…
--      Se sincroniza con docs_exchange (mismo protocolo que los recordatorios).
--   3) user_backups: copias de seguridad en la nube, privadas de cada cuenta, con su huella sha256.

-- 1) Datos ampliados del recordatorio ─────────────────────────────────────────────────────────────
alter table public.reminders add column if not exists extra jsonb not null default '{}'::jsonb;
alter table public.reminders drop constraint if exists reminders_extra_obj;
alter table public.reminders add constraint reminders_extra_obj
  check (jsonb_typeof(extra) = 'object' and pg_column_size(extra) <= 32768);

create or replace function public.sync_exchange(p_since bigint, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it jsonb; r jsonb; rid uuid; stamp timestamptz; ex jsonb;
  page constant int := 1000;
  rows_out jsonb; n int; last_seq bigint;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Lote no válido'; end if;
  perform pg_advisory_xact_lock(hashtext('orbita-sync:' || uid::text));

  for it in select * from jsonb_array_elements(p_items) loop
    begin
      rid := (it->>'id')::uuid;
      stamp := (it->>'updatedAt')::timestamptz;
      if exists (select 1 from public.reminders x where x.id = rid and x.user_id <> uid) then continue; end if;

      if coalesce((it->>'deleted')::boolean, false) then
        insert into public.reminders(id, user_id, deleted, updated_at) values (rid, uid, true, stamp)
        on conflict (id) do update set deleted = true, updated_at = excluded.updated_at,
          title = null, notes = '', start_date = null, date = null, time = null, completed_at = null, extra = '{}'::jsonb
        where public.reminders.updated_at < excluded.updated_at;
        if found then delete from public.completions where reminder_id = rid; end if;
      else
        r := it->'data'->'reminder';
        if r is null or r->>'id' <> rid::text then continue; end if;
        ex := jsonb_strip_nulls(jsonb_build_object(
          'profile', r->'profile', 'durationMin', r->'durationMin', 'locked', r->'locked',
          'subtasks', r->'subtasks', 'tripId', r->'tripId'));
        insert into public.reminders(id, user_id, title, notes, category, priority, start_date, date, time,
                                     recurrence, status, completed_at, created_at, updated_at, deleted, extra)
        values (rid, uid, r->>'title', coalesce(r->>'notes', ''), coalesce(r->>'category', 'other'),
                coalesce(r->>'priority', 'medium'), (r->>'startDate')::date, (r->>'date')::date, r->>'time',
                coalesce(r->'recurrence', '{"freq":"none","interval":1,"weekdays":[],"until":null}'::jsonb),
                coalesce(r->>'status', 'pending'), (r->>'completedAt')::timestamptz,
                coalesce((r->>'createdAt')::timestamptz, now()), stamp, false, ex)
        on conflict (id) do update set title = excluded.title, notes = excluded.notes, category = excluded.category,
          priority = excluded.priority, start_date = excluded.start_date, date = excluded.date, time = excluded.time,
          recurrence = excluded.recurrence, status = excluded.status, completed_at = excluded.completed_at,
          created_at = excluded.created_at, updated_at = excluded.updated_at, deleted = false, extra = excluded.extra
        where public.reminders.updated_at < excluded.updated_at;
        if found then
          delete from public.completions where reminder_id = rid;
          insert into public.completions(reminder_id, user_id, occurrence_date, completed_at)
          select rid, uid, (c->>'occurrenceDate')::date, coalesce((c->>'completedAt')::timestamptz, now())
          from jsonb_array_elements(coalesce(it->'data'->'completions', '[]'::jsonb)) c
          where c->>'occurrenceDate' is not null
          on conflict do nothing;
        end if;
      end if;
    exception when others then
      continue;
    end;
  end loop;

  with page_rows as (
    select x.* from public.reminders x where x.user_id = uid and x.seq > p_since order by x.seq limit page + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'updatedAt', to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'deleted', p.deleted,
           'data', case when p.deleted then null else jsonb_build_object(
             'reminder', p.extra || jsonb_build_object(
               'id', p.id, 'title', p.title, 'notes', p.notes, 'category', p.category, 'priority', p.priority,
               'startDate', p.start_date, 'date', p.date, 'time', p.time, 'recurrence', p.recurrence,
               'status', p.status,
               'completedAt', to_char(p.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'updatedAt', to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
             'completions', coalesce((select jsonb_agg(jsonb_build_object(
                 'occurrenceDate', c.occurrence_date,
                 'completedAt', to_char(c.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
               order by c.occurrence_date) from public.completions c where c.reminder_id = p.id), '[]'::jsonb)) end)
         order by p.seq) filter (where p.rn <= page), '[]'::jsonb),
         count(*), max(p.seq) filter (where p.rn <= page)
    into rows_out, n, last_seq
  from (select pr.*, row_number() over (order by pr.seq) as rn from page_rows pr) p;

  return jsonb_build_object('items', rows_out, 'cursor', coalesce(last_seq, p_since), 'more', n > page);
end $$;
revoke all on function public.sync_exchange(bigint, jsonb) from public, anon;
grant execute on function public.sync_exchange(bigint, jsonb) to authenticated;

-- 2) Documentos por cuenta ─────────────────────────────────────────────────────────────────────────
create table if not exists public.user_docs (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null check (kind ~ '^[a-z_]{2,32}$'),
  id         text not null check (id ~ '^[A-Za-z0-9_:-]{1,80}$'),
  data       jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 262144)),
  deleted    boolean not null default false,
  updated_at timestamptz not null,
  seq        bigint not null default nextval('public.reminders_seq'),
  primary key (user_id, kind, id)
);
create index if not exists user_docs_user_seq on public.user_docs (user_id, seq);
alter table public.user_docs enable row level security;
drop policy if exists "dueño ve" on public.user_docs;
create policy "dueño ve" on public.user_docs for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.user_docs from anon;
drop trigger if exists user_docs_bump_seq on public.user_docs;
create trigger user_docs_bump_seq before update on public.user_docs for each row execute function private.bump_seq();

create or replace function public.docs_exchange(p_since bigint, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it jsonb; page constant int := 1000;
  rows_out jsonb; n int; last_seq bigint;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Lote no válido'; end if;
  perform pg_advisory_xact_lock(hashtext('orbita-docs:' || uid::text));

  for it in select * from jsonb_array_elements(p_items) loop
    begin
      insert into public.user_docs(user_id, kind, id, data, deleted, updated_at)
      values (uid, it->>'kind', it->>'id',
              case when coalesce((it->>'deleted')::boolean, false) then null else it->'data' end,
              coalesce((it->>'deleted')::boolean, false), (it->>'updatedAt')::timestamptz)
      on conflict (user_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at
      where public.user_docs.updated_at < excluded.updated_at;
    exception when others then
      continue;
    end;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', p.kind, 'id', p.id, 'data', p.data, 'deleted', p.deleted,
           'updatedAt', to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
         order by p.seq) filter (where p.rn <= page), '[]'::jsonb),
         count(*), max(p.seq) filter (where p.rn <= page)
    into rows_out, n, last_seq
  from (select d.*, row_number() over (order by d.seq) as rn
        from (select * from public.user_docs x where x.user_id = uid and x.seq > p_since order by x.seq limit page + 1) d) p;

  return jsonb_build_object('items', rows_out, 'cursor', coalesce(last_seq, p_since), 'more', n > page);
end $$;
revoke all on function public.docs_exchange(bigint, jsonb) from public, anon;
grant execute on function public.docs_exchange(bigint, jsonb) to authenticated;

-- 3) Copias de seguridad en la nube ────────────────────────────────────────────────────────────────
create table if not exists public.user_backups (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  label      text not null default '' check (char_length(label) <= 80),
  reason     text not null default 'manual' check (reason in ('manual', 'auto', 'pre_restore')),
  items      int not null default 0 check (items >= 0),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  sha256     text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  data       text not null check (octet_length(data) <= 5242880)
);
create index if not exists user_backups_user on public.user_backups (user_id, created_at desc);
alter table public.user_backups enable row level security;
drop policy if exists "dueño ve" on public.user_backups;
drop policy if exists "dueño crea" on public.user_backups;
drop policy if exists "dueño borra" on public.user_backups;
create policy "dueño ve" on public.user_backups for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueño crea" on public.user_backups for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dueño borra" on public.user_backups for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.user_backups from anon;

-- Integridad: la huella que manda la app debe coincidir con el contenido guardado.
create or replace function private.check_backup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if encode(extensions.digest(new.data, 'sha256'), 'hex') <> new.sha256 then
    raise exception 'La copia no coincide con su huella (archivo dañado)' using errcode = '22023';
  end if;
  new.size_bytes := octet_length(new.data);
  return new;
end $$;
revoke all on function private.check_backup() from public, anon, authenticated;
drop trigger if exists user_backups_check on public.user_backups;
create trigger user_backups_check before insert on public.user_backups for each row execute function private.check_backup();

-- Máximo 20 copias por cuenta: al guardar una nueva se quitan las más antiguas.
create or replace function private.trim_backups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.user_backups where id in (
    select id from public.user_backups where user_id = new.user_id order by created_at desc offset 20);
  return null;
end $$;
revoke all on function private.trim_backups() from public, anon, authenticated;
drop trigger if exists user_backups_trim on public.user_backups;
create trigger user_backups_trim after insert on public.user_backups for each row execute function private.trim_backups();

-- Al borrar la nube también se borran los documentos (las copias se conservan: son para recuperar).
create or replace function public.sync_wipe() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  delete from public.reminders where user_id = auth.uid();
  delete from public.user_docs where user_id = auth.uid();
  delete from public.push_schedule where user_id = auth.uid();
end $$;
revoke all on function public.sync_wipe() from public, anon;
grant execute on function public.sync_wipe() to authenticated;
