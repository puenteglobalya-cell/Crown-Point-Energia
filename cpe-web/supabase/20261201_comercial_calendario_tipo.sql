-- Tipo de tarea por nota del calendario de Comercial, para poder resaltarla
-- con un color distinto en la grilla (reunión, vencimiento, viaje, etc.).
ALTER TABLE comercial_calendario_notas
  ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'general';
