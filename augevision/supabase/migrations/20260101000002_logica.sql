-- Augevisión · funciones y disparadores
-- Todas las funciones con privilegios fijan search_path = '' y cualifican sus objetos.

-- Identidad -------------------------------------------------------------------

-- La sesión del JWT debe seguir existiendo: cerrar o revocar una sesión corta el
-- acceso en el acto, sin esperar a que caduque el token.
create function privado.sesion_viva(max_edad interval default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (max_edad is null or s.created_at > now() - max_edad)
  )
$$;

-- Rol efectivo. Exige cuenta activa, MFA verificado (aal2) y sesión de menos de 12 h.
create function privado.rol() returns public.rol_personal
language sql stable security definer set search_path = '' as $$
  select p.rol from public.personal p
  where p.id = auth.uid() and p.activo
    and auth.jwt() ->> 'aal' = 'aal2'
    and privado.sesion_viva(interval '12 hours')
$$;

create function privado.es_personal() returns boolean
language sql stable security definer set search_path = '' as $$ select privado.rol() is not null $$;

create function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(privado.rol() = 'administrador', false) $$;

create function privado.mi_paciente() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.pacientes p where p.usuario_id = auth.uid() and p.bloqueado_en is null and privado.sesion_viva()
$$;

create function privado.atiende(p_paciente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_admin() or (privado.es_personal() and exists (
    select 1 from public.equipo_paciente e where e.paciente_id = p_paciente and e.personal_id = auth.uid()))
$$;

-- Auditoría -------------------------------------------------------------------
create function privado.anotar(
  p_categoria text, p_accion text, p_entidad text default null, p_entidad_id text default null,
  p_paciente uuid default null, p_detalle jsonb default '{}', p_actor uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid := coalesce(p_actor, auth.uid()); v_actor text;
begin
  select rol::text into v_actor from public.personal where id = v_id;
  if v_actor is null and exists (select 1 from public.pacientes where usuario_id = v_id) then v_actor := 'paciente'; end if;
  insert into public.auditoria (categoria, accion, entidad, entidad_id, paciente_id, actor_id, actor, detalle)
  values (p_categoria, p_accion, p_entidad, p_entidad_id, p_paciente, v_id, coalesce(v_actor, 'sistema'), p_detalle);
end $$;

create function privado.solo_insercion() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'La auditoría no se puede modificar' using errcode = '42501'; end $$;
create trigger auditoria_inmutable before update or delete on public.auditoria
  for each row execute function privado.solo_insercion();
create trigger auditoria_sin_vaciado before truncate on public.auditoria
  for each statement execute function privado.solo_insercion();

-- Registra qué columnas cambian, nunca su contenido: la auditoría no duplica datos clínicos.
create function privado.auditar() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_fila jsonb; v_cols jsonb := '[]'; v_paciente uuid;
begin
  v_fila := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.key order by n.key), '[]') into v_cols
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value and n.key not in ('actualizado_en', 'visto_en');
    if v_cols = '[]'::jsonb then return null; end if;
  end if;
  v_paciente := case when tg_table_name = 'pacientes' then v_fila ->> 'id' else v_fila ->> 'paciente_id' end;
  if tg_table_name = 'observaciones' then
    select t.paciente_id into v_paciente from public.tratamientos t where t.id = (v_fila ->> 'tratamiento_id')::uuid;
  end if;
  perform privado.anotar(
    case when tg_table_name in ('personal', 'equipo_paciente') then 'seguridad' else 'datos' end,
    case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'modificar' else 'eliminar' end,
    tg_table_name, coalesce(v_fila ->> 'id', v_fila ->> 'tratamiento_id', v_fila ->> 'personal_id'), v_paciente,
    jsonb_strip_nulls(jsonb_build_object(
      'columnas', nullif(v_cols, '[]'::jsonb),
      'estado', case when tg_op = 'UPDATE' and v_cols ? 'estado' then v_fila ->> 'estado' end,
      'rol', case when tg_table_name = 'personal' then v_fila ->> 'rol' end,
      'activo', case when tg_table_name = 'personal' then v_fila -> 'activo' end)));
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['personal','pacientes','consentimientos','equipo_paciente','categorias','videos',
    'tratamientos','observaciones','ejercicios','realizaciones','solicitudes_privacidad'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function privado.auditar()', t);
  end loop;
end $$;

-- Alta de pacientes -------------------------------------------------------------

-- Seis cifras aleatorias y una de control (Luhn): no revela cuántos pacientes hay
-- y permite detectar errores al teclearlo. No sirve como credencial.
create function privado.nuevo_numero() returns text language plpgsql volatile set search_path = '' as $$
declare v text; s int; d int; n text; b bytea;
begin
  loop
    b := extensions.gen_random_bytes(4);
    v := lpad((((get_byte(b,0)::bigint << 24) | (get_byte(b,1) << 16) | (get_byte(b,2) << 8) | get_byte(b,3)) % 1000000)::text, 6, '0');
    s := 0;
    for i in 1..6 loop
      d := substr(v, i, 1)::int;
      if i % 2 = 0 then d := d * 2; if d > 9 then d := d - 9; end if; end if;
      s := s + d;
    end loop;
    v := v || ((10 - s % 10) % 10)::text;
    n := 'AV-' || left(v, 4) || '-' || right(v, 3);
    exit when not exists (select 1 from public.pacientes where numero = n);
  end loop;
  return n;
end $$;

-- La ficha nace cuando el correo queda verificado. Los metadatos del registro los
-- controla el usuario: solo aportan nombre y consentimientos, nunca permisos.
create function privado.al_verificar_correo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); v_id uuid; v_version text;
begin
  if new.email_confirmed_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then return new; end if;
  -- Las altas del equipo no tienen ficha ni permisos hasta aceptar su invitación.
  if m ->> 'origen' = 'equipo' then return new; end if;
  insert into public.pacientes (usuario_id, numero, nombre, apellidos, correo)
  values (new.id, privado.nuevo_numero(),
    coalesce(nullif(left(btrim(m ->> 'nombre'), 80), ''), 'Sin nombre'),
    coalesce(nullif(left(btrim(m ->> 'apellidos'), 120), ''), 'Sin apellidos'), new.email)
  returning id into v_id;
  v_version := left(coalesce(m ->> 'version_privacidad', ''), 40);
  if v_version <> '' then
    insert into public.consentimientos (paciente_id, tipo, version, valor, aceptado_en) values
      (v_id, 'privacidad', v_version, null, new.created_at),
      (v_id, 'tratamiento_datos_salud', v_version, null, new.created_at),
      (v_id, 'declaracion_titular', v_version,
        case when m ->> 'titular' = 'representante' then 'representante' else 'adulto' end, new.created_at);
  end if;
  return new;
