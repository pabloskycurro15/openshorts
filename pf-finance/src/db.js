// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR. Importes en céntimos (integer); IA en microdólares.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists clients (
  id           text primary key,
  name         text not null,
  sector       text,
  location     text,
  notes        text,
  source       text not null,
  external_ref text,
  example      integer not null default 0,
  created_at   text not null,
  updated_at   text not null
);
create table if not exists projects (
  id                  text primary key,
  name                text not null,
  client_id           text,
  status              text not null,
  budget_income_cents integer,
  budget_cost_cents   integer,
  start_date          text,
  end_date            text,
  notes               text,
  source              text not null,
  external_ref        text,
  pm_ref_json         text,
  example             integer not null default 0,
  created_at          text not null,
  updated_at          text not null
);
create table if not exists movements (
  id             text primary key,
  kind           text not null check (kind in ('ingreso', 'gasto')),
  status         text not null,
  amount_cents   integer not null check (amount_cents > 0),
  vat_pct        integer,
  date           text not null,
  due_date       text,
  paid_date      text,
  category       text not null,
  project_id     text,
  client_id      text,
  counterparty   text,
  concept        text not null,
  invoice_ref    text,
  covers_month   text,
  estimate       integer not null default 0,
  estimate_basis text,
  source         text not null,
  source_ref     text unique,
  voided         integer not null default 0,
  void_reason    text,
  version        integer not null default 1,
  example        integer not null default 0,
  created_by     text not null,
  created_at     text not null,
  updated_at     text not null
);
create index if not exists movements_project on movements(project_id);
create index if not exists movements_date on movements(date);
create table if not exists budgets (
  id           text primary key,
  scope        text not null,
  ref          text not null,
  month        text not null,
  amount_cents integer not null check (amount_cents > 0),
  example      integer not null default 0,
  created_at   text not null,
  unique (scope, ref, month)
);
create table if not exists ai_usage (
  id            text primary key,
  agent         text not null,
  model         text not null,
  provider      text not null,
  date          text not null,
  calls         integer,
  input_tokens  integer,
  output_tokens integer,
  micros        integer not null check (micros >= 0),
  project_id    text,
  source        text not null,
  ref           text not null unique,
  baseline      integer not null default 0,
  example       integer not null default 0,
  created_at    text not null
);
create table if not exists ai_snapshots (
  agent      text not null,
  model      text not null,
  role       text not null,
  micros     integer not null,
  calls      integer not null,
  updated_at text not null,
  primary key (agent, model, role)
);
create table if not exists dismissed_duplicates (
  pair   text primary key,
  by     text not null,
  reason text,
  at     text not null
);
create table if not exists closed_months (
  month text primary key,
  by    text not null,
  at    text not null
);
create table if not exists reports (
  id           text primary key,
  scope        text not null,
  period       text,
  project_id   text,
  content_json text not null,
  hash         text not null,
  status       text not null,
  reviewed_by  text,
  reviewed_at  text,
  review_note  text,
  example      integer not null default 0,
  created_by   text not null,
  created_at   text not null
);
create table if not exists jobs (
  id           text primary key,
  type         text not null,
  status       text not null,
  result_json  text,
  error        text,
  requested_by text not null,
  started_at   text not null,
  finished_at  text
);
create table if not exists changes (
  id          integer primary key autoincrement,
  entity      text not null,
  entity_id   text not null,
  action      text not null,
  before_json text,
  after_json  text,
  actor       text not null,
  reason      text,
  at          text not null
);
create index if not exists changes_entity on changes(entity, entity_id);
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
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-finance.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
  return db
}
