-- Augevisión · permisos mínimos y políticas RLS
-- `anon` no recibe ningún permiso: sin sesión no se puede leer ni escribir nada.
-- `(select f())` hace que Postgres evalúe la función una vez por consulta.

revoke execute on all functions in schema public, privado from public, anon, authenticated;
grant usage on schema privado to authenticated;
grant execute on function privado.sesion_viva(interval), privado.rol(), privado.es_personal(), privado.es_admin(),
  privado.mi_paciente(), privado.atiende(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['personal','pacientes','consentimientos','equipo_paciente','categorias','videos','tratamientos',
    'observaciones','ejercicios','realizaciones','dispositivos','solicitudes_privacidad','auditoria'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on all tables in schema privado from anon, authenticated;

-- Personal
grant select on public.personal to authenticated;
create policy personal_lee on public.personal for select to authenticated using ((select privado.es_personal()));

-- Pacientes: el equipo ve la identidad para poder localizarlos; lo clínico exige atenderlos.
grant select on public.pacientes to authenticated;
grant update (nombre, apellidos, notificaciones) on public.pacientes to authenticated;
create policy paciente_se_lee on public.pacientes for select to authenticated using (id = (select privado.mi_paciente()));
create policy personal_localiza on public.pacientes for select to authenticated
  using ((select privado.es_admin()) or ((select privado.es_personal()) and bloqueado_en is null));
create policy paciente_se_edita on public.pacientes for update to authenticated
  using (id = (select privado.mi_paciente())) with check (id = (select privado.mi_paciente()));

grant select on public.consentimientos to authenticated;
create policy consentimientos_lee on public.consentimientos for select to authenticated
  using (paciente_id = (select privado.mi_paciente()) or (select privado.es_admin()));

grant select on public.equipo_paciente to authenticated;
create policy equipo_lee on public.equipo_paciente for select to authenticated using ((select privado.es_personal()));

-- Biblioteca
grant select, insert, update, delete on public.categorias to authenticated;
create policy categorias_personal on public.categorias for all to authenticated
  using ((select privado.es_personal())) with check ((select privado.es_personal()));

grant select, delete on public.videos to authenticated;
grant insert (id, titulo, descripcion, categoria_id, ruta, tipo_mime, tamano_bytes, duracion_s) on public.videos to authenticated;
grant update (titulo, descripcion, categoria_id, duracion_s) on public.videos to authenticated;
create policy videos_personal on public.videos for all to authenticated
  using ((select privado.es_personal())) with check ((select privado.es_personal()));

-- Qué vídeos puede ver el paciente que llama: los de sus ejercicios vigentes.
create function privado.mis_videos() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.video_id from public.ejercicios e
  join public.tratamientos t on t.id = e.tratamiento_id
  where e.paciente_id = privado.mi_paciente() and e.retirado_en is null and t.estado = 'activo' and e.video_id is not null
$$;
grant execute on function privado.mis_videos() to authenticated;
create policy videos_paciente on public.videos for select to authenticated
  using (estado = 'listo' and id in (select privado.mis_videos()));

-- Tratamientos
grant select, insert, update on public.tratamientos to authenticated;
create policy tratamientos_personal on public.tratamientos for all to authenticated
  using ((select privado.es_personal()) and privado.atiende(paciente_id))
  with check ((select privado.es_personal()) and privado.atiende(paciente_id));
create policy tratamientos_paciente on public.tratamientos for select to authenticated
  using (paciente_id = (select privado.mi_paciente()) and estado <> 'borrador');

grant select, insert, update, delete on public.observaciones to authenticated;
create policy observaciones_personal on public.observaciones for all to authenticated
  using ((select privado.es_personal()) and exists (select 1 from public.tratamientos t where t.id = tratamiento_id))
  with check ((select privado.es_personal()) and exists (select 1 from public.tratamientos t where t.id = tratamiento_id));

grant select, insert, update on public.ejercicios to authenticated;
create policy ejercicios_personal on public.ejercicios for all to authenticated
  using ((select privado.es_personal()) and privado.atiende(paciente_id))
  with check ((select privado.es_personal()) and privado.atiende(paciente_id));
create policy ejercicios_paciente on public.ejercicios for select to authenticated
  using (paciente_id = (select privado.mi_paciente())
    and exists (select 1 from public.tratamientos t where t.id = tratamiento_id and t.estado <> 'borrador'));

grant select on public.realizaciones to authenticated;
create policy realizaciones_personal on public.realizaciones for select to authenticated
  using ((select privado.es_personal()) and privado.atiende(paciente_id));
create policy realizaciones_paciente on public.realizaciones for select to authenticated
  using (paciente_id = (select privado.mi_paciente()));

-- Dispositivos: alta por función; el paciente solo ve y borra los suyos.
grant select, delete on public.dispositivos to authenticated;
create policy dispositivos_propios on public.dispositivos for select to authenticated using (usuario_id = (select auth.uid()));
create policy dispositivos_borrar on public.dispositivos for delete to authenticated using (usuario_id = (select auth.uid()));

-- Derechos RGPD
grant select on public.solicitudes_privacidad to authenticated;
grant insert (paciente_id, tipo, detalle) on public.solicitudes_privacidad to authenticated;
create policy solicitudes_lee on public.solicitudes_privacidad for select to authenticated
  using (paciente_id = (select privado.mi_paciente()) or (select privado.es_admin()));
create policy solicitudes_crea on public.solicitudes_privacidad for insert to authenticated
  with check (paciente_id = (select privado.mi_paciente()));

-- Auditoría
grant select on public.auditoria to authenticated;
create policy auditoria_admin on public.auditoria for select to authenticated using ((select privado.es_admin()));

-- Resúmenes: `security_invoker` mantiene las políticas de quien consulta.
create view public.resumen_pacientes with (security_invoker = true) as
select p.id, p.numero, p.nombre, p.apellidos, p.correo, p.creado_en, p.bloqueado_en,
  exists (select 1 from public.equipo_paciente e where e.paciente_id = p.id and e.personal_id = (select auth.uid())) as lo_atiendo,
  (select count(*)::int from public.tratamientos t where t.paciente_id = p.id and t.estado = 'activo') as tratamientos_activos,
  (select max(r.completado_en) from public.realizaciones r where r.paciente_id = p.id) as ultima_actividad
from public.pacientes p;
grant select on public.resumen_pacientes to authenticated;

-- Funciones expuestas
grant execute on function public.registrar_realizacion(uuid, uuid), public.registrar_dispositivo(text, text),
  public.mi_perfil_personal(), public.pertenezco_al_equipo(), public.atender_paciente(uuid), public.dejar_de_atender(uuid),
  public.anotar_consulta_ficha(uuid), public.guardar_tratamiento(jsonb), public.crear_invitacion(text, public.rol_personal),
  public.listar_invitaciones(), public.anular_invitacion(uuid), public.aceptar_invitacion(text),
  public.cambiar_acceso(uuid, public.rol_personal, boolean), public.revocar_sesiones(uuid),
  public.resolver_solicitud(uuid, public.estado_solicitud, text), public.cerrar_cuenta_paciente(uuid) to authenticated;

grant execute on function public.reservar_avisos(int), public.cerrar_avisos(bigint[], text[]) to service_role;
grant select, update, delete on public.videos to service_role;
grant select on public.personal to service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_intento_clave(jsonb), public.hook_intento_mfa(jsonb) to supabase_auth_admin;

-- Almacenamiento privado de vídeos ------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 524288000, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function privado.puede_ver_archivo(p_ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_personal() or exists (
    select 1 from public.videos v where v.ruta = p_ruta and v.estado = 'listo' and v.id in (select privado.mis_videos()))
$$;
grant execute on function privado.puede_ver_archivo(text) to authenticated;

-- Solo se puede subir a la ruta reservada previamente en `videos`, y una sola vez.
create policy videos_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'videos' and (select privado.es_personal())
  and exists (select 1 from public.videos v where v.ruta = name and v.estado = 'pendiente' and v.subido_por = (select auth.uid())));
create policy videos_leer on storage.objects for select to authenticated
  using (bucket_id = 'videos' and privado.puede_ver_archivo(name));
create policy videos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (select privado.es_personal()));
