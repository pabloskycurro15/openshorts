// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists works (
  id text primary key, type text not null, title text not null, status text not null, current_version integer not null default 0,
  approved_version integer, approved_hash text, approved_by text, approved_at text, quality_json text, example integer not null default 0,
  requested_by text not null, created_at text not null, updated_at text not null
);
create table if not exists work_versions (
  work_id text not null references works(id) on delete cascade, version integer not null, input_json text not null, output_json text not null,
  hash text not null, created_by text not null, created_at text not null, primary key (work_id, version)
);
create table if not exists history (id integer primary key autoincrement, work_id text not null references works(id) on delete cascade, at text not null, version integer, action text not null, actor text not null, detail text);
create index if not exists ix_history on history(work_id);
create table if not exists tasks (
  id text primary key, external_id text, type text not null, work_id text, input_json text not null, quality integer not null default 0, status text not null,
  progress integer not null default 0, current text, steps_json text not null default '[]', result_json text, error text, requested_by text not null,
  example integer not null default 0, created_at text not null, started_at text, finished_at text
);
create unique index if not exists ux_tasks_external on tasks(external_id) where external_id is not null;
create table if not exists status_events (id integer primary key autoincrement, agent_id text not null, task_id text, status text not null, current_activity text not null, progress integer not null, started_at text, updated_at text not null);
create table if not exists authorizer (id integer primary key check (id = 1), name text not null, salt text not null, hash text not null, created_at text not null);
create table if not exists auth_failures (at text not null);
create table if not exists usage_counters (key text primary key, n integer not null);
create table if not exists model_usage (id integer primary key autoincrement, at text not null, model_id text not null, provider text not null, role text not null, task_id text, ok integer not null, input_tokens integer, output_tokens integer, cost_usd real not null, detail text);
create table if not exists logs (id integer primary key autoincrement, at text not null, task_id text, level text not null, message text not null);
`

export function openDb(dataDir, name = 'agente') {
  const memory = dataDir === ':memory:'
  if (!memory) fs.mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(memory ? ':memory:' : path.join(dataDir, `${name}.sqlite`))
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;')
  db.exec(SCHEMA)
  return db
}

export function tx(db, fn) {
  db.exec('begin')
  try {
    const out = fn()
    db.exec('commit')
    return out
  } catch (e) {
    db.exec('rollback')
    throw e
  }
}
