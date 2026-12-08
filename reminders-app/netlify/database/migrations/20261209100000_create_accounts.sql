-- Cuentas de usuario: nombre (único, sin distinguir mayúsculas) + número secreto.
-- El número nunca se guarda en claro: solo su hash scrypt con sal.
CREATE TABLE accounts (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT        NOT NULL,
  name_key        TEXT        NOT NULL UNIQUE,
  pin_hash        TEXT        NOT NULL,
  pin_salt        TEXT        NOT NULL,
  failed_attempts INTEGER     NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at   TIMESTAMPTZ
);

-- Sesiones: el dispositivo guarda un token aleatorio; aquí solo su SHA-256.
CREATE TABLE sessions (
  token_hash   TEXT        PRIMARY KEY,
  account_id   UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX sessions_account ON sessions (account_id);

-- Uso de Gemini por cuenta (ventanas de una hora) para limitar abusos.
CREATE TABLE ai_usage (
  account_id   UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  count        INTEGER     NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, window_start)
);

-- Notificaciones push de la web instalada (PWA).
CREATE TABLE push_subscriptions (
  endpoint    TEXT        PRIMARY KEY,
  account_id  UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  p256dh      TEXT        NOT NULL,
  auth        TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX push_subscriptions_account ON push_subscriptions (account_id);

-- Próximos avisos calculados por la app (la app sube su plan; el servidor solo lo envía a su hora).
CREATE TABLE push_schedule (
  account_id UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  notif_id   TEXT        NOT NULL,
  fire_at    TIMESTAMPTZ NOT NULL,
  title      TEXT        NOT NULL,
  body       TEXT        NOT NULL,
  sent_at    TIMESTAMPTZ,
  PRIMARY KEY (account_id, notif_id)
);
CREATE INDEX push_schedule_due ON push_schedule (fire_at) WHERE sent_at IS NULL;
