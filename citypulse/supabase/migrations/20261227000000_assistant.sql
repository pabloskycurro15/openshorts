-- ============================================================================
-- Fase 7 — IA central y agentes
-- Herramientas de SÓLO LECTURA para los agentes (service_role, desde la Edge Function
-- `assistant`), resolución de referencias citables y registro de ejecuciones con uso.
-- Ninguna función escribe datos de negocio: sólo agent_runs, agent_results y la
-- conversación. Las puntuaciones del radar no se tocan.
-- Referencias: obs:<uuid> observación · est:<uuid> establecimiento · opp:<uuid> oportunidad
--              run:<uuid> ejecución de ingesta · src:<id> fuente.
-- ============================================================================

-- 1. Columnas de auditoría adicionales
alter table public.agent_runs add column conversation_id uuid references public.assistant_conversations(id) on delete set null;
create index agent_runs_conversation_idx on public.agent_runs (conversation_id);
create index agent_runs_started_idx on public.agent_runs (started_at desc);
create index assistant_messages_conv_idx on public.assistant_messages (conversation_id, id);
create index assistant_messages_run_idx on public.assistant_messages (agent_run_id);
alter table public.agent_results add column tool_calls jsonb not null default '[]'::jsonb;
alter table public.agent_results add column error text;

create trigger assistant_conversations_touch before update on public.assistant_conversations
  for each row execute function citypulse.touch_updated_at();

-- 2. Herramientas de lectura
create or replace function public.ai_cities()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'ineCode', ine_code, 'province', province) order by name), '[]'::jsonb)
  from public.cities;
$$;

create or replace function public.ai_latest_indicators(p_city text, p_topic text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'city', p_city,
    'note', 'Último periodo disponible de cada indicador. Citar con la referencia ref.',
    'indicators', coalesce(jsonb_agg(jsonb_build_object(
      'ref', 'obs:' || l.id, 'code', l.indicator_code, 'name', d.name, 'topic', d.topic, 'unit', d.unit,
      'value', l.value, 'periodStart', l.period_start, 'periodEnd', l.period_end, 'nature', l.nature, 'method', l.method,
      'source', jsonb_build_object('ref', 'src:' || s.id, 'name', s.name, 'publisher', s.publisher),
      'sourceUpdatedAt', l.source_updated_at, 'retrievedAt', l.retrieved_at)
      order by d.topic, l.indicator_code), '[]'::jsonb))
  from (select distinct on (o.indicator_code) o.*
          from public.indicator_latest o
         where o.city_id = p_city and o.zone_id is null
         order by o.indicator_code, o.period_end desc, o.created_at desc) l
  join public.indicator_definitions d on d.code = l.indicator_code
  join public.sources s on s.id = l.source_id
  where p_topic is null or d.topic = p_topic;
$$;

create or replace function public.ai_indicator_series(p_city text, p_code text, p_limit integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'city', p_city, 'code', p_code,
    'definition', (select jsonb_build_object('name', name, 'unit', unit, 'description', description) from public.indicator_definitions where code = p_code),
    'points', coalesce((select jsonb_agg(p order by p->>'periodStart' desc) from (
        select jsonb_build_object('ref', 'obs:' || o.id, 'periodStart', o.period_start, 'periodEnd', o.period_end,
                                  'value', o.value, 'nature', o.nature, 'sourceRef', 'src:' || o.source_id) p
          from public.indicator_latest o
         where o.city_id = p_city and o.indicator_code = p_code and o.zone_id is null
         order by o.period_start desc
         limit least(greatest(coalesce(p_limit, 24), 1), 120)) x), '[]'::jsonb));
$$;

create or replace function public.ai_sector_counts(p_city text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'city', p_city,
    'population', (select jsonb_build_object('ref', 'obs:' || o.id, 'value', o.value, 'periodEnd', o.period_end)
                     from public.indicator_latest o
                    where o.city_id = p_city and o.indicator_code = 'population.total' and o.zone_id is null
                    order by o.period_end desc limit 1),
    'note', 'Establecimientos REGISTRADOS en las fuentes cargadas (no el total real). Ausencia de registros no implica ausencia de negocios.',
    'sectors', coalesce((select jsonb_agg(jsonb_build_object('sector', sector, 'registered', n, 'sources', srcs) order by n desc) from (
        select e.sector, count(*) as n, jsonb_agg(distinct 'src:' || e.source_id) as srcs
          from public.establishments e
         where e.city_id = p_city and e.missing_since is null and e.status <> 'closed'
         group by e.sector) x), '[]'::jsonb));
