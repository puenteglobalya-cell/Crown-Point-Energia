-- Accesos web (sitios, usuarios, contraseñas) de Comercial. Mismo patrón
-- que el resto de /api/comercial/*: RLS habilitada, sin policies -- se
-- lee/escribe solo con la service role desde /api/comercial/accesos[/:id],
-- que valida el permiso 'view_accesos' en el server. La contraseña se
-- guarda cifrada (AES-256-GCM, lib/encryption.ts) -- nunca en texto plano.
CREATE TABLE IF NOT EXISTS comercial_accesos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo        TEXT NOT NULL CHECK (char_length(titulo) > 0 AND char_length(titulo) <= 150),
  url           TEXT,
  usuario       TEXT,
  password_enc  TEXT,
  notas         TEXT,
  orden         INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE comercial_accesos ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS comercial_accesos_orden_idx ON comercial_accesos (orden);
