-- Sub-items (checklist) dentro de una nota del calendario comercial, para
-- ver el % de avance de un tema sin tener que abrirlo.
ALTER TABLE comercial_calendario_notas
  ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;