$$;

create or replace function public.ai_search_establishments(p_city text, p_sector text, p_query text, p_limit integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'city', p_city, 'sector', p_sector, 'query', p_query,
    'note', 'Sólo establecimientos registrados en las fuentes; sin datos personales.',
    'total', (select count(*) from public.establishments e
               where e.city_id = p_city and e.missing_since is null and e.status <> 'closed'
                 and (p_sector is null or e.sector = p_sector)
                 and (p_query is null or e.name ilike '%' || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_') || '%')),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'ref', 'est:' || e.id, 'name', e.name, 'sector', e.sector, 'status', e.status,
        'category', coalesce(e.raw_attributes->>'amenity', e.raw_attributes->>'shop', e.raw_attributes->>'tourism', e.raw_attributes->>'category'),
        'lon', round(extensions.st_x(e.location)::numeric, 5), 'lat', round(extensions.st_y(e.location)::numeric, 5),
        'sourceRef', 'src:' || e.source_id, 'lastSeenAt', e.last_seen_at) order by e.name nulls last)
      from (select * from public.establishments e
             where e.city_id = p_city and e.missing_since is null and e.status <> 'closed'
               and (p_sector is null or e.sector = p_sector)
               and (p_query is null or e.name ilike '%' || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_') || '%')
             order by e.name nulls last
             limit least(greatest(coalesce(p_limit, 20), 1), 50)) e), '[]'::jsonb));
$$;

create or replace function public.ai_opportunities(p_city text, p_sector text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'note', 'Generadas por reglas deterministas; puntuaciones versionadas. Son hipótesis de estudio, no negocios garantizados.',
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'ref', 'opp:' || o.id, 'name', o.name, 'city', o.city_id, 'sector', o.sector, 'type', o.type,
      'description', o.description, 'category', o.category, 'status', o.status, 'staleSince', o.stale_since,
      'detectedNeed', o.detected_need, 'evidence', o.evidence, 'risks', o.risks,
      'scores', citypulse.latest_scores(o.id), 'analyzedAt', o.analyzed_at) order by o.city_id, o.sector), '[]'::jsonb))
  from public.opportunities o
  where o.status = 'open' and (p_city is null or o.city_id = p_city) and (p_sector is null or o.sector = p_sector);
$$;

create or replace function public.ai_data_status()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'ref', 'src:' || s.id, 'name', s.name, 'publisher', s.publisher, 'enabled', s.enabled,
    'updateFrequency', s.update_frequency, 'license', s.license,
    'lastRuns', (select coalesce(jsonb_agg(jsonb_build_object('ref', 'run:' || r.id, 'city', r.city_id, 'status', r.status, 'finishedAt', r.finished_at) order by r.city_id), '[]'::jsonb)
                   from (select distinct on (city_id) * from public.ingestion_runs
                          where source_id = s.id order by city_id, started_at desc nulls last) r))
    order by s.id), '[]'::jsonb)
  from public.sources s;
$$;

