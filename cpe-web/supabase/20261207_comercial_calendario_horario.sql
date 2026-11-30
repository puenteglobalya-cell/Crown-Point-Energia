-- Horario (hora de inicio / fin) y modalidad (presencial/virtual), opcionales
-- por nota, para reuniones con horario, duración y modalidad definidos.
ALTER TABLE comercial_calendario_notas
  ADD COLUMN IF NOT EXISTS hora_inicio TIME,
  ADD COLUMN IF NOT EXISTS hora_fin    TIME,
  ADD COLUMN IF NOT EXISTS modalidad   TEXT CHECK (modalidad IS NULL OR modalidad IN ('presencial', 'virtual'));
