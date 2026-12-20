-- ============================================================================
-- CITYPULSE — Esquema inicial (Fase 1: diseño; se aplica en Fase 3)
-- Principios:
--   * Toda fila de datos lleva procedencia (fuente, fecha de obtención, fecha de
--     actualización en origen, id original, ciudad, tipo de dato).
--   * El histórico no se sobrescribe: observaciones de sólo inserción y tablas
--     *_versions alimentadas por trigger.
--   * RLS en todas las tablas. Acceso de lectura/escritura sólo para el
--     administrador (tabla app_admins). Las Edge Functions usan service_role.
--   * Puntuaciones: calculadas por código versionado, nunca por la IA.
-- ============================================================================

-- Extensiones en el esquema `extensions` (recomendación de Supabase: nada de
-- objetos de extensión en `public`, que la API expone).
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists citypulse;
-- Las tablas viven en `public` para usar la API de Supabase; las funciones
-- internas no expuestas viven en `citypulse`.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.data_nature as enum ('fact', 'estimate', 'hypothesis');
create type public.update_frequency as enum ('continuous','daily','weekly','monthly','quarterly','annual','irregular');
create type public.run_status as enum ('queued','running','succeeded','partial','failed');
create type public.score_kind as enum ('demand','competition','potential','evidence_quality');
create type public.opportunity_category as enum ('high','medium','low','insufficient_evidence');
create type public.agent_id as enum ('business_intelligence','need_detector','tourism_intelligence','competitor_analyst','geo_intelligence','trend_analyst');
create type public.notification_kind as enum ('data_updated','relevant_change','new_opportunity','connection_problem','update_error');

-- ---------------------------------------------------------------------------
-- Acceso: un único administrador (ampliable)
-- ---------------------------------------------------------------------------
create table public.app_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function citypulse.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function citypulse.is_admin() from public;
grant usage on schema citypulse to authenticated;
grant execute on function citypulse.is_admin() to authenticated;

-- Trigger genérico de updated_at
create or replace function citypulse.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Trigger que impide UPDATE/DELETE (tablas de sólo inserción)
create or replace function citypulse.forbid_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'La tabla % es de sólo inserción (histórico inmutable)', tg_table_name
    using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- Catálogo territorial
-- ---------------------------------------------------------------------------
create table public.cities (
  id               text primary key check (id ~ '^[a-z0-9-]+$'),
  name             text not null,
  ine_code         char(5) not null unique check (ine_code ~ '^\d{5}$'),
  province         text not null,
  osm_relation_id  bigint not null unique,
  boundary         geometry(MultiPolygon, 4326),   -- se carga desde OSM en Fase 4
  bbox             double precision[4] not null,
  created_at       timestamptz not null default now()
);

-- Zonas: barrios, núcleos, áreas definidas por el administrador o por fuentes
create table public.zones (
  id          uuid primary key default gen_random_uuid(),
  city_id     text not null references public.cities(id),
  name        text not null,
  kind        text not null check (kind in ('district','nucleus','census_section','custom','grid_cell')),
  geom        geometry(MultiPolygon, 4326) not null,
  source_id   text,                                   -- null si es custom
  original_id text,
  created_at  timestamptz not null default now(),
  unique (city_id, kind, name)
);
create index zones_geom_gix on public.zones using gist (geom);

-- ---------------------------------------------------------------------------
-- Fuentes, conectores e ingesta
-- ---------------------------------------------------------------------------
create table public.sources (
  id                text primary key check (id ~ '^[a-z0-9_.-]+$'),
  name              text not null,
  publisher         text not null,
  kind              text not null check (kind in ('official_statistics','open_geodata','public_registry','municipal','public_web','api')),
  homepage          text not null,
  license           text not null,
  attribution       text not null,
  update_frequency  public.update_frequency not null,
  terms_reviewed    boolean not null default false,
  terms_notes       text,
  enabled           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- No se puede activar un conector sin revisar las condiciones de uso
  constraint sources_enabled_requires_terms check (not enabled or terms_reviewed)
);
create trigger sources_touch before update on public.sources
  for each row execute function citypulse.touch_updated_at();

