-- ============================================================================
-- Fase 8: informes PDF y notificaciones.
--  1. Bucket PRIVADO `reports` (sólo service_role; el cliente descarga con URL firmada
--     generada por la Edge Function `reports` tras comprobar que es el administrador).
--  2. report_record / report_research (service_role).
--  3. Reglas de aviso: cambios relevantes en indicadores y fuentes sin actualizar.
--     Se programan con pg_cron desde supabase/scripts/schedule-ingestion.sql.
-- ============================================================================

-- 1. Bucket privado (sólo si existe Storage: el entorno local de pruebas no lo tiene).
do $$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'storage' and c.relname = 'buckets') then
    execute $q$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('reports', 'reports', false, 10485760, array['application/pdf'])
      on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf']
    $q$;
  end if;
end $$;
-- Sin políticas sobre storage.objects para este bucket: anon/authenticated no pueden
-- listar, leer ni escribir; sólo service_role (que omite RLS).

-- 2. Registro de un informe generado (lo llama la Edge Function tras subir el PDF).
create or replace function public.report_record(
  p_id uuid, p_kind text, p_title text, p_params jsonb, p_storage_path text, p_sources text[], p_data_as_of timestamptz)
returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  if p_storage_path !~ '^[0-9]{4}/[a-z]+/[0-9a-f-]{36}\.pdf$' then
    raise exception 'Ruta de almacenamiento no válida: %', p_storage_path using errcode = '22023';
  end if;
  insert into public.reports (id, kind, title, params, storage_path, sources_cited, data_as_of)
  values (p_id, p_kind, left(p_title, 300), coalesce(p_params, '{}'::jsonb), p_storage_path, coalesce(p_sources, '{}'), p_data_as_of);
  return p_id;
end $$;

-- Datos de una ejecución del asistente para el informe de investigación.
create or replace function public.report_research(p_run_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'runId', r.id, 'question', r.question, 'model', r.model, 'status', r.status::text,
    'startedAt', r.started_at, 'finishedAt', r.finished_at,
    'answer', (
      select case when m.content ? 'text' and not coalesce((m.content->>'failed')::boolean, false)
        then jsonb_build_object('text', m.content->>'text', 'refs', coalesce(m.content->'refs', '[]'::jsonb)) end
      from public.assistant_messages m
      where m.agent_run_id = r.id and m.role = 'assistant'
      order by m.id desc limit 1),
    'findings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agent', x.agent::text, 'status', x.status,
        'findings', coalesce(x.output->'findings', '[]'::jsonb),
        'dataGaps', coalesce(x.output->'dataGaps', '[]'::jsonb)) order by x.created_at)
      from public.agent_results x where x.run_id = r.id), '[]'::jsonb))
  from public.agent_runs r where r.id = p_run_id;
$$;

revoke all on function public.report_record(uuid, text, text, jsonb, text, text[], timestamptz) from public, anon, authenticated;
revoke all on function public.report_research(uuid) from public, anon, authenticated;
grant execute on function public.report_record(uuid, text, text, jsonb, text, text[], timestamptz) to service_role;
grant execute on function public.report_research(uuid) to service_role;
grant execute on function public.opportunity_detail(uuid) to service_role;
grant insert on public.reports to service_role;

-- 3. Reglas de aviso ----------------------------------------------------------

