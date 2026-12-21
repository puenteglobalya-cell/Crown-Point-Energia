-- Permite ocultar un cliente SAP del listado de resultados del padrón AGIP
-- (y de la lista de clientes cargados) sin borrarlo -- un cliente oculto no
-- vuelve a aparecer en el cruce de ninguna carga futura del padrón hasta que
-- se vuelva a mostrar.
ALTER TABLE sap_clientes ADD COLUMN IF NOT EXISTS oculto BOOLEAN NOT NULL DEFAULT false;
