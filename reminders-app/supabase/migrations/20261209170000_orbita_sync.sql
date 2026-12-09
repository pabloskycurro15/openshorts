-- ÓRBITA · sincronización entre dispositivos (mismo protocolo que tenía la app con Netlify):
--   sync_exchange(since, items) sube cambios y devuelve lo nuevo desde «since».
--   Gana el cambio con la marca de tiempo más reciente; los borrados viajan como lápidas.

-- updated_at es la marca del dispositivo que hizo el cambio: no se toca en el servidor.
drop trigger if exists reminders_touch on public.reminders;

alter table public.reminders
  add column deleted boolean not null default false,
  alter column title drop not null,
  alter column start_date drop not null,
  alter column date drop not null,
  alter column time drop not null,
  add constraint reminders_vivo_completo
    check (deleted or (title is not null and start_date is not null and date is not null and time is not null));

-- Orden de llegada al servidor: los dispositivos piden «lo nuevo desde N».
create sequence public.reminders_seq;
alter table public.reminders add column seq bigint not null default nextval('public.reminders_seq');
create index reminders_user_seq on public.reminders (user_id, seq);
revoke all on sequence public.reminders_seq from anon;

create or replace function private.bump_seq() returns trigger
language plpgsql set search_path = '' as $$
begin new.seq := nextval('public.reminders_seq'); return new; end $$;
create trigger reminders_bump_seq before update on public.reminders for each row execute function private.bump_seq();

create or replace function public.sync_exchange(p_since bigint, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it jsonb; r jsonb; rid uuid; stamp timestamptz;
  page constant int := 1000;
  rows_out jsonb; n int; last_seq bigint;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Lote no válido'; end if;
  -- Un intercambio a la vez por cuenta: los números de orden se confirman en orden.
  perform pg_advisory_xact_lock(hashtext('orbita-sync:' || uid::text));

  for it in select * from jsonb_array_elements(p_items) loop
    begin
      rid := (it->>'id')::uuid;
      stamp := (it->>'updatedAt')::timestamptz;
      -- El id debe ser de esta cuenta o nuevo.
      if exists (select 1 from public.reminders x where x.id = rid and x.user_id <> uid) then continue; end if;

      if coalesce((it->>'deleted')::boolean, false) then
        insert into public.reminders(id, user_id, deleted, updated_at) values (rid, uid, true, stamp)
        on conflict (id) do update set deleted = true, updated_at = excluded.updated_at,
          title = null, notes = '', start_date = null, date = null, time = null, completed_at = null
        where public.reminders.updated_at < excluded.updated_at;
        if found then delete from public.completions where reminder_id = rid; end if;
      else
        r := it->'data'->'reminder';
        if r is null or r->>'id' <> rid::text then continue; end if;
        insert into public.reminders(id, user_id, title, notes, category, priority, start_date, date, time,
                                     recurrence, status, completed_at, created_at, updated_at, deleted)
        values (rid, uid, r->>'title', coalesce(r->>'notes', ''), coalesce(r->>'category', 'other'),
                coalesce(r->>'priority', 'medium'), (r->>'startDate')::date, (r->>'date')::date, r->>'time',
                coalesce(r->'recurrence', '{"freq":"none","interval":1,"weekdays":[],"until":null}'::jsonb),
                coalesce(r->>'status', 'pending'), (r->>'completedAt')::timestamptz,
                coalesce((r->>'createdAt')::timestamptz, now()), stamp, false)
        on conflict (id) do update set title = excluded.title, notes = excluded.notes, category = excluded.category,
          priority = excluded.priority, start_date = excluded.start_date, date = excluded.date, time = excluded.time,
          recurrence = excluded.recurrence, status = excluded.status, completed_at = excluded.completed_at,
          created_at = excluded.created_at, updated_at = excluded.updated_at, deleted = false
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
      -- Un elemento roto no bloquea el resto (la app ya valida lo que envía).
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
             'reminder', jsonb_build_object(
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

-- Borrar la copia en la nube (los datos del dispositivo se quedan).
create or replace function public.sync_wipe() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  delete from public.reminders where user_id = auth.uid();
  delete from public.push_schedule where user_id = auth.uid();
end $$;
revoke all on function public.sync_wipe() from public, anon;
grant execute on function public.sync_wipe() to authenticated;

-- Borrar la cuenta y todo lo suyo (las tablas caen en cascada).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
