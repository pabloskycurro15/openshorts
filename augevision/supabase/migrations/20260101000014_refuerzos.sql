-- Refuerzos salidos de atacar una copia local. Cada uno tiene su prueba en supabase/tests/ataques.test.mjs.

-- Tope de peticiones que escriben, por cuenta y minuto. PostgREST la llama antes de cada petición.
-- Las lecturas van en transacciones de solo lectura, donde la base de datos no puede apuntar nada: no cuentan.
-- Una fila por cuenta, así que no crece ni hay que limpiarla. `unlogged`: si el servidor cae, se empieza de cero.
create unlogged table privado.ritmo (usuario_id uuid primary key, minuto timestamptz not null, n int not null) with (fillfactor = 70);
alter table privado.ritmo enable row level security;
revoke all on privado.ritmo from public, anon, authenticated;

create function privado.guardia() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_n int;
begin
  if current_setting('transaction_read_only') = 'on' then return; end if;
  v_uid := auth.uid();
  if v_uid is null then return; end if;
  insert into privado.ritmo as r (usuario_id, minuto, n) values (v_uid, date_trunc('minute', now()), 1)
  on conflict (usuario_id) do update set minuto = excluded.minuto, n = case when r.minuto = excluded.minuto then r.n + 1 else 1 end
  returning n into v_n;
  if v_n > 120 then
    raise sqlstate 'PGRST' using message = '{"code":"limite","message":"Demasiadas peticiones seguidas. Espera un minuto."}',
      detail = '{"status":429,"headers":{"Retry-After":"60"}}';
  end if;
end $$;
-- Sin cuenta no hay nada que usar en la API: `anon` tampoco entra aquí y su petición acaba antes.
revoke execute on function privado.guardia() from public, anon;
grant usage on schema privado to service_role;
grant execute on function privado.guardia() to authenticated, service_role;
do $$ begin
  alter role authenticator set pgrst.db_pre_request = 'privado.guardia';
  notify pgrst, 'reload config';
exception when insufficient_privilege then raise notice 'Sin permiso para activar el tope de peticiones en PostgREST';
end $$;

-- Una cuenta suspendida o borrada desde el panel de Supabase pierde el acceso en ese momento, no cuando caduca su sesión.
create or replace function privado.sesion_viva(max_edad interval default null) returns boolean
language plpgsql stable security definer set search_path = '' as $$ begin return exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (max_edad is null or s.created_at > now() - max_edad)
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  ); end $$;

-- Nadie abre una cuenta de paciente sin aceptar la privacidad ni decir de quién es, aunque no use la app.
create function privado.exigir_consentimiento() returns trigger
language plpgsql set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
  if m ->> 'origen' is distinct from 'equipo' and (coalesce(btrim(m ->> 'version_privacidad'), '') = '' or coalesce(m ->> 'titular', '') not in ('adulto', 'representante')) then
    raise exception 'Falta el consentimiento' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function privado.exigir_consentimiento() from public, anon, authenticated;
create trigger exigir_consentimiento before insert on auth.users for each row execute function privado.exigir_consentimiento();

-- Quién y cuándo lo pone el servidor. Sin sesión (copias de seguridad, tareas del dueño) se respeta lo que venga.
create function privado.firmar_autor() returns trigger
language plpgsql set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return new; end if;
  if tg_table_name = 'observaciones' then new.actualizado_por := v_uid; new.actualizado_en := now();
  elsif tg_table_name = 'tratamientos' then
    if tg_op = 'INSERT' then new.creado_por := v_uid; new.creado_en := now(); else new.creado_en := old.creado_en; end if;
  elsif tg_op = 'INSERT' then new.desde := (now() at time zone 'Europe/Madrid')::date; new.retirado_en := null;
  else -- Ejercicios: de estas dos fechas sale el cumplimiento del paciente.
    new.desde := old.desde;
    new.retirado_en := case when old.retirado_en is not null then old.retirado_en when new.retirado_en is not null then now() end;
  end if;
  return new;
end $$;
revoke execute on function privado.firmar_autor() from public, anon, authenticated;
create trigger firmar before insert or update on public.observaciones for each row execute function privado.firmar_autor();
create trigger firmar before insert or update on public.tratamientos for each row execute function privado.firmar_autor();
create trigger firmar before insert or update on public.ejercicios for each row execute function privado.firmar_autor();

-- Un vídeo de la biblioteca solo se borra quitándolo antes de ella, y eso no se puede mientras un ejercicio lo use.
alter policy videos_borrar on storage.objects using (bucket_id = 'videos' and (select privado.es_personal())
  and not exists (select 1 from public.videos v where v.ruta = name and v.estado <> 'rechazado'));

-- Topes diarios por persona en lo que un paciente puede crear. El índice de «una pendiente» no frenaba pedir y anular en bucle.
create function privado.tope_diario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if auth.uid() is null then return new; end if;
  perform 1 from public.pacientes where id = new.paciente_id for update;
  if tg_table_name = 'solicitudes_cita' then
    select count(*) into v_n from public.solicitudes_cita where paciente_id = new.paciente_id and creada_en > now() - interval '1 day';
  else
    select count(*) into v_n from public.solicitudes_privacidad where paciente_id = new.paciente_id and creada_en > now() - interval '1 day';
  end if;
  if v_n >= 5 then raise exception 'Has enviado muchas peticiones hoy. Vuelve a intentarlo mañana o llama a la clínica.' using errcode = '22023'; end if;
  return new;
end $$;
revoke execute on function privado.tope_diario() from public, anon, authenticated;
create trigger tope before insert on public.solicitudes_cita for each row execute function privado.tope_diario();
create trigger tope before insert on public.solicitudes_privacidad for each row execute function privado.tope_diario();
create index solicitudes_cita_paciente_idx on public.solicitudes_cita (paciente_id, creada_en);

create or replace function public.registrar_dispositivo(p_token text, p_plataforma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if privado.mis_pacientes() = '{}' then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- Un móvil compartido solo recibe avisos de la última cuenta que inició sesión.
  insert into public.dispositivos (usuario_id, token, plataforma) values (auth.uid(), p_token, p_plataforma)
  on conflict (token) do update set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma, visto_en = now();
  -- Como mucho 10 móviles por cuenta: salen los que llevan más tiempo sin usarse.
  delete from public.dispositivos where id in (select d.id from public.dispositivos d where d.usuario_id = auth.uid() order by d.visto_en desc, d.token = p_token desc offset 10);
end $$;

-- Las tablas internas ya no tenían permisos para nadie. Con esto hacen falta dos descuidos, no uno, para abrirlas.
alter table privado.avisos enable row level security;
alter table privado.intentos enable row level security;
alter table privado.invitaciones enable row level security;
