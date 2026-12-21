-- % de percepción de IIBB de la provincia del área (Chubut, Santa Cruz,
-- etc.), editable a mano en el Maestro de Clientes -- a diferencia de CABA
-- no sale de ningún padrón automático, vale fijo para todos los períodos
-- hasta que se vuelva a editar (sin historial por mes).
ALTER TABLE clientes_areas ADD COLUMN IF NOT EXISTS percepcion_provincial NUMERIC;
