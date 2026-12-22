// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists chains (
  id            text primary key,
  title         text not null,
  project       text,
  source_agent  text not null,
  work_type     text not null,
  status        text not null,
  max_rounds    integer not null,
  extra_rounds  integer not null default 0,
  example       integer not null default 0,
  request_json  text not null,
  human_json    text,
  created_at    text not null,
  updated_at    text not null
);
create table if not exists reviews (
  id              text primary key,
  chain_id        text not null,
  version         integer not null,
  status          text not null,
  source_task_id  text,
  submission_json text not null,
  depth           text not null,
  decision        text,
  score           integer,
  requirements_met integer,
  requires_human  integer not null default 0,
  result_json     text,
  progress        integer not null default 0,
  current         text,
  attempts        integer not null default 0,
  error           text,
  requested_by    text not null,
  created_at      text not null,
  started_at      text,
  finished_at     text,
  unique (chain_id, version)
);
create index if not exists reviews_chain on reviews(chain_id);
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
create index if not exists usage_task on model_usage(task_id);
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
    file = path.join(dir, 'pf-quality.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
  return db
}
