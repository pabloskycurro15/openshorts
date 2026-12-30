-- La app de pacientes con mucha gente a la vez: menos trabajo para la base de datos y los mismos permisos.

-- Quién es quien llama se comprueba decenas de veces por pantalla. Las condiciones no cambian: en plpgsql
-- PostgreSQL recuerda cómo resolverlas en vez de planificarlas en cada llamada.
create or replace function privado.sesion_viva(max_edad interval default null) returns boolean
language plpgsql stable security definer set search_path = '' as $$ begin return exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (max_edad is null or s.created_at > now() - max_edad)
  ); end $$;

create or replace function privado.rol() returns public.rol_personal
language plpgsql stable security definer set search_path = '' as $$ begin return (
  select p.rol from public.personal p
  where p.id = auth.uid() and p.activo
    and auth.jwt() ->> 'aal' = 'aal2'
    and privado.sesion_viva(interval '12 hours')
  ); end $$;

create or replace function privado.es_personal() returns boolean
language plpgsql stable security definer set search_path = '' as $$ begin return privado.rol() is not null; end $$;

create or replace function privado.es_admin() returns boolean
language plpgsql stable security definer set search_path = '' as $$ begin return coalesce(privado.rol() = 'administrador', false); end $$;

create or replace function privado.atendidos() returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
declare v public.rol_personal := privado.rol();
begin
  if v = 'administrador' then return array(select id from public.pacientes); end if;
  if v is not null then return array(select paciente_id from public.equipo_paciente where personal_id = auth.uid()); end if;
  return '{}';
end $$;

create or replace function privado.mis_pacientes() returns uuid[]
language plpgsql stable security definer set search_path = '' as $$ begin
  if not privado.sesion_viva() then return '{}'; end if;
  return array(select p.id from public.pacientes p where p.usuario_id = auth.uid() and p.bloqueado_en is null order by p.creado_en, p.id);
end $$;

create or replace function privado.mis_videos() returns setof uuid
language plpgsql stable security definer set search_path = '' as $$ begin return query
  select e.video_id from public.ejercicios e
  join public.tratamientos t on t.id = e.tratamiento_id
  where e.paciente_id = any (privado.mis_pacientes()) and e.retirado_en is null and t.estado = 'activo' and e.video_id is not null;
end $$;

-- Todo lo que enseña la app de pacientes al abrirse, en una sola petición en vez de cinco.
-- `security invoker`: RLS sigue decidiendo qué filas ve cada cual, igual que con las consultas sueltas.
-- Del historial van solo la fecha y la hora, agrupadas por ejercicio.
create function public.mi_inicio(p_desde date) returns json
language plpgsql stable security invoker set search_path = '' as $$ begin return (
  with yo as materialized (
    select array(select p.id from public.pacientes p where p.usuario_id = (select auth.uid())) ids
  )
  select json_build_object(
    'pacientes', coalesce((select json_agg(p order by p.creado_en, p.id) from public.pacientes p where p.id = any ((select ids from yo)::uuid[])), '[]'),
    'tratamientos', coalesce((select json_agg(json_build_object('id', t.id, 'paciente_id', t.paciente_id, 'titulo', t.titulo, 'indicaciones', t.indicaciones,
        'estado', t.estado, 'fecha_inicio', t.fecha_inicio, 'fecha_fin', t.fecha_fin, 'pausas', t.pausas) order by t.fecha_inicio desc)
      from public.tratamientos t where t.paciente_id = any ((select ids from yo)::uuid[])), '[]'),
    'ejercicios', coalesce((select json_agg(e order by e.orden) from public.ejercicios e where e.paciente_id = any ((select ids from yo)::uuid[])), '[]'),
    'videos', coalesce((select json_agg(json_build_object('id', v.id, 'ruta', v.ruta, 'duracion_s', v.duracion_s)) from public.videos v
      where v.id in (select e.video_id from public.ejercicios e where e.paciente_id = any ((select ids from yo)::uuid[]))), '[]'),
    'realizaciones', coalesce((select json_object_agg(r.ejercicio_id, r.l) from (
        select x.ejercicio_id, json_agg(json_build_array(x.fecha, x.completado_en)) l from public.realizaciones x
        where x.paciente_id = any ((select ids from yo)::uuid[]) and x.fecha >= greatest(p_desde, current_date - 92) group by x.ejercicio_id) r), '{}'),
    'cuestionarios', coalesce((select json_agg(q order by q.creado_en desc) from (
        select c.id, c.paciente_id, c.contenido_id, c.titulo, c.marcados, c.total, c.origen, c.creado_en from public.cuestionarios c
        where c.paciente_id = any ((select ids from yo)::uuid[]) order by c.creado_en desc limit 200) q), '[]'),
    'citas', coalesce((select json_agg(s order by s.cita_en desc) from (
        select c.* from public.solicitudes_cita c where c.paciente_id = any ((select ids from yo)::uuid[]) and c.estado = 'confirmada' order by c.cita_en desc limit 40) s), '[]'))
); end $$;
revoke execute on function public.mi_inicio(date) from public, anon;
grant execute on function public.mi_inicio(date) to authenticated;

-- Comprobar la firma de una sesión cuesta más que servir la pantalla. PostgREST recuerda las ya comprobadas, por defecto 1.000;
-- con más gente a la vez las repetía todas. La caducidad y el cierre de la sesión se siguen mirando en cada petición.
do $$ begin
  alter role authenticator set pgrst.jwt_cache_max_entries = '10000';
  notify pgrst, 'reload config';
exception when insufficient_privilege then raise notice 'Sin permiso para ampliar la memoria de sesiones de PostgREST';
end $$;
