// Persistencia en SQLite (node:sqlite). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists clients (
  id          text primary key,
  name        text not null,
  sector      text,
  location    text,
  website     text,
  notes       text,
  source      text not null,
  example     integer not null default 0,
  created_at  text not null,
  updated_at  text not null
);
create table if not exists campaigns (
  id            text primary key,
  client_id     text not null,
  title         text not null,
  briefing      text not null,
  analysis_json text not null,
  strategy_json text,
  seo_json      text,
  kpis_json     text not null default '[]',
  status        text not null,
  approval      text not null default 'sin_enviar',
  start_date    text,
  end_date      text,
  budget_eur    real,
  pm_project_id text,
  example       integer not null default 0,
  requested_by  text not null,
  created_at    text not null,
  updated_at    text not null
);
create table if not exists competitors (
  id           text primary key,
  campaign_id  text not null,
  name         text not null,
  website      text,
  findings_json text not null default '[]',
  created_at   text not null
);
create table if not exists sources (
  id           text primary key,
  campaign_id  text,
  kind         text not null,
  reference    text not null,
  title        text,
  retrieved_at text not null,
  note         text
);
create table if not exists calendar_items (
  id          text primary key,
  campaign_id text not null,
  date        text not null,
  channel     text not null,
  format      text not null,
  pillar      text not null,
  topic       text not null,
  draft_id    text,
  status      text not null default 'planificado'
);
create index if not exists cal_campaign on calendar_items(campaign_id);
create table if not exists drafts (
  id           text primary key,
  campaign_id  text not null,
  item_id      text,
  channel      text not null,
  kind         text not null,
  content_json text not null,
  checks_json  text not null,
  origin       text not null,
  status       text not null,
  version      integer not null default 1,
  review_json  text,
  approved_by  text,
  approved_at  text,
  created_at   text not null,
  updated_at   text not null
);
create index if not exists drafts_campaign on drafts(campaign_id);
create table if not exists metrics (
  id          integer primary key autoincrement,
  campaign_id text not null,
  date        text not null,
  channel     text not null,
  metric      text not null,
  value       real not null,
  source      text not null,
  created_at  text not null
);
create index if not exists metrics_campaign on metrics(campaign_id);
create table if not exists authorizations (
  id          text primary key,
  campaign_id text not null,
  target_id   text,
  kind        text not null,
  description text not null,
  amount_eur  real,
  status      text not null,
  requested_by text not null,
  decided_by  text,
  note        text,
  created_at  text not null,
  decided_at  text
);
create table if not exists handoffs (
  id          text primary key,
  campaign_id text not null,
  agent       text not null,
  kind        text not null,
  payload_json text not null,
  status      text not null,
  result_json text,
  created_at  text not null,
  updated_at  text not null
);
create table if not exists history (
  id          integer primary key autoincrement,
  campaign_id text,
  actor       text not null,
  action      text not null,
  detail      text,
  at          text not null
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
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-marketing.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
  return db
}
