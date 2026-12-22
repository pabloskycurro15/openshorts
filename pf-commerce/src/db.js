// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists opportunities (
  id            text primary key,
  dedupe_key    text not null unique,
  name          text not null,
  municipality  text,
  sector        text,
  example       integer not null default 0,
  source        text not null,
  source_ref    text,
  business_json text not null,
  status        text not null,
  score         integer,
  score_json    text,
  service       text,
  service_json  text,
  next_step     text,
  next_step_at  text,
  discard_reason text,
  task_id       text,
  created_at    text not null,
  updated_at    text not null
);
create index if not exists opp_status on opportunities(status);
create table if not exists opportunity_keys (
  key            text primary key,
  opportunity_id text not null
);
create table if not exists notes (
  id             integer primary key autoincrement,
  opportunity_id text not null,
  at             text not null,
  author         text not null,
  text           text not null
);
create table if not exists status_history (
  id             integer primary key autoincrement,
  opportunity_id text not null,
  at             text not null,
  from_status    text,
  to_status      text not null,
  actor          text not null,
  reason         text
);
create table if not exists proposals (
  id             text primary key,
  opportunity_id text not null,
  version        integer not null,
  service        text not null,
  content_json   text not null,
  generator      text not null,
  created_at     text not null
);
create table if not exists tasks (
  id           text primary key,
  type         text not null,
  status       text not null,
  request_json text not null,
  steps_json   text not null,
  current      text,
  progress     integer not null default 0,
  report_json  text,
  error        text,
  requested_by text not null,
  external_ref text,
  attempts     integer not null default 0,
  started_at   text,
  finished_at  text,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists actions (
  id             text primary key,
  opportunity_id text not null,
  type           text not null,
  detail         text,
  status         text not null,
  requested_by   text not null,
  authorized_by  text,
  authorized_at  text,
  result_json    text,
  created_at     text not null,
  updated_at     text not null
);
create table if not exists authorizer (
  id         integer primary key check (id = 1),
  name       text not null,
  salt       text not null,
  hash       text not null,
  created_at text not null
);
create table if not exists auth_failures (
  at text not null
);
create table if not exists model_usage (
  id            integer primary key autoincrement,
  at            text not null,
  model_id      text not null,
  provider      text not null,
  role          text not null,
  task_id       text,
  ok            integer not null,
  input_tokens  integer,
  output_tokens integer,
  cost_usd      real,
  detail        text
);
create table if not exists status_events (
  id               integer primary key autoincrement,
  agent_id         text not null,
  task_id          text,
  status           text not null,
  current_activity text not null,
  progress         integer not null,
  started_at       text,
  updated_at       text not null
);
create table if not exists logs (
  id      integer primary key autoincrement,
  at      text not null,
  task_id text,
  level   text not null,
  message text not null
);
-- PF PROPOSALS: necesidades verificadas, estado de la propuesta formal y su historial.
-- Las versiones del documento se guardan en «proposals» (columnas doc_json y hash).
create table if not exists needs (
  id             text primary key,
  opportunity_id text not null,
  text           text not null,
  service        text,
  source         text not null,
  status         text not null,
  verified_by    text,
  verified_at    text,
  created_by     text not null,
  created_at     text not null,
  updated_at     text not null
);
create index if not exists needs_opp on needs (opportunity_id);
create table if not exists proposal_state (
  opportunity_id   text primary key,
  status           text not null,
  current_version  integer not null,
  quality_json     text,
  approved_version integer,
  approved_hash    text,
  approved_by      text,
  approved_at      text,
  sent_json        text,
  decision_json    text,
  pm_json          text,
  updated_at       text not null
);
create table if not exists proposal_history (
  id             integer primary key autoincrement,
  opportunity_id text not null,
  at             text not null,
  version        integer,
  action         text not null,
  actor          text not null,
  detail         text
);
create table if not exists settings (
  key   text primary key,
  value text not null
);
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-commerce.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
  // Migración: columnas de PF PROPOSALS en bases de datos creadas antes del módulo.
  const cols = db.prepare('pragma table_info(proposals)').all().map((c) => c.name)
  if (!cols.includes('doc_json')) db.exec('alter table proposals add column doc_json text')
  if (!cols.includes('hash')) db.exec('alter table proposals add column hash text')
  return db
}

export function tx(db, fn) {
  db.exec('begin immediate')
  try {
    const r = fn()
    db.exec('commit')
    return r
  } catch (e) {
    db.exec('rollback')
    throw e
  }
}
