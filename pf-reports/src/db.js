// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists projects (
  id          text primary key,
  name        text not null,
  norm_key    text not null,
  example     integer not null default 0,
  created_at  text not null,
  updated_at  text not null
);
-- Cómo se llama el proyecto en cada agente (identificador y nombre). Sirve para unificar.
create table if not exists project_aliases (
  project_id  text not null references projects(id) on delete cascade,
  agent       text not null,
  ref         text,
  name        text,
  method      text not null,
  created_at  text not null
);
create unique index if not exists ux_alias_ref on project_aliases(agent, ref) where ref is not null;
create index if not exists ix_alias_project on project_aliases(project_id);

-- Resultados estructurados recibidos (push) o leídos (pull) de los agentes. Nunca se modifican: una versión nueva
-- de un mismo resultado (agente + tipo + referencia) sustituye a la anterior, que se conserva para el historial.
create table if not exists results (
  id            text primary key,
  source_agent  text not null,
  kind          text not null,
  origin        text not null,
  external_ref  text not null,
  scope         text not null,
  project_id    text references projects(id) on delete set null,
  project_hint  text,
  link_method   text,
  title         text not null,
  produced_at   text not null,
  received_at   text not null,
  period_start  text,
  period_end    text,
  facts_json    text not null,
  items_json    text not null,
  tables_json   text not null,
  series_json   text not null,
  sources_json  text not null,
  notes_json    text not null,
  data_hash     text not null,
  masked        integer not null default 0,
  example       integer not null default 0,
  superseded_by text,
  requested_by  text not null
);
create index if not exists ix_results_key on results(source_agent, kind, external_ref);
create index if not exists ix_results_project on results(project_id);

create table if not exists templates (
  id          text primary key,
  name        text not null,
  type        text not null,
  title       text not null,
  sections_json text not null,
  options_json  text not null,
  version     integer not null default 1,
  builtin     integer not null default 0,
  updated_at  text not null,
  updated_by  text not null
);

create table if not exists reports (
  id               text primary key,
  type             text not null,
  scope_key        text not null,
  project_id       text references projects(id) on delete set null,
  period_start     text,
  period_end       text,
  template_id      text not null,
  title            text not null,
  status           text not null,
  current_version  integer not null default 0,
  approved_version integer,
  approved_hash    text,
  approved_by      text,
  approved_at      text,
  example          integer not null default 0,
  created_at       text not null,
  updated_at       text not null,
  requested_by     text not null
);
create unique index if not exists ux_reports_scope on reports(type, scope_key, template_id, coalesce(period_start, ''), coalesce(period_end, ''));

create table if not exists report_versions (
  report_id     text not null references reports(id) on delete cascade,
  version       integer not null,
  content_json  text not null,
  hash          text not null,
  input_hash    text not null,
  template_version integer not null,
  change_json   text not null,
  generated_by  text not null,
  created_at    text not null,
  primary key (report_id, version)
);

create table if not exists report_history (
  id        integer primary key autoincrement,
  report_id text not null,
  action    text not null,
  version   integer,
  detail    text,
  actor     text not null,
  at        text not null
);
create index if not exists ix_history_report on report_history(report_id);

create table if not exists tasks (
  id           text primary key,
  external_id  text,
  type         text not null,
  input_json   text not null,
  status       text not null,
  progress     integer not null default 0,
  current      text,
  result_json  text,
  error        text,
  requested_by text not null,
  created_at   text not null,
  started_at   text,
  finished_at  text
);

create table if not exists sync_runs (
  id        integer primary key autoincrement,
  agent     text not null,
  at        text not null,
  ok        integer not null,
  received  integer not null default 0,
  new_count integer not null default 0,
  error     text
);

create table if not exists status_events (
  id integer primary key autoincrement, agent_id text not null, task_id text, status text not null,
  current_activity text not null, progress integer not null, started_at text, updated_at text not null
);
create table if not exists authorizer (id integer primary key check (id = 1), name text not null, salt text not null, hash text not null, created_at text not null);
create table if not exists auth_failures (at text not null);
create table if not exists logs (id integer primary key autoincrement, at text not null, task_id text, level text not null, message text not null);
`

export function openDb(dataDir) {
  const memory = dataDir === ':memory:'
  if (!memory) fs.mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(memory ? ':memory:' : path.join(dataDir, 'pf-reports.sqlite'))
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;')
  db.exec(SCHEMA)
  return db
}

// Transacción con anidamiento (savepoints).
const depth = new WeakMap()
export function tx(db, fn) {
  const d = depth.get(db) ?? 0
  const sp = `sp${d}`
  db.exec(d ? `savepoint ${sp}` : 'begin')
  depth.set(db, d + 1)
  try {
    const out = fn()
    db.exec(d ? `release ${sp}` : 'commit')
    return out
  } catch (e) {
    db.exec(d ? `rollback to ${sp}; release ${sp}` : 'rollback')
    throw e
  } finally {
    depth.set(db, d)
  }
}
