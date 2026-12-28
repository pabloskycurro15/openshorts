-- Mismos permisos, sin recorrer la tabla entera: los pacientes que atiende quien pregunta se
-- calculan una vez por consulta y PostgreSQL puede usar los índices por paciente.
create function privado.atendidos() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when privado.es_admin() then array(select id from public.pacientes)
    when privado.es_personal() then array(select paciente_id from public.equipo_paciente where personal_id = auth.uid())
    else '{}'::uuid[] end
$$;
revoke execute on function privado.atendidos() from public, anon;
grant execute on function privado.atendidos() to authenticated;

alter policy tratamientos_personal on public.tratamientos using (paciente_id = any ((select privado.atendidos())::uuid[]));
alter policy ejercicios_personal on public.ejercicios using (paciente_id = any ((select privado.atendidos())::uuid[]));
alter policy realizaciones_personal on public.realizaciones using (paciente_id = any ((select privado.atendidos())::uuid[]));
alter policy cuestionarios_personal on public.cuestionarios using (paciente_id = any ((select privado.atendidos())::uuid[]));
