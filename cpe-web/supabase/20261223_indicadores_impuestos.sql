-- Maestro de "Indicador de impuestos" de SAP: código de 2-3 letras que
-- combina IVA + percepción IIBB CABA + percepción IIBB provincial en una
-- sola condición fiscal. Se carga inicialmente por Excel (export de la
-- pantalla "Indicador impuestos" de SAP) y después se puede dar de alta a
-- mano, igual que sap_clientes.
CREATE TABLE IF NOT EXISTS indicadores_impuestos (
  codigo          TEXT PRIMARY KEY,
  significado     TEXT NOT NULL,
  iva_pct         NUMERIC NOT NULL DEFAULT 0,
  caba_pct        NUMERIC,
  provincial_pct  NUMERIC,
  vigencia_desde  DATE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
