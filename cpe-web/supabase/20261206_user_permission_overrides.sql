-- Overrides de permisos por usuario individual, por fuera del permiso que
-- ya le da su rol. Pensado para permisos sensibles (ej: ver contraseñas en
-- Accesos Web) donde no alcanza con habilitar todo el rol -- hay que poder
-- darle el acceso a una persona puntual sin importar su rol. Mismo patrón
-- que el resto de /api/admin/*: RLS habilitada, sin policies -- se lee/
-- escribe solo con la service role desde /api/admin/usuarios/[id]/permisos,
-- que valida 'manage_users' en el server.
CREATE TABLE IF NOT EXISTS user_permission_overrides (
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission  TEXT NOT NULL,
  enabled     BOOLEAN NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, permission)
);
ALTER TABLE user_permission_overrides ENABLE ROW LEVEL SECURITY;
