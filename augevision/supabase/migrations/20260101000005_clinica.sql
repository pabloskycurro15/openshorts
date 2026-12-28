-- Augevisión · información de la clínica, cuestionarios de signos y peticiones de cita
-- El contenido lo edita administración. Los pacientes solo ven lo publicado y, sin sesión, nadie ve nada.

create type public.seccion_contenido as enum
  ('optometria', 'problemas', 'tratamientos', 'cuestionarios', 'blog', 'preguntas', 'equipo', 'instalaciones');

-- `cuerpo` es texto plano con un marcado mínimo por líneas (##, ###, -, >). Nunca se interpreta como HTML.
create table public.contenidos (
  id uuid primary key default gen_random_uuid(),
  seccion public.seccion_contenido not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
  resumen text not null default '' check (char_length(resumen) <= 600),
  cuerpo text not null default '' check (char_length(cuerpo) <= 40000),
  imagen text check (imagen ~ '^[a-z0-9-]{1,60}$'),
  orden smallint not null default 100,
  publicado boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references public.personal (id),
  unique (seccion, slug)
);

-- Una sola fila con los datos de contacto.
create table public.clinica (
  id smallint primary key default 1 check (id = 1),
  direccion text not null check (char_length(direccion) between 1 and 200),
  telefono text not null check (telefono ~ '^\+?[0-9 ]{9,20}$'),
  movil text check (movil ~ '^\+?[0-9 ]{9,20}$'),
  correo text not null check (correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(correo) <= 254),
  -- Solo https: estos valores acaban en enlaces que abren pacientes y equipo.
  web text check (web ~ '^https://[^\s]+$' and char_length(web) <= 300),
  facebook text check (facebook ~ '^https://[^\s]+$' and char_length(facebook) <= 300),
  instagram text check (instagram ~ '^https://[^\s]+$' and char_length(instagram) <= 300),
  mapa text check (mapa ~ '^https://[^\s]+$' and char_length(mapa) <= 500),
  actualizado_en timestamptz not null default now()
);

-- Se guarda el texto de lo marcado: si el cuestionario cambia, lo respondido no cambia.
create table public.cuestionarios (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  contenido_id uuid references public.contenidos (id) on delete set null,
  titulo text not null,
  marcados text[] not null check (cardinality(marcados) <= 80),
  total smallint not null,
  origen text not null check (origen in ('paciente', 'equipo')),
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now()
);
create index cuestionarios_paciente_idx on public.cuestionarios (paciente_id, creado_en desc);

create type public.estado_cita as enum ('pendiente', 'confirmada', 'descartada', 'anulada');
create table public.solicitudes_cita (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  motivo text not null check (motivo in ('examen', 'eficacia', 'procesamiento', 'postura', 'revision')),
  franja text not null check (franja in ('manana', 'tarde', 'indiferente')),
  telefono text not null check (telefono ~ '^\+?[0-9 ]{9,20}$'),
  comentario text not null default '' check (char_length(comentario) <= 500),
  estado public.estado_cita not null default 'pendiente',
  cita_en timestamptz,
  respuesta text not null default '' check (char_length(respuesta) <= 500),
  creada_en timestamptz not null default now(),
  resuelta_en timestamptz,
  resuelta_por uuid references public.personal (id),
  check (estado <> 'confirmada' or cita_en is not null)
);
create unique index cita_pendiente_unica on public.solicitudes_cita (paciente_id) where estado = 'pendiente';
create index citas_estado_idx on public.solicitudes_cita (estado, creada_en desc);

-- Auditoría y marcas ----------------------------------------------------------------------
create function privado.firmar_contenido() returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  -- `auth.uid()` es nulo en las cargas hechas desde el servidor.
  new.actualizado_por := coalesce(auth.uid(), new.actualizado_por);
  return new;
end $$;
create trigger firmar before insert or update on public.contenidos for each row execute function privado.firmar_contenido();
create trigger marcar before update on public.clinica for each row execute function privado.marcar_actualizacion();
do $$ declare t text; begin
  foreach t in array array['contenidos', 'clinica', 'cuestionarios', 'solicitudes_cita'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function privado.auditar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Permisos --------------------------------------------------------------------------------
grant select, delete on public.contenidos to authenticated;
grant insert (seccion, slug, titulo, resumen, cuerpo, imagen, orden, publicado) on public.contenidos to authenticated;
grant update (seccion, slug, titulo, resumen, cuerpo, imagen, orden, publicado) on public.contenidos to authenticated;
create policy contenidos_lee on public.contenidos for select to authenticated
  using ((select privado.es_personal()) or (publicado and (select privado.mi_paciente()) is not null));
create policy contenidos_crea on public.contenidos for insert to authenticated with check ((select privado.es_admin()));
create policy contenidos_edita on public.contenidos for update to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy contenidos_borra on public.contenidos for delete to authenticated using ((select privado.es_admin()));

grant select on public.clinica to authenticated;
grant update (direccion, telefono, movil, correo, web, facebook, instagram, mapa) on public.clinica to authenticated;
create policy clinica_lee on public.clinica for select to authenticated
  using ((select privado.es_personal()) or (select privado.mi_paciente()) is not null);
create policy clinica_edita on public.clinica for update to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));

