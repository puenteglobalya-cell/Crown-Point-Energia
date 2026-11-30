-- Post-its de Comercial: agrega título y sub-items (checklist) para ver
-- de un vistazo qué queda pendiente dentro de cada tarjeta.
ALTER TABLE comercial_postits
  ADD COLUMN IF NOT EXISTS titulo TEXT,
  ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;

-- El texto ya no es obligatorio si la tarjeta tiene título (el contenido
-- puede quedar solo en el checklist de items).
ALTER TABLE comercial_postits DROP CONSTRAINT IF EXISTS comercial_postits_texto_check;
ALTER TABLE comercial_postits ADD CONSTRAINT comercial_postits_texto_check CHECK (char_length(texto) <= 500);