create table public.ingestion_runs (
  id               uuid primary key default gen_random_uuid(),
  source_id        text not null references public.sources(id),
  city_id          text references public.cities(id),
  status           public.run_status not null default 'queued',
  started_at       timestamptz,
  finished_at      timestamptz,
  records_seen     integer not null default 0,
  records_inserted integer not null default 0,
  records_updated  integer not null default 0,
  error            text,
  params           jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index ingestion_runs_source_idx on public.ingestion_runs (source_id, created_at desc);

-- Instantáneas en bruto (para reprocesar sin volver a descargar). El payload
-- grande se guarda en Storage; aquí sólo la referencia y su hash.
create table public.raw_snapshots (
  id               uuid primary key default gen_random_uuid(),
  ingestion_run_id uuid not null references public.ingestion_runs(id),
  storage_path     text not null,
  sha256           text not null,
  bytes            bigint not null,
  retrieved_at     timestamptz not null,
  unique (sha256, ingestion_run_id)
);

-- ---------------------------------------------------------------------------
-- Establecimientos (estado actual + versiones históricas)
-- ---------------------------------------------------------------------------
create table public.establishments (
  id                 uuid primary key default gen_random_uuid(),
  city_id            text not null references public.cities(id),
  name               text,
  sector             text not null,
  raw_attributes     jsonb not null default '{}'::jsonb,
  location           geometry(Point, 4326) not null,
  status             text not null default 'unknown' check (status in ('active','closed','unknown')),
  data_type          text not null default 'establishment',
  -- Procedencia
  source_id          text not null references public.sources(id),
  original_id        text,
  retrieved_at       timestamptz not null,
  source_updated_at  timestamptz,
  ingestion_run_id   uuid references public.ingestion_runs(id),
  -- Ciclo de vida en CITYPULSE
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  missing_since      timestamptz,   -- deja de aparecer en la fuente: NO implica cierre
  updated_at         timestamptz not null default now(),
  unique (source_id, original_id)
);
create index establishments_geom_gix on public.establishments using gist (location);
create index establishments_city_sector_idx on public.establishments (city_id, sector);
create index establishments_name_trgm on public.establishments using gin (name extensions.gin_trgm_ops);

create table public.establishment_versions (
  version_id        bigint generated always as identity primary key,
  establishment_id  uuid not null references public.establishments(id) on delete cascade,
  snapshot          jsonb not null,
  valid_from        timestamptz not null,
  valid_to          timestamptz not null default now()
);
create index establishment_versions_idx on public.establishment_versions (establishment_id, valid_to desc);

create or replace function citypulse.version_establishment()
-- SECURITY DEFINER: el histórico se escribe aunque el usuario no tenga permiso sobre *_versions.
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Sólo versionar cambios de contenido, no el simple "visto de nuevo".
  if (to_jsonb(old) - array['last_seen_at','updated_at','retrieved_at','ingestion_run_id'])
     is distinct from (to_jsonb(new) - array['last_seen_at','updated_at','retrieved_at','ingestion_run_id']) then
    insert into public.establishment_versions (establishment_id, snapshot, valid_from)
    values (old.id, to_jsonb(old), old.updated_at);
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger establishments_version before update on public.establishments
  for each row execute function citypulse.version_establishment();

create or replace function citypulse.forbid_delete_establishment()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Los establecimientos no se borran: use missing_since o status' using errcode = 'P0001';
end $$;
create trigger establishments_no_delete before delete on public.establishments
  for each row execute function citypulse.forbid_delete_establishment();

-- Enlaces de deduplicación entre fuentes (mismo negocio real)
create table public.establishment_links (
  a_id        uuid not null references public.establishments(id),
  b_id        uuid not null references public.establishments(id),
  method      text not null,          -- p. ej. 'name_trgm+distance<30m'
  confidence  numeric(4,3) not null check (confidence between 0 and 1),
  created_at  timestamptz not null default now(),
  primary key (a_id, b_id),
  check (a_id < b_id)
);

-- ---------------------------------------------------------------------------
-- Indicadores (histórico de sólo inserción)
-- ---------------------------------------------------------------------------
create table public.indicator_definitions (
  code        text primary key check (code ~ '^[a-z0-9_.]+$'),
  name        text not null,
  topic       text not null check (topic in ('population','economy','employment','tourism','accommodation','business','transport','services')),
  unit        text not null,
  description text not null
);

create table public.indicator_observations (
  id                 uuid primary key default gen_random_uuid(),
  indicator_code     text not null references public.indicator_definitions(code),
  city_id            text not null references public.cities(id),
  zone_id            uuid references public.zones(id),
  period_start       date not null,
  period_end         date not null,
  value              double precision not null,
  nature             public.data_nature not null,
  method             text,
  data_type          text not null default 'indicator',
  source_id          text not null references public.sources(id),
  original_id        text,
  retrieved_at       timestamptz not null,
  source_updated_at  timestamptz,
  ingestion_run_id   uuid references public.ingestion_runs(id),
  supersedes_id      uuid references public.indicator_observations(id),
  created_at         timestamptz not null default now(),
  check (period_start <= period_end),
  check (nature = 'fact' or method is not null)
);
create index indicator_obs_lookup on public.indicator_observations (indicator_code, city_id, period_start desc);
create unique index indicator_obs_one_current
  on public.indicator_observations (indicator_code, city_id, coalesce(zone_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start, period_end, source_id, retrieved_at);
create trigger indicator_obs_immutable before update or delete on public.indicator_observations
  for each row execute function citypulse.forbid_mutation();

-- Vista: última versión vigente de cada observación (no reemplazada)
create view public.indicator_latest with (security_invoker = true) as
select o.*
from public.indicator_observations o
where not exists (select 1 from public.indicator_observations n where n.supersedes_id = o.id);

-- ---------------------------------------------------------------------------
-- Oportunidades
-- ---------------------------------------------------------------------------
create table public.opportunities (
  id              uuid primary key default gen_random_uuid(),
  city_id         text not null references public.cities(id),
  zone_id         uuid references public.zones(id),
  sector          text not null,
  type            text not null check (type in ('service_gap','underserved_segment','seasonal','quality_gap','location_gap','trend')),
  name            text not null,
  description     text not null,
  detected_need   jsonb not null,     -- Claim
  evidence        jsonb not null check (jsonb_typeof(evidence) = 'array' and jsonb_array_length(evidence) > 0),
  data_used       jsonb not null,
  competitors     uuid[] not null default '{}',
  advantages      jsonb not null default '[]'::jsonb,
  risks           jsonb not null default '[]'::jsonb,
  barriers        jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  category        public.opportunity_category not null,
  analyzed_at     timestamptz not null,
  agent_run_id    uuid,
  status          text not null default 'open' check (status in ('open','dismissed','archived')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index opportunities_city_idx on public.opportunities (city_id, category);

create table public.opportunity_versions (
  version_id     bigint generated always as identity primary key,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  snapshot       jsonb not null,
  valid_from     timestamptz not null,
  valid_to       timestamptz not null default now()
);
create or replace function citypulse.version_opportunity()
-- SECURITY DEFINER: el histórico se escribe aunque el usuario no tenga permiso sobre *_versions.
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.opportunity_versions (opportunity_id, snapshot, valid_from)
  values (old.id, to_jsonb(old), old.updated_at);
  new.updated_at := now();
  return new;
end $$;
create trigger opportunities_version before update on public.opportunities
  for each row execute function citypulse.version_opportunity();

-- Puntuaciones: histórico de sólo inserción, una fila por cálculo
create table public.opportunity_scores (
  id              uuid primary key default gen_random_uuid(),
  opportunity_id  uuid not null references public.opportunities(id) on delete cascade,
  kind            public.score_kind not null,
  value           smallint check (value between 0 and 100),
  status          text not null check (status in ('computed','insufficient_data')),
  method_version  text not null,
  inputs          jsonb not null,
  missing_inputs  text[] not null default '{}',
  computed_at     timestamptz not null default now(),
  check ((status = 'computed' and value is not null) or (status = 'insufficient_data' and value is null and cardinality(missing_inputs) > 0))
);
create index opportunity_scores_idx on public.opportunity_scores (opportunity_id, kind, computed_at desc);
create trigger opportunity_scores_immutable before update or delete on public.opportunity_scores
  for each row execute function citypulse.forbid_mutation();

-- ---------------------------------------------------------------------------
-- IA: ejecuciones de agentes, hallazgos y conversaciones
-- ---------------------------------------------------------------------------
create table public.agent_runs (
  id            uuid primary key default gen_random_uuid(),
  trigger       text not null check (trigger in ('assistant','scheduled','manual','jarvis')),
  question      text not null,
  model         text not null,
  status        public.run_status not null default 'queued',
  plan          jsonb,                 -- tareas asignadas por el orquestador
  usage         jsonb,                 -- tokens/coste
  error         text,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz
);
alter table public.opportunities
  add constraint opportunities_agent_run_fk foreign key (agent_run_id) references public.agent_runs(id);

create table public.agent_results (
  task_id     uuid primary key,
  run_id      uuid not null references public.agent_runs(id) on delete cascade,
  agent       public.agent_id not null,
  input       jsonb not null,          -- AgentTask
  output      jsonb,                   -- AgentResult validado
  status      text not null check (status in ('ok','partial','failed')),
  created_at  timestamptz not null default now()
);
create index agent_results_run_idx on public.agent_results (run_id);

create table public.assistant_conversations (
  id          uuid primary key default gen_random_uuid(),
  title       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table public.assistant_messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.assistant_conversations(id) on delete cascade,
  role             text not null check (role in ('user','assistant')),
  content          jsonb not null,     -- bloques del modelo (texto, citas, refs)
  agent_run_id     uuid references public.agent_runs(id),
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Informes, notificaciones, ajustes
-- ---------------------------------------------------------------------------
create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('opportunity','comparison','sector','territorial','research')),
  title         text not null,
  params        jsonb not null default '{}'::jsonb,
  storage_path  text not null,        -- bucket privado `reports`
  sources_cited text[] not null default '{}',
  data_as_of    timestamptz not null,
  created_at    timestamptz not null default now()
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  kind        public.notification_kind not null,
  title       text not null,
  body        text,
  link        text,
  dedupe_key  text not null,          -- evita duplicados (p. ej. 'run_failed:ine.padron:2026-12-19')
  occurrences integer not null default 1,
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (dedupe_key)
);

-- Inserta o agrupa una notificación repetida en lugar de duplicarla
create or replace function citypulse.notify(p_kind public.notification_kind, p_title text, p_body text, p_link text, p_dedupe_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.notifications (kind, title, body, link, dedupe_key)
  values (p_kind, p_title, p_body, p_link, p_dedupe_key)
  on conflict (dedupe_key) do update
    set occurrences = public.notifications.occurrences + 1,
        last_seen_at = now(),
        read_at = null
  returning id into v_id;
  return v_id;
end $$;
revoke all on function citypulse.notify(public.notification_kind, text, text, text, text) from public;

create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
create trigger app_settings_touch before update on public.app_settings
  for each row execute function citypulse.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Capa de integración JARVIS (preparada, sin integración real)
-- Las credenciales se guardan como hash; la API las verifica en Edge Function.
-- ---------------------------------------------------------------------------
create table public.integration_clients (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  key_prefix   text not null unique,          -- primeros caracteres para identificar
  key_hash     text not null,                 -- hash SHA-256 de la clave completa
  scopes       text[] not null check (scopes <@ array['stats:read','opportunities:read','analysis:request','compare:read','data_status:read','reports:read']::text[]),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz
);
create table public.integration_audit_log (
  id          bigint generated always as identity primary key,
  client_id   uuid references public.integration_clients(id),
  endpoint    text not null,
  status_code smallint not null,
  created_at  timestamptz not null default now()
);
create trigger integration_audit_immutable before update or delete on public.integration_audit_log
  for each row execute function citypulse.forbid_mutation();

-- ---------------------------------------------------------------------------
-- RLS: activada en todas las tablas; sólo el administrador accede.
-- service_role (Edge Functions) omite RLS por diseño de Supabase.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'app_admins','cities','zones','sources','ingestion_runs','raw_snapshots',
    'establishments','establishment_versions','establishment_links',
    'indicator_definitions','indicator_observations',
    'opportunities','opportunity_versions','opportunity_scores',
    'agent_runs','agent_results','assistant_conversations','assistant_messages',
    'reports','notifications','app_settings','integration_clients','integration_audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Supabase concede por defecto ALL sobre tablas/funciones/secuencias de `public`
-- a anon y authenticated. Se revoca todo y se concede sólo lo necesario abajo.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
revoke all on all functions in schema citypulse from public, anon, authenticated;
grant execute on function citypulse.is_admin() to authenticated;

-- Lectura de todo para el administrador
do $$
declare t text;
begin
  foreach t in array array[
    'cities','zones','sources','ingestion_runs','raw_snapshots',
    'establishments','establishment_versions','establishment_links',
    'indicator_definitions','indicator_observations',
    'opportunities','opportunity_versions','opportunity_scores',
    'agent_runs','agent_results','assistant_conversations','assistant_messages',
    'reports','notifications','app_settings'
  ] loop
    execute format('create policy admin_select on public.%I for select to authenticated using ((select citypulse.is_admin()))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- El administrador ve su propia fila de app_admins (para que la UI sepa si es admin)
create policy self_select on public.app_admins for select to authenticated using (user_id = (select auth.uid()));
grant select on public.app_admins to authenticated;

-- Escrituras permitidas desde el cliente (todo lo demás: sólo Edge Functions)
create policy admin_write on public.zones for all to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()) and kind = 'custom');
grant insert, update, delete on public.zones to authenticated;

create policy admin_update on public.notifications for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant update (read_at) on public.notifications to authenticated;

create policy admin_update on public.opportunities for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant update (status) on public.opportunities to authenticated;

create policy admin_write on public.app_settings for all to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant insert, update on public.app_settings to authenticated;

create policy admin_write on public.sources for update to authenticated
  using ((select citypulse.is_admin())) with check ((select citypulse.is_admin()));
grant update (enabled, terms_reviewed, terms_notes) on public.sources to authenticated;

grant select on public.indicator_latest to authenticated;
-- integration_clients / integration_audit_log: sin acceso desde el cliente.
