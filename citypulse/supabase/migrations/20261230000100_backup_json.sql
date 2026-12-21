-- ============================================================================
-- Copia de seguridad en JSON, guardada a diario en la rama `citypulse-backups` del
-- repositorio por el flujo `.github/workflows/citypulse-backup.yml`. La propietaria
-- aceptó (2026-12-21) que la copia sea pública.
--
-- backup_export(): lo que puede leer un visitante (anon): las mismas tablas que ya son
--   públicas. Quedan fuera:
--   - app_admins;
--   - las claves de la API y su auditoría: se vuelven a crear tras restaurar;
--   - Auth, Vault y los archivos de Storage (PDF regenerables e instantáneas en bruto).
--   Las geometrías salen como EWKB hexadecimal para que la restauración sea exacta.
--   Las filas van ordenadas por clave primaria, para que los cambios diarios en git
--   sean pequeños.
-- backup_import(): sólo service_role o el editor SQL. Vacía las tablas de la copia y las
--   carga sin disparadores (session_replication_role = replica, igual que
--   scripts/restore.sh). Uso: scripts/restore-json.sh. Probado en npm run db:restore-test.
-- ============================================================================

create or replace function citypulse.backup_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'cities', 'sources', 'indicator_definitions', 'zones', 'ingestion_runs', 'ingestion_schedules', 'raw_snapshots',
    'establishments', 'establishment_versions', 'establishment_links', 'indicator_observations',
    'scoring_runs', 'agent_runs', 'agent_results', 'opportunities', 'opportunity_versions', 'opportunity_scores',
    'reports', 'notifications', 'app_settings'
  ]::text[];
$$;

create or replace function public.backup_export()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  t text; geo text; pk text; rows jsonb; tables jsonb := '{}'::jsonb; counts jsonb := '{}'::jsonb;
begin
  foreach t in array citypulse.backup_tables() loop
    select coalesce(string_agg(format(' || jsonb_build_object(%L, (r.%I)::text)', a.attname, a.attname), ''), '')
      into geo
      from pg_attribute a
     where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
       and a.atttypid = 'extensions.geometry'::regtype;
    select string_agg(format('r.%I', a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum))
      into pk
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
     where i.indrelid = format('public.%I', t)::regclass and i.indisprimary;
    execute format('select coalesce(jsonb_agg(to_jsonb(r)%s order by %s), ''[]''::jsonb) from public.%I r', geo, coalesce(pk, '1'), t)
      into rows;
    tables := tables || jsonb_build_object(t, rows);
    counts := counts || jsonb_build_object(t, jsonb_array_length(rows));
  end loop;
  return jsonb_build_object(
    'meta', jsonb_build_object('format', 'citypulse-backup/1', 'schemaVersion', public.system_status()->>'schemaVersion',
                               'exportedAt', now(), 'counts', counts),
    'tables', tables);
end $$;

create or replace function public.backup_import(p_backup jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare t text; c record; n int; counts jsonb := '{}'::jsonb;
begin
  if p_backup->'meta'->>'format' is distinct from 'citypulse-backup/1' or jsonb_typeof(p_backup->'tables') <> 'object' then
    raise exception 'No es una copia de CITYPULSE (formato citypulse-backup/1)' using errcode = '22023';
  end if;
  perform set_config('session_replication_role', 'replica', true);
  foreach t in array citypulse.backup_tables() loop
    if p_backup->'tables' ? t then execute format('delete from public.%I', t); end if;
  end loop;
  foreach t in array citypulse.backup_tables() loop
    continue when not (p_backup->'tables' ? t);
    execute format('insert into public.%1$I overriding system value select * from jsonb_populate_recordset(null::public.%1$I, $1)', t)
      using p_backup->'tables'->t;
    get diagnostics n = row_count;
    counts := counts || jsonb_build_object(t, n);
    for c in
      select a.attname from pg_attribute a
       where a.attrelid = format('public.%I', t)::regclass and a.attidentity <> '' and not a.attisdropped
    loop
      execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)',
                     format('public.%I', t), c.attname, c.attname, t);
    end loop;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  return jsonb_build_object('restored', counts, 'fromSchemaVersion', p_backup->'meta'->>'schemaVersion',
                            'exportedAt', p_backup->'meta'->>'exportedAt');
end $$;

revoke all on function citypulse.backup_tables() from public;
revoke all on function public.backup_export() from public;
revoke all on function public.backup_import(jsonb) from public, anon, authenticated;
grant execute on function citypulse.backup_tables() to anon, authenticated, service_role;
grant execute on function public.backup_export() to anon, authenticated, service_role;
grant execute on function public.backup_import(jsonb) to service_role;
