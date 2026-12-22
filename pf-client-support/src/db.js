// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
// Cada consulta, borrador y documento lleva su client_id: los datos de cada cliente se leen siempre filtrados por él.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists clients (
  id           text primary key,
  name         text not null,
  sector       text,
  contact_name text,
  notes        text,
  source       text not null,
  external_ref text,
  example      integer not null default 0,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists projects (
  id           text primary key,
  client_id    text not null references clients(id),
  name         text not null,
  responsible_type text not null default 'persona',
  responsible  text,
  status       text not null default 'activo',
  source       text not null,
  external_ref text unique,
  example      integer not null default 0,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists docs (
  id           text primary key,
  client_id    text references clients(id),
  project_id   text references projects(id),
  title        text not null,
  body         text not null,
  authorized   integer not null default 0,
  authorized_by text,
  authorized_at text,
  version      integer not null default 1,
  source       text not null,
  example      integer not null default 0,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists tickets (
  id           text primary key,
  client_id    text not null references clients(id),
  project_id   text references projects(id),
  subject      text not null,
  channel      text not null,
  category     text not null,
  category_auto text not null,
  priority     text not null,
  priority_auto text not null,
  status       text not null,
  assignee_type text,
  assignee     text,
  missing_json text not null default '[]',
  similar_to   text,
  masked       integer not null default 0,
  version      integer not null default 1,
  example      integer not null default 0,
  created_by   text not null,
  created_at   text not null,
  updated_at   text not null,
  first_response_at text,
  resolved_at  text,
  resolution   text
);
create index if not exists tickets_client on tickets(client_id, status);
create table if not exists messages (
  id           integer primary key autoincrement,
  ticket_id    text not null references tickets(id),
  client_id    text not null,
  direction    text not null,
  body         text not null,
  draft_id     text,
  actor        text not null,
  at           text not null
);
create table if not exists drafts (
  id           text primary key,
  ticket_id    text not null references tickets(id),
  client_id    text not null,
  version      integer not null default 1,
  body         text not null,
  generator    text not null,
  sources_json text not null default '[]',
  missing_json text not null default '[]',
  warnings_json text not null default '[]',
  status       text not null,
  hash         text not null,
  quality_json text,
  approved_by  text,
  approved_at  text,
  approved_hash text,
  decision_note text,
  sent_by      text,
  sent_at      text,
  created_by   text not null,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists draft_versions (
  draft_id     text not null,
  version      integer not null,
  body         text not null,
  actor        text not null,
  reason       text,
  at           text not null,
  primary key (draft_id, version)
);
create table if not exists history (
  id           integer primary key autoincrement,
  ticket_id    text not null,
  client_id    text not null,
  action       text not null,
  detail       text,
  actor        text not null,
  at           text not null
);
create index if not exists history_ticket on history(ticket_id);
create table if not exists authorizer (id integer primary key check (id = 1), name text not null, salt text not null, hash text not null, created_at text not null);
create table if not exists auth_failures (at text not null);
create table if not exists model_usage (
  id integer primary key autoincrement, at text not null, model_id text not null, provider text not null, role text not null, task_id text,
  ok integer not null, input_tokens integer, output_tokens integer, cost_usd real not null default 0, detail text
);
create table if not exists status_events (
  id integer primary key autoincrement, agent_id text not null, task_id text, status text not null, current_activity text not null,
  progress integer not null, started_at text, updated_at text not null
);
create table if not exists logs (id integer primary key autoincrement, at text not null, task_id text, level text not null, message text not null);
`

export function openDb(dataDir) {
  const memory = dataDir === ':memory:'
  if (!memory) fs.mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(memory ? ':memory:' : path.join(dataDir, 'pf-client-support.sqlite'))
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;')
  db.exec(SCHEMA)
  // Columnas añadidas después de la v0.1 (correo preparado por PF EMAIL WRITER).
  const cols = db.prepare('pragma table_info(drafts)').all().map((c) => c.name)
  if (!cols.includes('email_subject')) db.exec('alter table drafts add column email_subject text')
  if (!cols.includes('writer_json')) db.exec('alter table drafts add column writer_json text')
  return db
}

// Transacción con anidamiento (savepoints): createTicket se puede llamar dentro de loadDemo o de una importación.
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
