// Base de datos local (SQLite integrado en Node 22). Un archivo en DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
-- Negocios recibidos (ficha normalizada de PF CONTACT RESEARCHER). Solo lo necesario para redactar.
create table if not exists businesses (
  id          text primary key,
  example     integer not null default 0,
  data_json   text not null,
  imported_at text not null,
  updated_at  text not null
);

-- Un borrador por negocio y servicio. El contenido vive en draft_versions.
create table if not exists drafts (
  id              text primary key,
  business_id     text not null,
  service_id      text not null,
  language        text not null,
  status          text not null,              -- borrador | pendiente_revision | aprobado | descartado
  current_version integer not null,
  example         integer not null default 0,
  task_id         text,
  created_at      text not null,
  updated_at      text not null
);
create index if not exists drafts_business on drafts(business_id, service_id);

-- Cada edición crea una versión nueva. Nunca se reescribe una versión.
create table if not exists draft_versions (
  draft_id    text not null,
  version     integer not null,
  recipient   text not null,
  subject     text not null,
  body        text not null,
  hash        text not null,                   -- sha256 de {recipient, subject, body}
  generator   text not null,                   -- plantilla | modelo:<id> | manual | edicion
  checks_json text not null,
  author      text not null,
  created_at  text not null,
  primary key (draft_id, version)
);

-- Aprobación ligada a una versión y a su hash. Si el borrador cambia, la aprobación deja de valer.
create table if not exists approvals (
  draft_id     text not null,
  version      integer not null,
  hash         text not null,
  approved_by  text not null,
  approved_at  text not null,
  acknowledged text not null default '[]',     -- avisos que se aceptaron al aprobar
  revoked_at   text,
  primary key (draft_id, version)
);

create table if not exists tasks (
  id           text primary key,
  status       text not null,
  requested_by text not null,
  params_json  text not null,
  total        integer not null,
  created_at   text not null,
  updated_at   text not null,
  finished_at  text
);

create table if not exists task_items (
  task_id     text not null,
  position    integer not null,
  business_id text not null,
  status      text not null,                   -- pendiente | redactando | completado | omitido | error
  draft_id    text,
  message     text,
  finished_at text,
  primary key (task_id, position)
);

create table if not exists events (
  id       integer primary key autoincrement,
  at       text not null,
  draft_id text,
  task_id  text,
  action   text not null,
  detail   text not null,
  actor    text not null
);
create index if not exists events_draft on events(draft_id);

-- Modelos de IA registrados (p. ej. por JARVIS). El token nunca se guarda aquí: solo el nombre
-- de la variable de entorno que lo contiene.
create table if not exists models (
  id         text primary key,
  label      text not null,
  endpoint   text not null,
  token_env  text,
  created_at text not null
);

-- Correos de soporte (respuestas a clientes) preparados para PF CLIENT SUPPORT. Tabla aparte: no son
-- borradores comerciales, no tienen destinatario ni aprobación aquí y no salen en /v1/drafts/export.
create table if not exists support_emails (
  id            text primary key,
  source_agent  text not null,
  ref           text not null,
  client_name   text not null,
  language      text not null,
  subject       text not null,
  body          text not null,
  hash          text not null,
  generator     text not null,
  checks_json   text not null,
  notes_json    text not null,
  sources_count integer not null,
  example       integer not null default 0,
  requested_by  text not null,
  created_at    text not null
);
create index if not exists support_ref on support_emails(ref);

create table if not exists settings (
  key   text primary key,
  value text not null
);
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-email-writer.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec('pragma foreign_keys = on')
  db.exec(SCHEMA)
  return db
}

export function tx(db, fn) {
  db.exec('begin')
  try {
    const r = fn()
    db.exec('commit')
    return r
  } catch (e) {
    db.exec('rollback')
    throw e
  }
}
