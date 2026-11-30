-- Categorías de nota del calendario comercial, editables por el usuario
-- (nombre + color), en vez de una lista fija en el código.
CREATE TABLE IF NOT EXISTS comercial_calendario_tipos (
  id          TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL CHECK (char_length(nombre) > 0 AND char_length(nombre) <= 40),
  color       TEXT NOT NULL,
  orden       INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE comercial_calendario_tipos ENABLE ROW LEVEL SECURITY;

INSERT INTO comercial_calendario_tipos (id, nombre, color, orden) VALUES
  ('general', 'General', '#2a8a9e', 0),
  ('reunion', 'Reunión', '#4aad6e', 1),
  ('vencimiento', 'Vencimiento', '#e05555', 2),
  ('viaje', 'Viaje', '#8e6fc9', 3),
  ('cobro_pago', 'Cobro/Pago', '#d4a84b', 4)
ON CONFLICT (id) DO NOTHING;