end $$;
create trigger al_verificar_correo after insert or update of email_confirmed_at on auth.users
  for each row execute function privado.al_verificar_correo();

create function privado.sincronizar_correo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pacientes set correo = new.email where usuario_id = new.id;
  update public.personal set correo = new.email where id = new.id;
  return new;
end $$;
create trigger sincronizar_correo after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function privado.sincronizar_correo();

-- Identificadores inmutables ----------------------------------------------------
create function privado.proteger_paciente() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id or new.numero <> old.numero or new.creado_en <> old.creado_en
     or (new.usuario_id is distinct from old.usuario_id and new.usuario_id is not null) then
    raise exception 'El identificador y el número de paciente no se pueden cambiar' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger proteger_paciente before update on public.pacientes for each row execute function privado.proteger_paciente();

create function privado.marcar_actualizacion() returns trigger language plpgsql set search_path = '' as $$
begin new.actualizado_en := now(); return new; end $$;
create trigger marcar before update on public.videos for each row execute function privado.marcar_actualizacion();
create trigger marcar before update on public.observaciones for each row execute function privado.marcar_actualizacion();

create function privado.proteger_tratamiento() returns trigger language plpgsql set search_path = '' as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if tg_op = 'INSERT' then
    new.pausas := '[]';
    if new.estado not in ('borrador', 'activo') then
      raise exception 'Un tratamiento empieza como borrador o activo' using errcode = '22023';
    end if;
    return new;
  end if;
  if new.paciente_id <> old.paciente_id or new.creado_por is distinct from old.creado_por then
    raise exception 'Un tratamiento no cambia de paciente ni de autor' using errcode = '42501';
  end if;
  if old.estado = 'finalizado' then
    raise exception 'El tratamiento está finalizado y ya no se modifica' using errcode = '22023';
  end if;
  if new.estado = 'borrador' and old.estado <> 'borrador' then
    raise exception 'Un tratamiento asignado no vuelve a borrador' using errcode = '22023';
  end if;
  new.pausas := old.pausas;
  if new.estado = 'pausado' and old.estado <> 'pausado' then
    new.pausas := old.pausas || jsonb_build_array(jsonb_build_object('desde', v_hoy, 'hasta', null));
  elsif old.estado = 'pausado' and new.estado <> 'pausado' then
    new.pausas := jsonb_set(old.pausas, '{-1,hasta}', to_jsonb(v_hoy));
  end if;
  if new.estado = 'finalizado' and (new.fecha_fin is null or new.fecha_fin > v_hoy) then
    new.fecha_fin := greatest(v_hoy, new.fecha_inicio);
  end if;
  new.actualizado_en := now();
  return new;
