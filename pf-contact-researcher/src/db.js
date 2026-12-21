// Almacenamiento local en SQLite (incluido en Node). Cada ficha se guarda en cuanto termina.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
create table if not exists businesses (
  id            text primary key,           -- citypulse:<uuid> | manual:<hash> | ejemplo:<n>
  origin        text not null check (origin in ('citypulse','manual','ejemplo')),
  example       integer not null default 0, -- 1 = negocio ficticio de ejemplo
  name          text not null,
  sector        text,
  category      text,
  city          text,
  street        text,
  number        text,
  postcode      text,
  lat           real,
  lon           real,
  website_hint  text,
  osm_ref       text,                        -- node/123 | way/123 | relation/123
  citypulse_ref text,                        -- est:<uuid>
  context_json  text not null default '{}',  -- necesidad (hipótesis de CITYPULSE), etc.
  imported_at   text not null,
  updated_at    text not null
);
create unique index if not exists businesses_osm on businesses(osm_ref) where osm_ref is not null;
create unique index if not exists businesses_cp on businesses(citypulse_ref) where citypulse_ref is not null;

create table if not exists tasks (
  id          text primary key,
  status      text not null check (status in ('pendiente','investigando','completado','parcial','error')),
  paused      integer not null default 0,
  force       integer not null default 0,
  requested_by text not null default 'interfaz',
  total       integer not null default 0,
  created_at  text not null,
  updated_at  text not null,
  finished_at text
);

create table if not exists task_items (
  task_id     text not null references tasks(id) on delete cascade,
  business_id text not null references businesses(id),
  position    integer not null,
  status      text not null check (status in ('pendiente','investigando','completado','parcial','error','reutilizado')),
  attempts    integer not null default 0,
  force       integer not null default 0,   -- 1 = investigar aunque la ficha siga vigente (reintentos)
  error       text,
  sources_json text,
  started_at  text,
  finished_at text,
  primary key (task_id, business_id)
);
create index if not exists task_items_status on task_items(status);

create table if not exists fichas (
  business_id   text primary key references businesses(id),
  data_json     text not null,
  researched_at text not null,
  expires_at    text not null,
  task_id       text,
  example       integer not null default 0
);

create table if not exists logs (
  id          integer primary key autoincrement,
  task_id     text,
  business_id text,
  level       text not null check (level in ('info','aviso','error')),
  message     text not null,
  at          text not null
);
create index if not exists logs_task on logs(task_id, id);

-- Negocios que no se deben volver a investigar (p. ej. pidieron que se borraran sus datos).
-- Solo se guardan referencias (id, est:<uuid>, node/123), nunca el nombre ni datos de contacto.
create table if not exists exclusions (
  key        text primary key,
  created_at text not null
);

create table if not exists usage (
  provider text not null,
  period   text not null,  -- AAAA-MM
  calls    integer not null default 0,
  primary key (provider, period)
);
`

export function openDb(dataDir) {
  let file = ':memory:'
  if (dataDir !== ':memory:') {
    fs.mkdirSync(dataDir, { recursive: true })
    file = path.join(dataDir, 'pf-contact-researcher.sqlite')
  }
  const db = new DatabaseSync(file)
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;')
  db.exec(SCHEMA)
  return db
}

export function tx(db, fn) {
  db.exec('begin immediate')
  try {
    const out = fn()
    db.exec('commit')
    return out
  } catch (e) {
    db.exec('rollback')
    throw e
  }
}
