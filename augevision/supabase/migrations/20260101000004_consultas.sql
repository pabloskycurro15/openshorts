-- Augevisión · consultas agregadas y recuperación de cuentas del equipo
-- Las consultas son `security invoker`: cada cual obtiene solo lo que RLS le permite.
create extension if not exists unaccent with schema extensions;

-- Búsqueda por nombre, apellidos, correo o número, sin distinguir acentos ni guiones.
create function public.buscar_pacientes(p_texto text default '', p_filtro text default 'todos')
returns setof public.resumen_pacientes language sql stable security invoker set search_path = '' as $$
  select r.* from public.resumen_pacientes r
  where (p_filtro <> 'mios' or r.lo_atiendo)
    and (p_filtro <> 'nuevos' or r.creado_en > now() - interval '7 days')
    and (p_filtro <> 'sin_plan' or r.tratamientos_activos = 0)
    and not exists (
      select 1 from regexp_split_to_table(lower(extensions.unaccent(btrim(left(p_texto, 100)))), '\s+') palabra
      where palabra <> '' and position(palabra in lower(extensions.unaccent(
        r.nombre || ' ' || r.apellidos || ' ' || r.correo || ' ' || r.numero || ' ' || replace(r.numero, '-', '')))) = 0)
  order by r.creado_en desc
$$;

-- Una fila por paciente con todo lo necesario para calcular el cumplimiento.
create function public.seguimiento(p_desde date, p_paciente uuid default null)
returns table (paciente_id uuid, planes jsonb, pautas jsonb, hechas jsonb)
language sql stable security invoker set search_path = '' as $$
  select t.paciente_id,
    jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'estado', t.estado, 'fecha_inicio', t.fecha_inicio, 'fecha_fin', t.fecha_fin, 'pausas', t.pausas)),
    coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'tratamiento_id', e.tratamiento_id, 'titulo', e.titulo, 'dias_semana', e.dias_semana,
      'veces_dia', e.veces_dia, 'desde', e.desde, 'retirado_en', e.retirado_en)) from public.ejercicios e where e.paciente_id = t.paciente_id), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('ejercicio_id', r.ejercicio_id, 'fecha', r.fecha, 'completado_en', r.completado_en) order by r.completado_en desc)
      from public.realizaciones r where r.paciente_id = t.paciente_id and r.fecha >= p_desde), '[]')
  from public.tratamientos t
  where t.estado <> 'borrador' and (p_paciente is null or t.paciente_id = p_paciente)
  group by t.paciente_id
$$;

-- Pérdida del segundo factor: administración retira el acceso y emite una invitación
-- nueva. Conocer la contraseña no basta para registrar otro autenticador y entrar.
create function public.reiniciar_acceso(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.personal; v_token text;
begin
  if not privado.es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_id = auth.uid() then raise exception 'No puedes reiniciar tu propio acceso' using errcode = '22023'; end if;
  update public.personal set activo = false where id = p_id returning * into p;
  if not found then raise exception 'No existe' using errcode = 'P0002'; end if;
  delete from auth.mfa_factors where user_id = p_id;
  delete from auth.sessions where user_id = p_id;
  v_token := public.crear_invitacion(p.correo, p.rol);
  perform privado.anotar('seguridad', 'reiniciar_acceso', 'personal', p_id::text);
  return v_token;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.buscar_pacientes(text, text), public.seguimiento(date, uuid), public.reiniciar_acceso(uuid) to authenticated;
