-- Copia sincronizada de los recordatorios (opcional, la app funciona sin ella).
-- Cada dispositivo vinculado comparte un "espacio" identificado por el SHA-256
-- de su código de sincronización: el código nunca se guarda en el servidor.
CREATE TABLE sync_items (
  space_id   TEXT        NOT NULL,
  item_id    TEXT        NOT NULL,
  -- Recordatorio + sus compleciones en JSON; NULL si se borró (lápida).
  data       JSONB,
  deleted    BOOLEAN     NOT NULL DEFAULT FALSE,
  -- Marca de tiempo del cliente que hizo el cambio: gana la más reciente.
  updated_at TIMESTAMPTZ NOT NULL,
  -- Orden de llegada al servidor: los clientes piden "lo nuevo desde N".
  server_seq BIGSERIAL   NOT NULL,
  PRIMARY KEY (space_id, item_id)
);

CREATE INDEX sync_items_space_seq ON sync_items (space_id, server_seq);
