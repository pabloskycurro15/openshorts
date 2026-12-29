-- Varias personas en una misma cuenta, premios de Auge y hora del recordatorio diario.

-- Varias personas por cuenta ----------------------------------------------------------------
-- Una cuenta puede llevar varias fichas: la suya y las de quien tenga a su cargo. Cada ficha sigue siendo un paciente aparte.
alter table public.pacientes drop constraint pacientes_usuario_id_key;
create index pacientes_usuario_idx on public.pacientes (usuario_id);

-- Las fichas abiertas de quien llama. Sustituye a mi_paciente(), que suponía una sola.
create function privado.mis_pacientes() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when privado.sesion_viva()
    then array(select p.id from public.pacientes p where p.usuario_id = auth.uid() and p.bloqueado_en is null order by p.creado_en, p.id)
    else '{}'::uuid[] end
$$;
revoke execute on function privado.mis_pacientes() from public, anon;
grant execute on function privado.mis_pacientes() to authenticated;

alter policy paciente_se_lee on public.pacientes using (id = any ((select privado.mis_pacientes())::uuid[]));
alter policy paciente_se_edita on public.pacientes
  using (id = any ((select privado.mis_pacientes())::uuid[])) with check (id = any ((select privado.mis_pacientes())::uuid[]));
alter policy consentimientos_lee on public.consentimientos
  using (paciente_id = any ((select privado.mis_pacientes())::uuid[]) or (select privado.es_admin()));
alter policy tratamientos_paciente on public.tratamientos
  using (paciente_id = any ((select privado.mis_pacientes())::uuid[]) and estado <> 'borrador');
alter policy ejercicios_paciente on public.ejercicios
  using (paciente_id = any ((select privado.mis_pacientes())::uuid[])
    and exists (select 1 from public.tratamientos t where t.id = tratamiento_id and t.estado <> 'borrador'));
alter policy realizaciones_paciente on public.realizaciones using (paciente_id = any ((select privado.mis_pacientes())::uuid[]));
alter policy solicitudes_lee on public.solicitudes_privacidad
  using (paciente_id = any ((select privado.mis_pacientes())::uuid[]) or (select privado.es_admin()));
alter policy solicitudes_crea on public.solicitudes_privacidad with check (paciente_id = any ((select privado.mis_pacientes())::uuid[]));
alter policy contenidos_lee on public.contenidos
  using ((select privado.es_personal()) or (publicado and (select cardinality(privado.mis_pacientes())) > 0));
alter policy clinica_lee on public.clinica using ((select privado.es_personal()) or (select cardinality(privado.mis_pacientes())) > 0);
alter policy cuestionarios_paciente on public.cuestionarios using (paciente_id = any ((select privado.mis_pacientes())::uuid[]));
alter policy citas_lee on public.solicitudes_cita
  using (paciente_id = any ((select privado.mis_pacientes())::uuid[]) or (select privado.es_personal()));
alter policy citas_pide on public.solicitudes_cita with check (paciente_id = any ((select privado.mis_pacientes())::uuid[]));

create or replace function privado.mis_videos() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.video_id from public.ejercicios e
  join public.tratamientos t on t.id = e.tratamiento_id
  where e.paciente_id = any (privado.mis_pacientes()) and e.retirado_en is null and t.estado = 'activo' and e.video_id is not null
$$;

create or replace function public.registrar_realizacion(p_ejercicio uuid, p_id uuid) returns public.realizaciones
language plpgsql security definer set search_path = '' as $$
declare v_mias uuid[] := privado.mis_pacientes(); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  e public.ejercicios; r public.realizaciones;
begin
  if v_mias = '{}' then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into r from public.realizaciones where id = p_id;
  if found then
    if r.paciente_id <> all (v_mias) or r.ejercicio_id <> p_ejercicio then raise exception 'No autorizado' using errcode = '42501'; end if;
    return r;
  end if;
  -- El bloqueo de fila serializa dos dispositivos que terminen a la vez.
  select x.* into e from public.ejercicios x where x.id = p_ejercicio and x.paciente_id = any (v_mias) and x.retirado_en is null for update;
  if not found then raise exception 'Ejercicio no disponible' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.tratamientos t where t.id = e.tratamiento_id and t.estado = 'activo'
      and t.fecha_inicio <= v_hoy and (t.fecha_fin is null or t.fecha_fin >= v_hoy)) then
    raise exception 'El tratamiento no está activo' using errcode = '22023';
  end if;
  if (select count(*) from public.realizaciones x where x.ejercicio_id = e.id and x.fecha = v_hoy) >= e.veces_dia then
    raise exception 'Ya has completado las sesiones de hoy' using errcode = '22023';
  end if;
  insert into public.realizaciones (id, ejercicio_id, paciente_id, fecha) values (p_id, e.id, e.paciente_id, v_hoy) returning * into r;
  return r;
