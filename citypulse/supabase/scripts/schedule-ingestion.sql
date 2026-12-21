-- ============================================================================
-- Programación de la ingesta (SÓLO en Supabase; no es una migración porque usa
-- pg_cron, pg_net y Vault, que no existen en el entorno local de pruebas).
-- Idempotente: se puede volver a ejecutar tras cambiar `ingestion_schedules`
-- o al añadir una ciudad.
--
-- Uso: SQL Editor (rol postgres). Sustituir TU_REF por la referencia del proyecto
-- la PRIMERA vez (después se lee de Vault).
-- ============================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Secretos en Vault, generados DENTRO de la base de datos: nunca en el repositorio.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'citypulse_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'citypulse_cron_secret',
                                'Autenticación pg_cron → Edge Function ingest');
  end if;
  -- Secreto del envío desde GitHub Actions (fuente osm.geofabrik). Copiarlo al secreto
  -- CITYPULSE_PUSH_SECRET del repositorio (ver docs/fase-04-informe.md).
  if not exists (select 1 from vault.secrets where name = 'citypulse_push_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'citypulse_push_secret',
                                'Autenticación GitHub Actions → Edge Function ingest (osm.geofabrik)');
  end if;
  if not exists (select 1 from vault.secrets where name = 'citypulse_project_url') then
    perform vault.create_secret('https://TU_REF.supabase.co', 'citypulse_project_url', 'URL base del proyecto');
  end if;
end $$;

-- Llamada asíncrona (pg_net) a la Edge Function. Devuelve el id de la petición.
create or replace function citypulse.invoke_ingest(p_source text, p_city text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'citypulse_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'citypulse_cron_secret';
  if v_url is null or v_secret is null or v_url like '%TU_REF%' then
    raise exception 'Faltan los secretos citypulse_project_url / citypulse_cron_secret en Vault';
  end if;
  return net.http_post(
    url := v_url || '/functions/v1/ingest',
    body := jsonb_build_object('source', p_source, 'city', p_city),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-citypulse-cron', v_secret),
    timeout_milliseconds := 150000);
end $$;
revoke all on function citypulse.invoke_ingest(text, text) from public, anon, authenticated;

-- Opportunity Radar (Edge Function `scoring`), mismo secreto de programación.
create or replace function citypulse.invoke_scoring()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'citypulse_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'citypulse_cron_secret';
  if v_url is null or v_secret is null or v_url like '%TU_REF%' then
    raise exception 'Faltan los secretos citypulse_project_url / citypulse_cron_secret en Vault';
  end if;
  return net.http_post(
    url := v_url || '/functions/v1/scoring',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-citypulse-cron', v_secret),
    timeout_milliseconds := 150000);
end $$;
revoke all on function citypulse.invoke_scoring() from public, anon, authenticated;
-- Martes 05:37 UTC: después de OSM (lunes, GitHub Actions) y del Registro de Turismo (martes 04:23/04:53).
-- Nombre con guion: el bucle de abajo sólo gestiona los trabajos «citypulse:<fuente>:<ciudad>».
select cron.schedule('citypulse-radar', '37 5 * * 2', 'select citypulse.invoke_scoring()');
-- Avisos (Fase 8): cambios relevantes y fuentes sin datos recientes. Diario 06:13 UTC,
-- después de las ingestas nocturnas. Sólo SQL: no llama a ninguna Edge Function.
select cron.schedule('citypulse-avisos', '13 6 * * *', 'select citypulse.scan_notifications()');

-- Sincroniza los trabajos de pg_cron con public.ingestion_schedules (sólo runner = 'pg_cron';
-- las de 'github_actions' se lanzan desde el repositorio).
do $$
declare s record; j record;
begin
  for s in select * from public.ingestion_schedules where runner = 'pg_cron' loop
    perform cron.schedule('citypulse:' || s.source_id || ':' || s.city_id, s.cron,
                          format('select citypulse.invoke_ingest(%L, %L)', s.source_id, s.city_id));
  end loop;
  for j in select jobname from cron.job where jobname like 'citypulse:%'
            and jobname not in (select 'citypulse:' || source_id || ':' || city_id from public.ingestion_schedules where runner = 'pg_cron') loop
    perform cron.unschedule(j.jobname);
  end loop;
end $$;

select jobname, schedule, command from cron.job where jobname like 'citypulse%' order by jobname;
