-- Maestro Cliente <-> Área (qué clientes operan en qué yacimientos) y
-- padrón AGIP con historial por período, para la grilla de
-- /portal/finanzas/maestro-clientes (IVA + % percepción CABA por cliente,
-- área y mes de facturación).

CREATE TABLE IF NOT EXISTS clientes_areas (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente                TEXT NOT NULL,
  cuit                   TEXT NOT NULL,
  area                   TEXT NOT NULL CHECK (area IN ('ET/LT-PQ', 'PC-KK', 'RCLV', 'CH', 'PPCO')),
  -- % de percepción de IIBB de la provincia del área (Chubut, Santa Cruz,
  -- etc.) -- a diferencia de CABA no sale de ningún padrón automático, se
  -- carga a mano y vale fijo para todos los períodos hasta que se edite.
  percepcion_provincial  NUMERIC,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cuit, area)
);
ALTER TABLE clientes_areas ENABLE ROW LEVEL SECURITY;
-- Sin políticas públicas: solo se lee/escribe con la service role (admin client) desde el servidor.

-- Un padrón AGIP subido cubre un período de vigencia (mes de facturación);
-- se guarda históricamente por período + CUIT en vez de pisar la carga
-- anterior, así la grilla del maestro puede traer la alícuota que
-- correspondía al mes de facturación que se esté consultando.
CREATE TABLE IF NOT EXISTS padron_agip_historico (
  periodo               TEXT NOT NULL,
  cuit                  TEXT NOT NULL,
  alicuota_percepcion   NUMERIC NOT NULL,
  alicuota_retencion    NUMERIC NOT NULL,
  caracter              TEXT,
  vigencia_desde        DATE,
  vigencia_hasta        DATE,
  nombre                TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (periodo, cuit)
);
ALTER TABLE padron_agip_historico ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS padron_agip_historico_periodo_idx ON padron_agip_historico (periodo);
