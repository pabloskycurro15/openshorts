import fs from 'node:fs';
import path from 'node:path';
import { Database } from './sqlite';

export type { Database };

/**
 * Migraciones en orden. Nunca editar una migración ya publicada: añadir una nueva.
 * La versión aplicada se guarda en PRAGMA user_version.
 */
const MIGRATIONS: string[] = [
  // 1 — auditoría (solo inserción), concesiones de permisos, aprobaciones, ajustes
  `
  CREATE TABLE audit_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    principal_kind TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    outcome TEXT NOT NULL,
    details TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    hash TEXT NOT NULL
  );
  CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
    BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;
  CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
    BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;

  CREATE TABLE permission_grants (
    id TEXT PRIMARY KEY,
    principal_kind TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('allow','ask')),
    granted_at TEXT NOT NULL,
    UNIQUE (principal_kind, principal_id, scope)
  );

  CREATE TABLE approvals (
    id TEXT PRIMARY KEY,
    principal_kind TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    args TEXT NOT NULL,
    scopes TEXT NOT NULL,
    risk TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 2 — secretos cifrados, conversaciones, mensajes y consumo de IA
  `
  CREATE TABLE secrets (
    name TEXT PRIMARY KEY,
    iv BLOB NOT NULL,
    tag BLOB NOT NULL,
    ciphertext BLOB NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE messages (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user','assistant')),
    content TEXT NOT NULL,
    raw TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX messages_conv ON messages(conversation_id, seq);

  CREATE TABLE ai_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    conversation_id TEXT,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    cache_read_tokens INTEGER NOT NULL,
    cache_write_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL
  );
  CREATE INDEX ai_usage_ts ON ai_usage(ts);
  `,
  // 3 — consumo de síntesis de voz externa
  `
  CREATE TABLE voice_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    provider TEXT NOT NULL,
    chars INTEGER NOT NULL
  );
  CREATE INDEX voice_usage_ts ON voice_usage(ts);
  `,
  // 4 — memoria: recuerdos, relaciones e índices de texto (palabras y trigramas)
  `
  CREATE TABLE memories (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    project TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL,
    confidence REAL NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('confirmed','suggested')),
    sensitive INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT,
    embedding BLOB,
    embedding_model TEXT
  );
  CREATE INDEX memories_cat ON memories(category, status);
  CREATE INDEX memories_project ON memories(project);
  CREATE VIRTUAL TABLE memories_fts USING fts5(id UNINDEXED, title, content, tags, tokenize = 'unicode61 remove_diacritics 2');
  CREATE VIRTUAL TABLE memories_tri USING fts5(id UNINDEXED, text, tokenize = 'trigram');
  CREATE TABLE memory_links (
    from_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
    relation TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (from_id, to_id, relation)
  );
  `,
  // 5 — multiagente: tareas, subtareas y ajustes por agente
  `
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    goal TEXT NOT NULL,
    status TEXT NOT NULL,
    result TEXT,
    error TEXT,
    cost_usd REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE TABLE subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    agent_id TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    status TEXT NOT NULL,
    result TEXT,
    error TEXT,
    model TEXT,
    cost_usd REAL NOT NULL DEFAULT 0,
    log TEXT NOT NULL DEFAULT '[]',
    started_at TEXT,
    finished_at TEXT
  );
  CREATE INDEX subtasks_task ON subtasks(task_id, idx);
  CREATE TABLE agent_settings (agent_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
  `,
  // 6 — conectores: registro de actividad
  `
  CREATE TABLE connector_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    connector TEXT NOT NULL,
    operation TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('ok','error','info')),
    detail TEXT NOT NULL
  );
  CREATE INDEX connector_log_c ON connector_log(connector, id);
  `,
  // 7 — automatizaciones y su historial
  `
  CREATE TABLE automations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    trigger TEXT NOT NULL,
    action TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    proposed INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    retries INTEGER NOT NULL DEFAULT 1,
    max_runs_per_day INTEGER NOT NULL DEFAULT 24,
    grants TEXT NOT NULL DEFAULT '[]',
    state TEXT NOT NULL DEFAULT '{}',
    next_run_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE automation_runs (
    id TEXT PRIMARY KEY,
    automation_id TEXT NOT NULL,
    attempt INTEGER NOT NULL DEFAULT 1,
    trigger_label TEXT NOT NULL,
    event TEXT,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    log TEXT NOT NULL DEFAULT '[]',
    result TEXT,
    error TEXT,
    cost_usd REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX automation_runs_a ON automation_runs(automation_id, started_at);
  `,
  // 8 — dispositivos vinculados y suscripciones de notificaciones push
  `
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    platform TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    last_seen_at TEXT,
    last_ip TEXT,
    revoked_at TEXT
  );
  CREATE TABLE push_subscriptions (
    id TEXT PRIMARY KEY,
    device_id TEXT,
    endpoint TEXT NOT NULL UNIQUE,
    keys TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // 9 — copias de seguridad y alertas de seguridad
  `
  CREATE TABLE backups (
    id TEXT PRIMARY KEY,
    file TEXT NOT NULL,
    location TEXT NOT NULL CHECK (location IN ('local','supabase')),
    created_at TEXT NOT NULL,
    size INTEGER NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    verify_detail TEXT,
    auto INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE security_alerts (
    id TEXT PRIMARY KEY,
    ts TEXT NOT NULL,
    level TEXT NOT NULL CHECK (level IN ('info','warning','critical')),
    rule TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    action TEXT,
    acknowledged INTEGER NOT NULL DEFAULT 0
  );
  `,
  // 10 — JARVIS 2.0: agentes configurables y registro central de aplicaciones/capacidades
  `
  ALTER TABLE agent_settings ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
  ALTER TABLE agent_settings ADD COLUMN model TEXT NOT NULL DEFAULT '';
  CREATE TABLE apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    integration TEXT NOT NULL CHECK (integration IN ('rest','pull','webhook','function','none')),
    base_url TEXT NOT NULL DEFAULT '',
    capabilities TEXT NOT NULL DEFAULT '[]',
    connector TEXT,
    builtin INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  // 11 — Órbita (API v1 de la app de recordatorios): tokens por dispositivo, dispositivos, eventos, espejo y cola de órdenes
  `
  CREATE TABLE orbita_tokens (
    id TEXT PRIMARY KEY,
    hash TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT,
    last_used TEXT
  );
  CREATE TABLE orbita_devices (
    device_id TEXT PRIMARY KEY,
    token_id TEXT NOT NULL,
    app TEXT NOT NULL,
    app_version TEXT NOT NULL,
    api_version TEXT NOT NULL,
    capabilities TEXT NOT NULL,
    registered_at TEXT NOT NULL,
    last_seen TEXT NOT NULL
  );
  CREATE TABLE orbita_events (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    type TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL
  );
  CREATE TABLE orbita_reminders (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    data TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE orbita_commands (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    op TEXT NOT NULL,
    params TEXT,
    status TEXT NOT NULL CHECK (status IN ('queued','delivered','done','failed','expired')),
    created_at TEXT NOT NULL,
    delivered_at TEXT,
    finished_at TEXT,
    result TEXT,
    error TEXT
  );
  CREATE INDEX orbita_commands_device ON orbita_commands (device_id, status);
  `,
  // 12 — Jarvis Home: divisiones, espacios de memoria, tareas con historial y datos del hogar
  `
  ALTER TABLE memories ADD COLUMN space TEXT NOT NULL DEFAULT 'general';
  CREATE INDEX memories_space ON memories(space);
  ALTER TABLE approvals ADD COLUMN adult INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'goal';
  ALTER TABLE tasks ADD COLUMN division TEXT NOT NULL DEFAULT 'general';
  ALTER TABLE tasks ADD COLUMN agent_id TEXT NOT NULL DEFAULT 'coordinador';
  ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal';
  ALTER TABLE tasks ADD COLUMN review TEXT;
  ALTER TABLE tasks ADD COLUMN due_date TEXT;
  ALTER TABLE tasks ADD COLUMN room TEXT;
  ALTER TABLE tasks ADD COLUMN member_id TEXT;
  ALTER TABLE tasks ADD COLUMN repeat_days INTEGER;
  CREATE INDEX tasks_kind ON tasks(kind, division, status);
  ALTER TABLE subtasks ADD COLUMN depends TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE subtasks ADD COLUMN revisions INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE task_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    ts TEXT NOT NULL,
    by TEXT NOT NULL,
    state TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX task_events_task ON task_events(task_id, id);
  CREATE TABLE home_members (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('adult','minor')), birthday TEXT,
    allergies TEXT NOT NULL DEFAULT '[]', dislikes TEXT NOT NULL DEFAULT '[]', preferences TEXT NOT NULL DEFAULT '[]',
    share_diet INTEGER NOT NULL DEFAULT 0, share_birthday INTEGER NOT NULL DEFAULT 0, share_agenda INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE home_incidents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', room TEXT, asset TEXT, severity TEXT NOT NULL, status TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '', cost_cents INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, resolved_at TEXT
  );
  CREATE TABLE home_maintenance (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, asset TEXT, room TEXT, every_days INTEGER, next_due TEXT, last_done TEXT,
    notes TEXT NOT NULL DEFAULT '', notified_for TEXT
  );
  CREATE TABLE home_products (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, category TEXT NOT NULL DEFAULT 'Otros', quantity REAL NOT NULL, unit TEXT NOT NULL,
    min_quantity REAL, expires_on TEXT, updated_at TEXT NOT NULL
  );
  CREATE TABLE home_shopping (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Otros', quantity REAL NOT NULL, unit TEXT NOT NULL, store TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending','bought','removed')), price_cents INTEGER, added_by TEXT NOT NULL, created_at TEXT NOT NULL, bought_at TEXT
  );
  CREATE INDEX home_shopping_status ON home_shopping(status, key);
  CREATE TABLE home_prices (
    id TEXT PRIMARY KEY, key TEXT NOT NULL, product TEXT NOT NULL, store TEXT NOT NULL, price_cents INTEGER NOT NULL, quantity REAL NOT NULL, unit TEXT NOT NULL,
    offer INTEGER NOT NULL DEFAULT 0, seen_on TEXT NOT NULL
  );
  CREATE INDEX home_prices_key ON home_prices(key, seen_on);
  CREATE TABLE home_recipes (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, servings INTEGER NOT NULL, minutes INTEGER, ingredients TEXT NOT NULL, steps TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]', allergens TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE home_menu (
    date TEXT NOT NULL, meal TEXT NOT NULL, recipe_id TEXT REFERENCES home_recipes(id) ON DELETE SET NULL, title TEXT NOT NULL, servings INTEGER NOT NULL,
    PRIMARY KEY (date, meal)
  );
  CREATE TABLE home_events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, time TEXT, kind TEXT NOT NULL, place TEXT, member_ids TEXT NOT NULL DEFAULT '[]',
    private INTEGER NOT NULL DEFAULT 0, remind_minutes INTEGER, notified_for TEXT
  );
  CREATE INDEX home_events_date ON home_events(date);
  CREATE TABLE home_expenses (
    id TEXT PRIMARY KEY, date TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), category TEXT NOT NULL, merchant TEXT,
    note TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK (kind IN ('expense','invoice')), due_on TEXT, paid INTEGER NOT NULL DEFAULT 1, notified_for TEXT
  );
  CREATE INDEX home_expenses_date ON home_expenses(date);
  CREATE TABLE home_budgets (category TEXT PRIMARY KEY, limit_cents INTEGER NOT NULL CHECK (limit_cents > 0));
  CREATE TABLE home_activity (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, by TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
  `,
  // 13 — Piloto automático, tope de gasto por tarea y un solo planificador activo
  `
  CREATE TABLE leases (name TEXT PRIMARY KEY, holder TEXT NOT NULL, host TEXT NOT NULL, pid INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  ALTER TABLE tasks ADD COLUMN budget_usd REAL;
  CREATE TABLE autopilot_goals (
    id TEXT PRIMARY KEY, text TEXT NOT NULL, division TEXT NOT NULL CHECK (division IN ('pf','home','general')), enabled INTEGER NOT NULL DEFAULT 1,
    progress TEXT, reviewed_at TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE autopilot_proposals (
    id TEXT PRIMARY KEY, goal_id TEXT NOT NULL REFERENCES autopilot_goals(id) ON DELETE CASCADE, title TEXT NOT NULL, instructions TEXT NOT NULL, reason TEXT NOT NULL,
    priority TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('proposed','accepted','dismissed')), auto INTEGER NOT NULL DEFAULT 0, task_id TEXT,
    notified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, resolved_at TEXT
  );
  CREATE INDEX autopilot_proposals_goal ON autopilot_proposals(goal_id, created_at);
  CREATE TABLE autopilot_runs (
    id TEXT PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL, trigger_label TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
    proposals INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0
  );
  `,
  // 14 — JARVIS 2.0: bloqueo, estados, vigilancia, planes, cuentas de la empresa, autoevaluación y Mi cerebro
  `
  CREATE TABLE lock_sessions (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, method TEXT NOT NULL, device TEXT NOT NULL, created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL);
  CREATE TABLE passkeys (id TEXT PRIMARY KEY, name TEXT NOT NULL, rp_id TEXT NOT NULL, public_key TEXT NOT NULL, algorithm INTEGER NOT NULL, counter INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_used_at TEXT);
  CREATE TABLE access_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, kind TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
  CREATE TABLE system_state_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, from_state TEXT NOT NULL, to_state TEXT NOT NULL, event TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
  CREATE TABLE watch_targets (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL, own INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, fails INTEGER NOT NULL DEFAULT 0, down_since TEXT, created_at TEXT NOT NULL);
  CREATE TABLE watch_checks (id INTEGER PRIMARY KEY AUTOINCREMENT, target_id TEXT NOT NULL REFERENCES watch_targets(id) ON DELETE CASCADE, ts TEXT NOT NULL, ok INTEGER NOT NULL, status INTEGER, ms INTEGER, detail TEXT NOT NULL DEFAULT '');
  CREATE INDEX watch_checks_target ON watch_checks(target_id, id);
  CREATE TABLE plans (id TEXT PRIMARY KEY, title TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '', project TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE plan_steps (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE, idx INTEGER NOT NULL, title TEXT NOT NULL, phase TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'pending', depends TEXT NOT NULL DEFAULT '[]', due_date TEXT, UNIQUE (plan_id, idx));
  CREATE TABLE ledger (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('income','expense')), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), concept TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL, project TEXT, recurring TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE INDEX ledger_date ON ledger(date);
  CREATE TABLE ledger_budgets (category TEXT PRIMARY KEY, limit_cents INTEGER NOT NULL CHECK (limit_cents > 0));
  CREATE TABLE notice_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, source TEXT NOT NULL);
  CREATE TABLE task_retries (task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE, attempts INTEGER NOT NULL DEFAULT 0, last_at TEXT NOT NULL);
  ALTER TABLE tasks ADD COLUMN evaluation TEXT;
  ALTER TABLE agent_settings ADD COLUMN level INTEGER;
  ALTER TABLE memories ADD COLUMN module TEXT;
  ALTER TABLE memories ADD COLUMN subcategory TEXT NOT NULL DEFAULT '';
  ALTER TABLE memories ADD COLUMN entity TEXT;
  ALTER TABLE memories ADD COLUMN slot TEXT;
  ALTER TABLE memories ADD COLUMN importance INTEGER NOT NULL DEFAULT 3;
  ALTER TABLE memories ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'active';
  ALTER TABLE memories ADD COLUMN privacy TEXT NOT NULL DEFAULT 'normal';
  ALTER TABLE memories ADD COLUMN question TEXT;
  CREATE INDEX memories_module ON memories(module, lifecycle);
  CREATE INDEX memories_slot ON memories(slot) WHERE slot IS NOT NULL;
  CREATE TABLE memory_history (id INTEGER PRIMARY KEY AUTOINCREMENT, memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE, ts TEXT NOT NULL, by TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', before TEXT);
  CREATE INDEX memory_history_memory ON memory_history(memory_id, id);
  CREATE TABLE brain_access (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, by TEXT NOT NULL, action TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '');
  `,
];

export function openDatabase(file: string): Database {
  if (file !== ':memory:') {
    // Datos personales: solo los lee el usuario que ejecuta JARVIS (el WAL hereda los permisos de la base de datos).
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.closeSync(fs.openSync(file, 'a', 0o600));
    if (process.platform !== 'win32') fs.chmodSync(file, 0o600);
  }
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

export function migrate(db: Database): number {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return MIGRATIONS.length;
}

export function getSetting(db: Database, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setSetting(db: Database, key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  );
}