-- Dato de salud: lo ven su titular y quien le atiende. Solo se crea con la función de abajo.
grant select on public.cuestionarios to authenticated;
create policy cuestionarios_paciente on public.cuestionarios for select to authenticated
  using (paciente_id = (select privado.mi_paciente()));
create policy cuestionarios_personal on public.cuestionarios for select to authenticated
  using ((select privado.es_personal()) and privado.atiende(paciente_id));

-- La agenda la gestiona todo el equipo; la respuesta, siempre con la función.
grant select on public.solicitudes_cita to authenticated;
grant insert (paciente_id, motivo, franja, telefono, comentario) on public.solicitudes_cita to authenticated;
create policy citas_lee on public.solicitudes_cita for select to authenticated
  using (paciente_id = (select privado.mi_paciente()) or (select privado.es_personal()));
create policy citas_pide on public.solicitudes_cita for insert to authenticated
  with check (paciente_id = (select privado.mi_paciente()));

-- Funciones -------------------------------------------------------------------------------
-- Sin `p_paciente` responde el paciente que llama; con él, alguien del equipo que le atiende.
create function public.registrar_cuestionario(p_contenido uuid, p_marcados text[], p_paciente uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_c public.contenidos; v_paciente uuid; v_equipo boolean := p_paciente is not null; v_lineas text[]; v_id uuid;
begin
  if v_equipo then
    if not privado.atiende(p_paciente) or not exists (select 1 from public.pacientes where id = p_paciente and bloqueado_en is null) then
      raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_paciente := p_paciente;
  else
    v_paciente := privado.mi_paciente();
    if v_paciente is null then raise exception 'No autorizado' using errcode = '42501'; end if;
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

create function public.responder_cita(p_id uuid, p_confirmar boolean, p_cuando timestamptz default null, p_respuesta text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_personal() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_confirmar and (p_cuando is null or p_cuando < now()) then
    raise exception 'Elige un día y una hora que no hayan pasado' using errcode = '22023';
  end if;
  update public.solicitudes_cita set estado = case when p_confirmar then 'confirmada' else 'descartada' end::public.estado_cita,
    cita_en = case when p_confirmar then p_cuando end, respuesta = btrim(coalesce(p_respuesta, '')), resuelta_en = now(), resuelta_por = auth.uid()
  where id = p_id and estado = 'pendiente';
  if not found then raise exception 'Esta petición ya está respondida' using errcode = 'P0002'; end if;
end $$;

create function public.anular_cita(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.solicitudes_cita set estado = 'anulada', resuelta_en = now()
  where id = p_id and paciente_id = privado.mi_paciente() and estado = 'pendiente';
  if not found then raise exception 'Esta petición ya está respondida' using errcode = 'P0002'; end if;
end $$;

-- Al cerrar una cuenta, un cuestionario también es documentación clínica: se bloquea, no se borra.
create or replace function public.cerrar_cuenta_paciente(p_paciente uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_res text;
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select usuario_id into v_uid from public.pacientes where id = p_paciente for update;
  if not found then raise exception 'No existe' using errcode = 'P0002'; end if;
  if exists (select 1 from public.tratamientos where paciente_id = p_paciente and estado <> 'borrador')
    or exists (select 1 from public.cuestionarios where paciente_id = p_paciente) then
    update public.tratamientos set estado = 'finalizado' where paciente_id = p_paciente and estado in ('activo', 'pausado');
    update public.solicitudes_cita set estado = 'anulada', resuelta_en = now() where paciente_id = p_paciente and estado = 'pendiente';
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

revoke execute on all functions in schema public, privado from public, anon;
grant execute on function public.registrar_cuestionario(uuid, text[], uuid), public.responder_cita(uuid, boolean, timestamptz, text),
  public.anular_cita(uuid) to authenticated;