end $$;
create trigger proteger_tratamiento before insert or update on public.tratamientos
  for each row execute function privado.proteger_tratamiento();

create function privado.proteger_ejercicio() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tratamientos t where t.id = new.tratamiento_id and t.estado = 'finalizado') then
    raise exception 'El tratamiento está finalizado y ya no se modifica' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and (new.tratamiento_id <> old.tratamiento_id or new.paciente_id <> old.paciente_id) then
    raise exception 'Un ejercicio no cambia de tratamiento' using errcode = '42501';
  end if;
  if new.video_id is not null and (tg_op = 'INSERT' or new.video_id is distinct from old.video_id)
     and not exists (select 1 from public.videos v where v.id = new.video_id and v.estado = 'listo') then
    raise exception 'El vídeo no está disponible' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger proteger_ejercicio before insert or update on public.ejercicios
  for each row execute function privado.proteger_ejercicio();

-- El estado del vídeo solo lo cambia la función de validación del servidor.
create function privado.proteger_video() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and (new.estado <> old.estado or new.ruta <> old.ruta
     or new.tipo_mime <> old.tipo_mime or new.tamano_bytes <> old.tamano_bytes) then
    raise exception 'Los datos del archivo solo los fija el servidor' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger proteger_video before update on public.videos for each row execute function privado.proteger_video();

-- Avisos ------------------------------------------------------------------------
create function privado.encolar_aviso(p_paciente uuid, p_tipo public.tipo_aviso) returns void
language sql security definer set search_path = '' as $$
  insert into privado.avisos (paciente_id, tipo, enviar_desde)
  select p_paciente, p_tipo, now() + case when p_tipo = 'tratamiento_modificado' then interval '2 minutes' else interval '0' end
  -- Si ya hay un "tratamiento nuevo" sin enviar, el "modificado" sobra.
  where not exists (select 1 from privado.avisos a where a.paciente_id = p_paciente
                    and a.enviado_en is null and a.tipo = 'tratamiento_nuevo')
  on conflict do nothing
$$;

create function privado.avisar_tratamiento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estado = 'activo' and (tg_op = 'INSERT' or old.estado = 'borrador') then
    perform privado.encolar_aviso(new.paciente_id, 'tratamiento_nuevo');
  elsif tg_op = 'UPDATE' and new.estado <> 'borrador' and
    (new.titulo, new.indicaciones, new.estado, new.fecha_inicio, new.fecha_fin) is distinct from
    (old.titulo, old.indicaciones, old.estado, old.fecha_inicio, old.fecha_fin) then
    perform privado.encolar_aviso(new.paciente_id, 'tratamiento_modificado');
  end if;
  return null;
end $$;
create trigger avisar after insert or update on public.tratamientos for each row execute function privado.avisar_tratamiento();

create function privado.avisar_ejercicio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'orden') = (to_jsonb(old) - 'orden') then return null; end if;
  if exists (select 1 from public.tratamientos t where t.id = new.tratamiento_id and t.estado in ('activo', 'pausado')) then
    perform privado.encolar_aviso(new.paciente_id, 'tratamiento_modificado');
  end if;
  return null;
end $$;
create trigger avisar after insert or update on public.ejercicios for each row execute function privado.avisar_ejercicio();

-- Operaciones de paciente ---------------------------------------------------------