-- 3. Resolución de referencias: devuelve SÓLO las que existen, con una etiqueta legible.
create or replace function public.ai_resolve_refs(p_refs text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  with r as (
    select ref, kind, key, case when kind <> 'src' then key::uuid end as uid from (
    select distinct ref, split_part(ref, ':', 1) as kind, substr(ref, strpos(ref, ':') + 1) as key
      from unnest(p_refs) as ref
     where ref ~ '^((obs|est|opp|run):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|src:[a-z0-9_.-]{2,40})$') v
  ), found as (
    select r.ref, d.name || ' · ' || c.name || ' · ' || to_char(o.period_end, 'YYYY-MM-DD') || ' (' || s.name || ')' as label
      from r join public.indicator_observations o on r.kind = 'obs' and o.id = r.uid
      join public.indicator_definitions d on d.code = o.indicator_code
      join public.cities c on c.id = o.city_id
      join public.sources s on s.id = o.source_id
    union all
    select r.ref, coalesce(e.name, '(sin nombre)') || ' · ' || e.sector || ' · ' || c.name
      from r join public.establishments e on r.kind = 'est' and e.id = r.uid
      join public.cities c on c.id = e.city_id
    union all
    select r.ref, o.name || ' · ' || c.name
      from r join public.opportunities o on r.kind = 'opp' and o.id = r.uid
      join public.cities c on c.id = o.city_id
    union all
    select r.ref, 'Ejecución ' || i.source_id || coalesce(' · ' || i.city_id, '') || ' · ' || coalesce(to_char(i.finished_at, 'YYYY-MM-DD'), i.status::text)
      from r join public.ingestion_runs i on r.kind = 'run' and i.id = r.uid
    union all
    select r.ref, s.name || ' (' || s.publisher || ')'
      from r join public.sources s on r.kind = 'src' and s.id = r.key
  )
  select coalesce(jsonb_object_agg(ref, label), '{}'::jsonb) from found;
$$;

-- 4. Registro de ejecuciones
create or replace function public.ai_begin(p_conversation_id uuid, p_question text, p_model text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_conv uuid := p_conversation_id; v_run uuid; v_history jsonb;
begin
  if p_question is null or length(btrim(p_question)) = 0 or length(p_question) > 2000 then
    raise exception 'Pregunta vacía o demasiado larga' using errcode = '22023';
  end if;
  update public.agent_runs set status = 'failed', finished_at = now(), error = 'Ejecución abandonada: no finalizó en 10 minutos'
   where status in ('queued', 'running') and started_at < now() - interval '10 minutes';
  if v_conv is null then
    insert into public.assistant_conversations (title) values (left(btrim(p_question), 80)) returning id into v_conv;
  elsif not exists (select 1 from public.assistant_conversations where id = v_conv) then
    raise exception 'Conversación inexistente' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('role', role, 'text', coalesce(content->>'text', '')) order by id), '[]'::jsonb)
    into v_history
    from (select id, role, content from public.assistant_messages where conversation_id = v_conv order by id desc limit 6) m;
  insert into public.agent_runs (trigger, question, model, status, conversation_id)
  values ('assistant', p_question, p_model, 'running', v_conv) returning id into v_run;
  insert into public.assistant_messages (conversation_id, role, content, agent_run_id)
  values (v_conv, 'user', jsonb_build_object('text', p_question), v_run);
  update public.assistant_conversations set updated_at = now() where id = v_conv;
  return jsonb_build_object('conversationId', v_conv, 'runId', v_run, 'history', v_history);
end $$;

create or replace function public.ai_record_result(p_run_id uuid, p_task_id uuid, p_agent public.agent_id, p_input jsonb, p_output jsonb, p_status text, p_tool_calls jsonb, p_error text)
returns void language sql security invoker set search_path = '' as $$
  insert into public.agent_results (task_id, run_id, agent, input, output, status, tool_calls, error)
  values (p_task_id, p_run_id, p_agent, p_input, p_output, p_status, coalesce(p_tool_calls, '[]'::jsonb), p_error)
  on conflict (task_id) do nothing;
$$;

create or replace function public.ai_finish(p_run_id uuid, p_status public.run_status, p_plan jsonb, p_usage jsonb, p_error text, p_answer jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_conv uuid;
begin
  if p_status not in ('succeeded', 'partial', 'failed') then raise exception 'Estado final no válido: %', p_status; end if;
  update public.agent_runs set status = p_status, plan = p_plan, usage = p_usage, error = p_error, finished_at = now()
   where id = p_run_id and status = 'running'
  returning conversation_id into v_conv;
  if not found then raise exception 'La ejecución % no está en curso', p_run_id using errcode = 'P0002'; end if;
  if v_conv is not null then
    insert into public.assistant_messages (conversation_id, role, content, agent_run_id)
    values (v_conv, 'assistant',
            coalesce(p_answer, jsonb_build_object('text', 'No se pudo generar la respuesta: ' || coalesce(p_error, 'error desconocido'), 'refs', '[]'::jsonb, 'failed', true)),
            p_run_id);
    update public.assistant_conversations set updated_at = now() where id = v_conv;
  end if;
end $$;

-- 5. Permisos: herramientas y registro sólo para service_role (Edge Function).
grant execute on function citypulse.latest_scores(uuid) to service_role;
do $$
declare f text;
begin
  foreach f in array array[
    'public.ai_cities()', 'public.ai_latest_indicators(text, text)', 'public.ai_indicator_series(text, text, integer)',
    'public.ai_sector_counts(text)', 'public.ai_search_establishments(text, text, text, integer)',
    'public.ai_opportunities(text, text)', 'public.ai_data_status()', 'public.ai_resolve_refs(text[])',
    'public.ai_begin(uuid, text, text)',
    'public.ai_record_result(uuid, uuid, public.agent_id, jsonb, jsonb, text, jsonb, text)',
    'public.ai_finish(uuid, public.run_status, jsonb, jsonb, text, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 6. Versión de esquema.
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
    'schemaVersion', '20261227000000',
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
