// Base de datos local (SQLite integrado en Node 22).
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
-- Una solicitud de envío = una copia fija de un borrador aprobado en PF EMAIL WRITER.
-- El contenido nunca se modifica aquí: este agente no redacta.
create table if not exists sends (
  id              text primary key,
  business_id     text not null,
  draft_id        text not null,
  draft_version   integer not null,
  recipient       text not null,
  subject         text not null,
  body            text not null,
  writer_hash     text not null,
  writer_approval text not null,              -- registro de aprobación del Writer (JSON)
  example         integer not null default 0,
  status          text not null,              -- pendiente_aprobacion | aprobado | bloqueado | enviando | enviado | error | incierto
  reasons_json    text not null default '[]',
  permission_id   text,
  account_fp      text,
  send_hash       text,                        -- lo que aprueban las personas (contenido + permiso + cuenta)
  requested_by    text not null,
  provider        text,
  simulated       integer,
  provider_id     text,
  provider_json   text,
  attempt_at      text,
  sent_at         text,
  created_at      text not null,
  updated_at      text not null
);
create index if not exists sends_draft on sends(draft_id);
create index if not exists sends_recipient on sends(recipient);

-- Aprobación humana: una por rol (usuario y adulto responsable), ligada al send_hash.
create table if not exists approvals (
  send_id     text not null,
  role        text not null,
  name        text not null,
  send_hash   text not null,
  approved_at text not null,
  revoked_at  text
);

-- Personas que pueden aprobar. Solo se configuran desde la consola del servidor (npm run aprobadores).
create table if not exists approvers (
  role       text primary key,                 -- usuario | adulto
  name       text not null,
  salt       text not null,
  hash       text not null,
  created_at text not null
);
create table if not exists approver_failures (
  role text not null,
  at   text not null
);

-- Constancia del permiso para recibir comunicaciones (LSSI art. 21).
create table if not exists consents (
  id           text primary key,
  email        text not null,
  business_id  text,
  type         text not null,                  -- solicitud_expresa | consentimiento_previo | relacion_contractual
  evidence     text not null,
  obtained_at  text not null,
  recorded_by  text not null,
  example      integer not null default 0,
  created_at   text not null,
  withdrawn_at text
);
create index if not exists consents_email on consents(email);

-- Bajas: solo el hash del correo.
create table if not exists suppressions (
  email_hash text primary key,
  reason     text not null,
  created_at text not null
);

-- Autorización de la cuenta de envío (por huella: proveedor + remitente + clave).
create table if not exists account_auth (
  fingerprint   text not null,
  authorized_at text not null,
  authorized_by text not null,
  revoked_at    text
);

create table if not exists tasks (
  id           text primary key,
  type         text not null,
  status       text not null,
  requested_by text not null,
  result_json  text not null,
  created_at   text not null
);

create table if not exists events (
  id      integer primary key autoincrement,
  at      text not null,
  send_id text,
  action  text not null,
  detail  text not null,
  actor   text not null
);
`

export function openDb(dir) {
  let file = ':memory:'
  if (dir !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true })
    file = path.join(dir, 'pf-email-sender.sqlite')
  }
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('pragma journal_mode = wal')
  db.exec(SCHEMA)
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