-- Idempotente: el móvil genera el id, así un reintento sin cobertura no duplica la sesión.
create function public.registrar_realizacion(p_ejercicio uuid, p_id uuid) returns public.realizaciones
language plpgsql security definer set search_path = '' as $$
declare v_pac uuid := privado.mi_paciente(); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  e public.ejercicios; r public.realizaciones;
begin
  if v_pac is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into r from public.realizaciones where id = p_id;
  if found then
    if r.paciente_id <> v_pac or r.ejercicio_id <> p_ejercicio then raise exception 'No autorizado' using errcode = '42501'; end if;
    return r;
  end if;
  -- El bloqueo de fila serializa dos dispositivos que terminen a la vez.
  select x.* into e from public.ejercicios x where x.id = p_ejercicio and x.paciente_id = v_pac and x.retirado_en is null for update;
  if not found then raise exception 'Ejercicio no disponible' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.tratamientos t where t.id = e.tratamiento_id and t.estado = 'activo'
      and t.fecha_inicio <= v_hoy and (t.fecha_fin is null or t.fecha_fin >= v_hoy)) then
    raise exception 'El tratamiento no está activo' using errcode = '22023';
  end if;
  if (select count(*) from public.realizaciones x where x.ejercicio_id = e.id and x.fecha = v_hoy) >= e.veces_dia then
    raise exception 'Ya has completado las sesiones de hoy' using errcode = '22023';
  end if;
  insert into public.realizaciones (id, ejercicio_id, paciente_id, fecha) values (p_id, e.id, v_pac, v_hoy) returning * into r;
  return r;
end $$;

create function public.registrar_dispositivo(p_token text, p_plataforma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if privado.mi_paciente() is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- Un móvil compartido solo recibe avisos de la última cuenta que inició sesión.
  insert into public.dispositivos (usuario_id, token, plataforma) values (auth.uid(), p_token, p_plataforma)
  on conflict (token) do update set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma, visto_en = now();
end $$;

-- Operaciones del personal ----------------------------------------------------------
create function public.mi_perfil_personal() returns table (id uuid, nombre text, apellidos text, correo text, rol public.rol_personal)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nombre, p.apellidos, p.correo, p.rol from public.personal p where p.id = auth.uid() and privado.es_personal()
$$;

-- Paso previo al MFA: dice solo si la cuenta pertenece al equipo, sin dar acceso a nada.
create function public.pertenezco_al_equipo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.personal p where p.id = auth.uid() and p.activo)
$$;

