// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists projects (
  id            text primary key,
  title         text not null,
  request       text not null,
  type          text not null,
  client        text,
  status        text not null,
  priority      text not null,
  start_date    text not null,
  deadline      text,
  budget_eur    real,
  plan_origin   text not null,
  plan_notes    text,
  requirements_json text not null,
  quality_approved integer not null default 0,
  example       integer not null default 0,
  requested_by  text not null,
  created_at    text not null,
  updated_at    text not null,
  closed_at     text
);
create table if not exists tasks (
  id            text primary key,
  project_id    text not null,
  parent_id     text,
  key           text not null,
  seq           integer not null,
  title         text not null,
  description   text,
  kind          text not null,
  capability    text not null,
  agent         text not null,
  assign_reason text,
  status        text not null,
  priority      text not null,
  hours         real not null,
  work_type     text,
  requires_auth text,
  external_cost_key text,
  deps_json     text not null default '[]',
  planned_start text,
  planned_end   text,
  due_date      text,
  progress      integer not null default 0,
  attempts      integer not null default 0,
  round         integer not null default 0,
  blocker       text,
  result_json   text,
  review_json   text,
  actual_hours  real,
  actual_cost_eur real,
  last_update   text,
  started_at    text,
  finished_at   text,
  created_at    text not null,
  unique (project_id, key)
);
create index if not exists tasks_project on tasks(project_id);
create index if not exists tasks_status on tasks(status);
create table if not exists authorizations (
  id          text primary key,
  project_id  text not null,
  task_id     text,
  kind        text not null,
  description text not null,
  amount_eur  real,
  status      text not null,
  decided_by  text,
  note        text,
  created_at  text not null,
  decided_at  text
);
create table if not exists decisions (
  id          integer primary key autoincrement,
  project_id  text not null,
  kind        text not null,
  title       text not null,
  detail      text,
  impact_json text,
  by          text not null,
  at          text not null
);
create table if not exists history (
  id         integer primary key autoincrement,
  project_id text not null,
  task_id    text,
  actor      text not null,
  action     text not null,
  detail     text,
  at         text not null
);
create index if not exists history_project on history(project_id);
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
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-project-manager.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
  return db
}