-- 3a. Cambio relevante: observación vigente creada en la ventana indicada cuyo valor
--     difiere ≥ p_threshold (proporción) del periodo anterior del mismo indicador,
--     municipio, zona y fuente. Es una comparación de dos hechos almacenados: no se
--     interpreta. Dedupe por observación: no se repite aunque el escaneo se reejecute.
--     Sólo el periodo más reciente de cada serie, y sólo si el valor anterior ya estaba
--     almacenado antes de la ventana: una carga histórica no genera avisos.
create or replace function citypulse.scan_relevant_changes(p_since interval default interval '26 hours', p_threshold double precision default 0.10)
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in
    select cur.id, cur.indicator_code, cur.city_id, c.name as city_name, d.name as indicator_name, d.unit,
           cur.value as cur_value, cur.period_start, cur.period_end, prev.value as prev_value, prev.period_end as prev_end
    from public.indicator_latest cur
    join public.cities c on c.id = cur.city_id
    join public.indicator_definitions d on d.code = cur.indicator_code
    cross join lateral (
      select p.value, p.period_end, p.created_at from public.indicator_latest p
      where p.indicator_code = cur.indicator_code and p.city_id = cur.city_id and p.source_id = cur.source_id
        and p.zone_id is not distinct from cur.zone_id and p.period_end < cur.period_start
      order by p.period_end desc limit 1) prev
    where cur.created_at >= now() - p_since
      and prev.created_at < now() - p_since
      and not exists (select 1 from public.indicator_latest l
                      where l.indicator_code = cur.indicator_code and l.city_id = cur.city_id and l.source_id = cur.source_id
                        and l.zone_id is not distinct from cur.zone_id and l.period_start > cur.period_start)
      and prev.value <> 0
      and abs(cur.value - prev.value) / abs(prev.value) >= p_threshold
  loop
    perform citypulse.notify('relevant_change',
      format('%s · %s: %s %s%%', r.city_name, r.indicator_name,
             case when r.cur_value > r.prev_value then 'sube' else 'baja' end,
             to_char(round((abs(r.cur_value - r.prev_value) / abs(r.prev_value) * 100)::numeric, 1), 'FM990.0')),
      format('Valor %s (periodo hasta %s) frente a %s (periodo hasta %s)%s. Dato publicado por la fuente; la variación no implica una causa.',
             r.cur_value, r.period_end, r.prev_value, r.prev_end, coalesce(' ' || r.unit, '')),
      '/comparar', 'change:' || r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- 3b. Fuente sin actualizar: programación activa cuyo último éxito es más antiguo que
--     ~2 veces su frecuencia declarada (o que nunca ha tenido éxito tras 2 días).
--     Las fuentes de frecuencia irregular no generan este aviso. Dedupe semanal.
create or replace function citypulse.scan_stale_sources()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in
    select s.id as source_id, s.name, sc.city_id, c.name as city_name, s.update_frequency,
           (select max(ir.finished_at) from public.ingestion_runs ir
             where ir.source_id = s.id and ir.city_id = sc.city_id and ir.status in ('succeeded', 'partial')) as last_ok,
           case s.update_frequency
             when 'continuous' then interval '2 days' when 'daily' then interval '3 days'
             when 'weekly' then interval '15 days' when 'monthly' then interval '62 days'
             when 'quarterly' then interval '185 days' when 'annual' then interval '731 days' end as max_age
    from public.ingestion_schedules sc
    join public.sources s on s.id = sc.source_id
    join public.cities c on c.id = sc.city_id
    where sc.enabled and s.enabled and s.update_frequency <> 'irregular'
  loop
    if (r.last_ok is null
          and now() - (select coalesce(min(ir.created_at), now()) from public.ingestion_runs ir where ir.source_id = r.source_id and ir.city_id = r.city_id) > interval '2 days')
       or (r.last_ok is not null and now() - r.last_ok > r.max_age) then
      perform citypulse.notify('connection_problem',
        format('Sin datos recientes: %s (%s)', r.name, r.city_name),
        case when r.last_ok is null then 'La programación está activa pero ninguna ejecución ha terminado con éxito.'
             else format('Último éxito: %s. Frecuencia declarada: %s.', to_char(r.last_ok at time zone 'UTC', 'YYYY-MM-DD HH24:MI "UTC"'), r.update_frequency) end,
        '/datos', format('stale:%s:%s:%s', r.source_id, r.city_id, to_char(now(), 'IYYY-IW')));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function citypulse.scan_notifications()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return jsonb_build_object('relevantChanges', citypulse.scan_relevant_changes(), 'staleSources', citypulse.scan_stale_sources());
end $$;
revoke all on function citypulse.scan_relevant_changes(interval, double precision) from public, anon, authenticated;
revoke all on function citypulse.scan_stale_sources() from public, anon, authenticated;
revoke all on function citypulse.scan_notifications() from public, anon, authenticated;

-- 4. Versión de esquema.
create or replace function public.system_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when not (select citypulse.is_admin()) then
    jsonb_build_object('isAdmin', false, 'serverTime', now())
  else jsonb_build_object(
    'isAdmin', true,
    'serverTime', now(),
    'postgres', current_setting('server_version'),
    'postgis', (select extversion from pg_catalog.pg_extension where extname = 'postgis'),
    'schemaVersion', '20261228000000',
    'counts', jsonb_build_object(
      'cities', (select count(*) from public.cities),
      'sources', (select count(*) from public.sources),
      'sourcesEnabled', (select count(*) from public.sources where enabled),
      'establishments', (select count(*) from public.establishments),
      'indicatorObservations', (select count(*) from public.indicator_observations),
      'opportunities', (select count(*) from public.opportunities)
    ),
    'lastIngestionAt', (select max(finished_at) from public.ingestion_runs)
  ) end;
$$;