create function public.atender_paciente(p_paciente uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_personal() then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into public.equipo_paciente (paciente_id, personal_id) values (p_paciente, auth.uid()) on conflict do nothing;
end $$;

create function public.dejar_de_atender(p_paciente uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_personal() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.equipo_paciente where paciente_id = p_paciente and personal_id = auth.uid();
end $$;

-- La consulta de una ficha también se audita, no solo los cambios.
create function public.anotar_consulta_ficha(p_paciente uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.atiende(p_paciente) then raise exception 'No autorizado' using errcode = '42501'; end if;
  perform privado.anotar('acceso', 'consultar', 'pacientes', p_paciente::text, p_paciente);
end $$;

-- Guarda tratamiento y ejercicios en una sola transacción. Se ejecuta con los
-- permisos de quien llama: las políticas RLS siguen decidiendo.
create function public.guardar_tratamiento(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_pac uuid := (p ->> 'paciente_id')::uuid; x jsonb; v_ej uuid; v_vistos uuid[] := '{}'; i int := 0;
begin
  if jsonb_typeof(p -> 'ejercicios') is distinct from 'array' or jsonb_array_length(p -> 'ejercicios') not between 1 and 30 then
    raise exception 'El tratamiento necesita entre 1 y 30 ejercicios' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.tratamientos (paciente_id, titulo, indicaciones, estado, fecha_inicio, fecha_fin)
    values (v_pac, p ->> 'titulo', coalesce(p ->> 'indicaciones', ''), 'borrador', (p ->> 'fecha_inicio')::date, nullif(p ->> 'fecha_fin', '')::date)
    returning id into v_id;
  else
    update public.tratamientos set titulo = p ->> 'titulo', indicaciones = coalesce(p ->> 'indicaciones', ''),
      fecha_inicio = (p ->> 'fecha_inicio')::date, fecha_fin = nullif(p ->> 'fecha_fin', '')::date
    where id = v_id and paciente_id = v_pac;
    if not found then raise exception 'No autorizado' using errcode = '42501'; end if;
  end if;

  for x in select * from jsonb_array_elements(p -> 'ejercicios') loop
    i := i + 1;
    v_ej := nullif(x ->> 'id', '')::uuid;
    if v_ej is null then
      insert into public.ejercicios (tratamiento_id, paciente_id, video_id, titulo, descripcion, instrucciones, indicaciones,
        duracion_min, repeticiones, dias_semana, veces_dia, orden)
      values (v_id, v_pac, nullif(x ->> 'video_id', '')::uuid, x ->> 'titulo', coalesce(x ->> 'descripcion', ''),
        coalesce(x ->> 'instrucciones', ''), coalesce(x ->> 'indicaciones', ''), (x ->> 'duracion_min')::smallint, (x ->> 'repeticiones')::smallint,
        (select array_agg(distinct d::smallint order by d::smallint) from jsonb_array_elements_text(x -> 'dias_semana') d),
        (x ->> 'veces_dia')::smallint, i)
      returning id into v_ej;
    else
      update public.ejercicios set video_id = nullif(x ->> 'video_id', '')::uuid, titulo = x ->> 'titulo',
        descripcion = coalesce(x ->> 'descripcion', ''), instrucciones = coalesce(x ->> 'instrucciones', ''),
        indicaciones = coalesce(x ->> 'indicaciones', ''), duracion_min = (x ->> 'duracion_min')::smallint,
        repeticiones = (x ->> 'repeticiones')::smallint,
        dias_semana = (select array_agg(distinct d::smallint order by d::smallint) from jsonb_array_elements_text(x -> 'dias_semana') d),
        veces_dia = (x ->> 'veces_dia')::smallint, orden = i
      where id = v_ej and tratamiento_id = v_id and retirado_en is null;
      if not found then raise exception 'Ejercicio no encontrado' using errcode = 'P0002'; end if;
    end if;
    v_vistos := v_vistos || v_ej;
  end loop;
  -- Los que ya no están se retiran, no se borran: conservan su historial.
  update public.ejercicios set retirado_en = now() where tratamiento_id = v_id and retirado_en is null and id <> all (v_vistos);

  if coalesce(p ->> 'observaciones', '') <> '' then
    insert into public.observaciones (tratamiento_id, texto) values (v_id, p ->> 'observaciones')
    on conflict (tratamiento_id) do update set texto = excluded.texto, actualizado_por = auth.uid()
      where public.observaciones.texto <> excluded.texto;
  else
    delete from public.observaciones where tratamiento_id = v_id;
  end if;
  if coalesce((p ->> 'asignar')::boolean, false) then
    update public.tratamientos set estado = 'activo' where id = v_id and estado = 'borrador';
  end if;
  return v_id;
end $$;

-- Administración del equipo -----------------------------------------------------------
create function public.crear_invitacion(p_correo text, p_rol public.rol_personal) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex'); v_correo text := lower(btrim(p_correo));
begin
  -- Sin JWT solo puede llamarla el dueño de la base de datos (alta del primer administrador).
  if auth.uid() is not null and not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo no válido' using errcode = '22023'; end if;
  if exists (select 1 from public.personal where correo = v_correo and activo) then raise exception 'Esa persona ya forma parte del equipo' using errcode = '22023'; end if;
  update privado.invitaciones set anulada_en = now() where correo = v_correo and usada_en is null and anulada_en is null;
  insert into privado.invitaciones (correo, rol, huella_token, creada_por)
  values (v_correo, p_rol, extensions.digest(v_token, 'sha256'), auth.uid());
  perform privado.anotar('seguridad', 'invitar', 'personal', null, null, jsonb_build_object('rol', p_rol));
  return v_token;
end $$;

create function public.listar_invitaciones() returns table (id uuid, correo text, rol public.rol_personal, creada_en timestamptz, caduca_en timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.correo, i.rol, i.creada_en, i.caduca_en from privado.invitaciones i
  where privado.es_admin() and i.usada_en is null and i.anulada_en is null and i.caduca_en > now() order by i.creada_en desc
$$;

create function public.anular_invitacion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update privado.invitaciones set anulada_en = now() where id = p_id and usada_en is null;
  perform privado.anotar('seguridad', 'anular_invitacion', 'personal', p_id::text);
end $$;

-- Se necesitan tres cosas a la vez: el token secreto, el correo invitado ya
-- verificado y una sesión con MFA. Ninguna por separado concede permisos.
create function public.aceptar_invitacion(p_token text) returns public.rol_personal
language plpgsql security definer set search_path = '' as $$
declare u auth.users; i privado.invitaciones;
begin
  if auth.uid() is null or auth.jwt() ->> 'aal' <> 'aal2' or not privado.sesion_viva() then
    raise exception 'Verifica primero el segundo factor' using errcode = '42501';
  end if;
  select * into u from auth.users where id = auth.uid();
  select * into i from privado.invitaciones
  where huella_token = extensions.digest(p_token, 'sha256') and usada_en is null and anulada_en is null and caduca_en > now() for update;
  if not found or i.correo <> lower(u.email) or u.email_confirmed_at is null then
    raise exception 'La invitación no es válida o ha caducado' using errcode = '42501';
  end if;
  if exists (select 1 from public.pacientes where usuario_id = u.id) then
    raise exception 'Esta cuenta ya es de paciente; usa otro correo para el equipo' using errcode = '22023';
  end if;
  insert into public.personal (id, nombre, apellidos, correo, rol)
  values (u.id, coalesce(nullif(left(btrim(u.raw_user_meta_data ->> 'nombre'), 80), ''), 'Sin nombre'),
    coalesce(nullif(left(btrim(u.raw_user_meta_data ->> 'apellidos'), 120), ''), 'Sin apellidos'), lower(u.email), i.rol)
  on conflict (id) do update set activo = true, rol = excluded.rol;
  update privado.invitaciones set usada_en = now() where id = i.id;
  return i.rol;
end $$;

create function public.cambiar_acceso(p_id uuid, p_rol public.rol_personal, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_id = auth.uid() then raise exception 'No puedes cambiar tu propio acceso' using errcode = '22023'; end if;
  -- Serializa cambios simultáneos para que nunca falte un administrador activo.
  perform 1 from public.personal where rol = 'administrador' order by id for update;
  update public.personal set rol = p_rol, activo = p_activo where id = p_id;
  if not found then raise exception 'No existe' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.personal where rol = 'administrador' and activo) then
    raise exception 'Debe quedar al menos un administrador activo' using errcode = '22023';
  end if;
  if not p_activo then delete from auth.sessions where user_id = p_id; end if;
end $$;

create function public.revocar_sesiones(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from public.personal where id = p_id union all select 1 from public.pacientes where usuario_id = p_id) then
    raise exception 'No existe' using errcode = 'P0002'; end if;
  delete from auth.sessions where user_id = p_id;
  perform privado.anotar('seguridad', 'revocar_sesiones', 'personal', p_id::text);
end $$;

create function public.resolver_solicitud(p_id uuid, p_estado public.estado_solicitud, p_respuesta text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.solicitudes_privacidad set estado = p_estado, respuesta = nullif(btrim(p_respuesta), ''),
    resuelta_en = case when p_estado in ('resuelta', 'denegada') then now() end, resuelta_por = auth.uid()
  where id = p_id and estado in ('recibida', 'en_curso');
  if not found then raise exception 'La solicitud ya está cerrada' using errcode = '22023'; end if;
end $$;

-- Cierra la cuenta. Si hubo tratamientos, la ficha queda bloqueada (solo administración)
-- durante el plazo legal de conservación; si no los hubo, se borra por completo.
create function public.cerrar_cuenta_paciente(p_paciente uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_res text;
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select usuario_id into v_uid from public.pacientes where id = p_paciente for update;
  if not found then raise exception 'No existe' using errcode = 'P0002'; end if;
  if exists (select 1 from public.tratamientos where paciente_id = p_paciente and estado <> 'borrador') then
    update public.tratamientos set estado = 'finalizado' where paciente_id = p_paciente and estado in ('activo', 'pausado');
    update public.pacientes set bloqueado_en = now(), notificaciones = false where id = p_paciente;
    delete from public.equipo_paciente where paciente_id = p_paciente;
    v_res := 'bloqueada';
  else
    delete from public.tratamientos where paciente_id = p_paciente;
    delete from public.pacientes where id = p_paciente;
    v_res := 'eliminada';
  end if;
  delete from auth.users where id = v_uid;
  perform privado.anotar('seguridad', 'cerrar_cuenta', 'pacientes', p_paciente::text, p_paciente, jsonb_build_object('resultado', v_res));
  return v_res;
end $$;

-- Servicio (solo service_role) ----------------------------------------------------------
create function public.reservar_avisos(p_limite int default 100)
returns table (id bigint, tipo public.tipo_aviso, tokens text[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with lote as (
    select a.id from privado.avisos a
    where a.enviado_en is null and a.intentos < 5 and a.enviar_desde <= now()
      and (a.reservado_en is null or a.reservado_en < now() - interval '5 minutes')
    order by a.id limit least(p_limite, 100) for update skip locked
  ), r as (
    update privado.avisos a set reservado_en = now(), intentos = a.intentos + 1 from lote where a.id = lote.id returning a.*
  )
  select r.id, r.tipo, coalesce((select array_agg(d.token) from public.pacientes p join public.dispositivos d on d.usuario_id = p.usuario_id
    where p.id = r.paciente_id and p.notificaciones), '{}') from r;
end $$;

create function public.cerrar_avisos(p_ids bigint[], p_tokens_invalidos text[] default '{}') returns void
language sql security definer set search_path = '' as $$
  update privado.avisos set enviado_en = now() where id = any (p_ids);
  delete from public.dispositivos where token = any (p_tokens_invalidos);
$$;

-- Bloqueo progresivo de acceso: 5 fallos en 15 minutos bloquean la cuenta 15 minutos.
create function privado.controlar_intento(p_clave text, p_valido boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare i privado.intentos;
begin
  insert into privado.intentos (clave) values (p_clave) on conflict (clave) do update set clave = excluded.clave returning * into i;
  if i.bloqueado_hasta > now() then return false; end if;
  if p_valido then delete from privado.intentos where clave = p_clave; return true; end if;
  update privado.intentos set
    fallos = case when desde < now() - interval '15 minutes' then 1 else fallos + 1 end,
    desde = case when desde < now() - interval '15 minutes' then now() else desde end,
    bloqueado_hasta = null
  where clave = p_clave returning * into i;
  if i.fallos >= 5 then
    update privado.intentos set bloqueado_hasta = now() + interval '15 minutes', fallos = 0, desde = now() where clave = p_clave;
  end if;
  return true;
end $$;

create function public.hook_intento_clave(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (event ->> 'user_id')::uuid; v_ok boolean := (event ->> 'valid')::boolean;
begin
  if not privado.controlar_intento('clave:' || v_uid, v_ok) then
    perform privado.anotar('seguridad', 'acceso_bloqueado', 'cuenta', v_uid::text, null, '{}', v_uid);
    -- El mismo texto que da Auth cuando la cuenta no existe: un mensaje propio delataría qué correos están registrados.
    return '{"decision":"reject","message":"Invalid login credentials","should_logout_user":false}';
  end if;
  if not v_ok then perform privado.anotar('seguridad', 'clave_incorrecta', 'cuenta', v_uid::text, null, '{}', v_uid); end if;
  return '{"decision":"continue"}';
end $$;

create function public.hook_intento_mfa(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (event ->> 'user_id')::uuid; v_ok boolean := (event ->> 'valid')::boolean;
begin
  if not privado.controlar_intento('mfa:' || v_uid, v_ok) then
    perform privado.anotar('seguridad', 'mfa_bloqueado', 'cuenta', v_uid::text, null, '{}', v_uid);
    return '{"decision":"reject","message":"Demasiados intentos. Espera 15 minutos."}';
  end if;
  perform privado.anotar('seguridad', case when v_ok then 'mfa_correcto' else 'mfa_incorrecto' end, 'cuenta', v_uid::text, null, '{}', v_uid);
  return '{"decision":"continue"}';
end $$;

-- Conservación limitada: la ejecuta una tarea programada diaria.
create function privado.mantenimiento() returns void language sql security definer set search_path = '' as $$
  delete from public.dispositivos where visto_en < now() - interval '180 days';
  delete from privado.avisos where creado_en < now() - interval '30 days';
  delete from privado.intentos where desde < now() - interval '1 day' and (bloqueado_hasta is null or bloqueado_hasta < now());
  delete from privado.invitaciones where creada_en < now() - interval '90 days' and usada_en is null;
$$;