end $$;

create or replace function public.registrar_dispositivo(p_token text, p_plataforma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if privado.mis_pacientes() = '{}' then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- Un móvil compartido solo recibe avisos de la última cuenta que inició sesión.
  insert into public.dispositivos (usuario_id, token, plataforma) values (auth.uid(), p_token, p_plataforma)
  on conflict (token) do update set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma, visto_en = now();
end $$;

-- Con `p_paciente`, la familia responde por esa persona y el equipo por quien atiende. Sin él, solo vale para cuentas de una persona.
create or replace function public.registrar_cuestionario(p_contenido uuid, p_marcados text[], p_paciente uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_c public.contenidos; v_mias uuid[] := privado.mis_pacientes(); v_paciente uuid; v_equipo boolean; v_lineas text[]; v_id uuid;
begin
  if p_paciente is null and cardinality(v_mias) > 1 then raise exception 'Elige de quién es el cuestionario' using errcode = '22023'; end if;
  v_paciente := coalesce(p_paciente, v_mias[1]);
  v_equipo := v_paciente <> all (v_mias);
  if v_paciente is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v_equipo then
    if not privado.atiende(v_paciente) or not exists (select 1 from public.pacientes where id = v_paciente and bloqueado_en is null) then
      raise exception 'No autorizado' using errcode = '42501';
    end if;
  else
    -- Un envío a la vez por paciente: el límite diario no se salta con peticiones simultáneas.
    perform 1 from public.pacientes where id = v_paciente for update;
    if (select count(*) from public.cuestionarios where paciente_id = v_paciente and origen = 'paciente' and creado_en > now() - interval '1 day') >= 12 then
      raise exception 'Has enviado muchos cuestionarios hoy. Vuelve a intentarlo mañana.' using errcode = '22023';
    end if;
  end if;
  select * into v_c from public.contenidos where id = p_contenido and seccion = 'cuestionarios' and (publicado or v_equipo);
  if not found then raise exception 'Este cuestionario ya no está disponible' using errcode = 'P0002'; end if;
  select array_agg(btrim(substr(l, 3))) into v_lineas from regexp_split_to_table(v_c.cuerpo, '\r?\n') l where l like '- %';
  if p_marcados is null or array_position(p_marcados, null) is not null or not (p_marcados <@ coalesce(v_lineas, '{}'))
    or cardinality(p_marcados) <> (select count(distinct m) from unnest(p_marcados) m) then
    raise exception 'El cuestionario ha cambiado. Vuelve a abrirlo.' using errcode = '22023';
  end if;
  insert into public.cuestionarios (paciente_id, contenido_id, titulo, marcados, total, origen, creado_por)
  values (v_paciente, v_c.id, v_c.titulo, p_marcados, cardinality(v_lineas), case when v_equipo then 'equipo' else 'paciente' end, case when v_equipo then auth.uid() end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.anular_cita(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.solicitudes_cita set estado = 'anulada', resuelta_en = now()
  where id = p_id and paciente_id = any (privado.mis_pacientes()) and estado = 'pendiente';
  if not found then raise exception 'Esta petición ya está respondida' using errcode = 'P0002'; end if;
end $$;

-- Ya no la usa nadie. Se quita para que nada nuevo vuelva a suponer una sola ficha por cuenta.
drop function privado.mi_paciente();

-- Altas y cierres de la misma cuenta, de uno en uno: si no, dos cierres a la vez podrían dejar una cuenta sin fichas
-- o un alta colgando de una cuenta que se está borrando.
create function privado.turno_cuenta(p_usuario uuid) returns void
language sql volatile set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('cuenta:' || p_usuario::text, 0)) $$;
revoke execute on function privado.turno_cuenta(uuid) from public, anon, authenticated;

-- Hasta ahora solo daba números el servidor de cuentas. Desde la API, un UPDATE sin WHERE se rechaza.
create or replace function privado.nuevo_numero() returns text language plpgsql volatile set search_path = '' as $$
declare n text;
begin
  update privado.contador_pacientes set ultimo = ultimo + 1 where unico returning ultimo::text into strict n;
  return 'AV-' || lpad(n, greatest(4, length(n)), '0');
end $$;

-- Da de alta a alguien a cargo de quien llama. Solo desde una cuenta de paciente ya verificada; nunca desde una del equipo.
create function public.anadir_persona(p_nombre text, p_apellidos text, p_version text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_mias uuid[]; v_id uuid;
begin
  perform privado.turno_cuenta(auth.uid());
  v_mias := privado.mis_pacientes();
  if v_mias = '{}' then raise exception 'No autorizado' using errcode = '42501'; end if;
  if cardinality(v_mias) >= 6 then raise exception 'Una cuenta admite 6 personas como máximo. Habla con la clínica.' using errcode = '22023'; end if;
  if coalesce(btrim(p_version), '') = '' then raise exception 'Falta el consentimiento' using errcode = '22023'; end if;
  insert into public.pacientes (usuario_id, numero, nombre, apellidos, correo)
  select auth.uid(), privado.nuevo_numero(), btrim(p_nombre), btrim(p_apellidos), p.correo from public.pacientes p where p.id = v_mias[1]
  returning id into v_id;
  insert into public.consentimientos (paciente_id, tipo, version, valor) values
    (v_id, 'privacidad', left(btrim(p_version), 40), null), (v_id, 'tratamiento_datos_salud', left(btrim(p_version), 40), null),
    (v_id, 'declaracion_titular', left(btrim(p_version), 40), 'representante');
  return v_id;
end $$;

-- Igual que antes, pero la cuenta solo se borra con su última ficha: cerrar la de un hermano no deja fuera a los demás.
create or replace function public.cerrar_cuenta_paciente(p_paciente uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_res text;
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select usuario_id into v_uid from public.pacientes where id = p_paciente;
  if v_uid is not null then perform privado.turno_cuenta(v_uid); end if;
  perform 1 from public.pacientes where id = p_paciente for update;
  if not found then raise exception 'No existe' using errcode = 'P0002'; end if;
  if exists (select 1 from public.tratamientos where paciente_id = p_paciente and estado <> 'borrador')
    or exists (select 1 from public.cuestionarios where paciente_id = p_paciente) then
    update public.tratamientos set estado = 'finalizado' where paciente_id = p_paciente and estado in ('activo', 'pausado');
    update public.solicitudes_cita set estado = 'anulada', resuelta_en = now() where paciente_id = p_paciente and estado = 'pendiente';
    update public.pacientes set bloqueado_en = now(), notificaciones = false, recordatorio = null, usuario_id = null where id = p_paciente;
    delete from public.equipo_paciente where paciente_id = p_paciente;
    v_res := 'bloqueada';
  else
    delete from public.tratamientos where paciente_id = p_paciente;
    delete from public.pacientes where id = p_paciente;
    v_res := 'eliminada';
  end if;
  if v_uid is not null and not exists (select 1 from public.pacientes where usuario_id = v_uid) then delete from auth.users where id = v_uid; end if;
  perform privado.anotar('seguridad', 'cerrar_cuenta', 'pacientes', p_paciente::text, p_paciente, jsonb_build_object('resultado', v_res));
  return v_res;
end $$;

-- Recordatorio diario -------------------------------------------------------------------------
-- Solo se guarda la hora. El aviso lo programa el propio móvil, sin pasar por ningún servidor.
alter table public.pacientes add column recordatorio time check (extract(second from recordatorio) = 0);
grant update (recordatorio) on public.pacientes to authenticated;

-- Premios de Auge ------------------------------------------------------------------------------
-- La misma lista está en packages/core/src/premios.ts; una prueba compara ambas.
create table privado.premios (id text primary key, tipo text not null check (tipo in ('accesorio', 'color')), dias int not null check (dias > 0));
insert into privado.premios (id, tipo, dias) values
  ('gorra', 'accesorio', 2), ('mar', 'color', 4), ('pajarita', 'accesorio', 6), ('gafas', 'accesorio', 8), ('frambuesa', 'color', 10), ('fiesta', 'accesorio', 13),
  ('auriculares', 'accesorio', 16), ('noche', 'color', 20), ('mago', 'accesorio', 25), ('arcoiris', 'color', 30), ('corona', 'accesorio', 40), ('astronauta', 'accesorio', 60);
alter table privado.premios enable row level security;
revoke all on privado.premios from public, anon, authenticated;

-- Lo que lleva puesto. No se puede escribir a mano: solo con elegir_premio().
alter table public.pacientes add column auge_accesorio text, add column auge_color text;

-- Días con todo hecho desde el principio. Misma cuenta que `diasCompletos(dias(…))` de packages/core; una prueba compara ambas.
-- Solo mira los días en que se hizo algo, así que no depende de cuánto dure el tratamiento. Interna: no comprueba permisos.
create function privado.dias_completos(p_paciente uuid) returns int
language sql stable security definer set search_path = '' as $$
  with hechas as (select r.fecha f, count(*)::int n from public.realizaciones r where r.paciente_id = p_paciente group by 1)
  select count(*)::int from hechas h cross join lateral (
    select sum(e.veces_dia)::int n from public.ejercicios e join public.tratamientos t on t.id = e.tratamiento_id
    where e.paciente_id = p_paciente and t.estado <> 'borrador' and h.f >= t.fecha_inicio and h.f >= e.desde and (t.fecha_fin is null or h.f <= t.fecha_fin)
      and extract(isodow from h.f)::int = any (e.dias_semana)
      and (e.retirado_en is null or h.f < (e.retirado_en at time zone 'Europe/Madrid')::date)
      and not exists (select 1 from jsonb_array_elements(t.pausas) x
        where h.f >= (x ->> 'desde')::date and (x ->> 'hasta' is null or h.f < (x ->> 'hasta')::date))) p
  where h.n >= p.n
$$;
revoke execute on function privado.dias_completos(uuid) from public, anon, authenticated;

create function public.dias_completos(p_paciente uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_paciente is null or p_paciente <> all (privado.mis_pacientes()) then raise exception 'No autorizado' using errcode = '42501'; end if;
  return privado.dias_completos(p_paciente);
end $$;

-- Pone a Auge un premio ya ganado, o se lo quita con `p_premio` a null. Un premio ganado no se pierde.
create function public.elegir_premio(p_paciente uuid, p_tipo text, p_premio text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_dias int;
begin
  if p_paciente is null or p_paciente <> all (privado.mis_pacientes()) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_tipo is null or p_tipo not in ('accesorio', 'color') then raise exception 'Ese premio no existe' using errcode = 'P0002'; end if;
  if p_premio is not null then
    select x.dias into v_dias from privado.premios x where x.id = p_premio and x.tipo = p_tipo;
    if not found then raise exception 'Ese premio no existe' using errcode = 'P0002'; end if;
    if privado.dias_completos(p_paciente) < v_dias then raise exception 'Todavía no has ganado ese premio' using errcode = '22023'; end if;
  end if;
  update public.pacientes set auge_accesorio = case when p_tipo = 'accesorio' then p_premio else auge_accesorio end,
    auge_color = case when p_tipo = 'color' then p_premio else auge_color end where id = p_paciente;
end $$;

revoke execute on function public.anadir_persona(text, text, text), public.dias_completos(uuid), public.elegir_premio(uuid, text, text) from public, anon;
grant execute on function public.anadir_persona(text, text, text), public.dias_completos(uuid), public.elegir_premio(uuid, text, text) to authenticated;
