-- Panel y listado con miles de pacientes: la base calcula y devuelve solo lo que se muestra.
-- Mismos permisos: el listado respeta RLS y el cumplimiento parte de `privado.atendidos()`.
create index realizaciones_reciente_idx on public.realizaciones (completado_en desc);
create index tratamientos_estado_idx on public.tratamientos (estado, actualizado_en desc);

drop function public.buscar_pacientes(text, text);
create function public.buscar_pacientes(p_texto text default '', p_filtro text default 'todos', p_limite int default 500, p_salto int default 0)
returns setof public.resumen_pacientes language sql stable security invoker set search_path = '' as $$
  with palabras as (
    select coalesce(array_agg(x) filter (where x <> ''), '{}') lista
    from regexp_split_to_table(lower(extensions.unaccent(btrim(left(p_texto, 100)))), '\s+') x
  ), pagina as (
    select p.id from public.pacientes p, palabras
    where (p_filtro <> 'mios' or exists (select 1 from public.equipo_paciente e where e.paciente_id = p.id and e.personal_id = (select auth.uid())))
      and (p_filtro <> 'nuevos' or p.creado_en > now() - interval '7 days')
      and (p_filtro <> 'sin_plan' or not exists (select 1 from public.tratamientos t where t.paciente_id = p.id and t.estado = 'activo'))
      and (palabras.lista = '{}' or not exists (select 1 from unnest(palabras.lista) palabra where position(palabra in lower(extensions.unaccent(
        p.nombre || ' ' || p.apellidos || ' ' || p.correo || ' ' || p.numero || ' ' || replace(p.numero, '-', '')))) = 0))
    order by p.creado_en desc, p.id limit least(greatest(p_limite, 0), 500) offset greatest(p_salto, 0)
  )
  select r.* from public.resumen_pacientes r where r.id = any (array(select id from pagina)) order by r.creado_en desc, r.id
$$;

-- Misma cuenta que `cumplimiento(dias(…))` de packages/core/src/calendario.ts; una prueba compara ambas.
-- Interna: no comprueba permisos, solo recibe pacientes ya autorizados.
create function privado.cumplimiento(p_ids uuid[], p_desde date)
returns table (paciente_id uuid, cumplimiento int, en_plan boolean, con_actividad boolean)
language sql stable security definer set search_path = '' as $$
  with hoy as (select (now() at time zone 'Europe/Madrid')::date f),
  planes as (
    select t.* from public.tratamientos t where t.paciente_id = any (p_ids) and t.estado <> 'borrador'
  ), previstas as (
    select e.paciente_id, d.f, sum(e.veces_dia)::int n
    from public.ejercicios e join planes t on t.id = e.tratamiento_id
    cross join hoy cross join lateral (select p_desde + i f from generate_series(0, hoy.f - p_desde) i) d
    where d.f >= t.fecha_inicio and d.f >= e.desde and (t.fecha_fin is null or d.f <= t.fecha_fin)
      and extract(isodow from d.f)::int = any (e.dias_semana)
      and (e.retirado_en is null or d.f < (e.retirado_en at time zone 'Europe/Madrid')::date)
      and (t.pausas = '[]' or not exists (select 1 from jsonb_array_elements(t.pausas) x
        where d.f >= (x ->> 'desde')::date and (x ->> 'hasta' is null or d.f < (x ->> 'hasta')::date)))
    group by 1, 2
  ), hechas as (
    select r.paciente_id, r.fecha f, count(*)::int n from public.realizaciones r, hoy
    where r.paciente_id = any (p_ids) and r.fecha between p_desde and hoy.f group by 1, 2
  ), dias as (
    -- Hoy no cuenta como incumplido hasta que termina el día.
    select paciente_id, coalesce(h.n, 0) h, case when f = (select hoy.f from hoy) then least(coalesce(p.n, 0), coalesce(h.n, 0)) else coalesce(p.n, 0) end p
    from previstas p full join hechas h using (paciente_id, f)
  ), suma as (
    select d.paciente_id, sum(least(d.h, d.p)) h, sum(d.p) p, bool_or(d.h > 0) activo from dias d group by 1
  ), gente as (select t.paciente_id, bool_or(t.estado = 'activo') en_plan from planes t group by 1)
  select g.paciente_id, floor(s.h::float8 / nullif(s.p, 0) * 100 + 0.5)::int, g.en_plan, coalesce(s.activo, false)
  from gente g left join suma s using (paciente_id)
$$;
revoke execute on function privado.cumplimiento(uuid[], date) from public, anon, authenticated;

create function public.cumplimiento_pacientes(p_ids uuid[], p_desde date) returns table (paciente_id uuid, cumplimiento int)
language sql stable security definer set search_path = '' as $$
  select c.paciente_id, c.cumplimiento from privado.cumplimiento(
    array(select unnest(p_ids[1:500]) intersect select unnest(privado.atendidos())), greatest(p_desde, current_date - 90)) c
$$;

create function public.panel_semana(p_desde date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as materialized (
    select * from privado.cumplimiento(privado.atendidos(), greatest(p_desde, current_date - 90)) x where x.en_plan and x.cumplimiento is not null)
  select jsonb_build_object('media', (select floor(avg(c.cumplimiento) + 0.5)::int from c),
    'atencion', coalesce((select jsonb_agg(to_jsonb(a)) from (
      select c.paciente_id, c.cumplimiento, c.con_actividad from c where c.cumplimiento < 60 order by c.cumplimiento, c.paciente_id limit 5) a), '[]'))
$$;

revoke execute on function public.buscar_pacientes(text, text, int, int), public.cumplimiento_pacientes(uuid[], date), public.panel_semana(date) from public, anon;
grant execute on function public.buscar_pacientes(text, text, int, int), public.cumplimiento_pacientes(uuid[], date), public.panel_semana(date) to authenticated;
