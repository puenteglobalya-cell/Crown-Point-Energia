import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/admin-auth'
import type { User } from '@supabase/supabase-js'
import {
  type Permission,
  ADMIN_LOCKED,
  DEFAULT_PERMISSIONS,
  PERMISSION_KEYS,
} from '@/lib/permissions-config'

export type { Permission }
// Única lista de roles válidos -- todo chequeo de "¿es un rol válido?" en el
// código debe importar esto en vez de tipear su propio array a mano (ver
// api/admin/usuarios: tenía su propia lista pegada que se había quedado
// atrás y ya ni siquiera incluía 'finanzas' ni 'compliance').
export const ALL_ROLES = ['viewer', 'uploader', 'admin', 'rrhh', 'accionista', 'finanzas', 'compliance', 'diseno_web'] as const
export type UserRole = typeof ALL_ROLES[number]
export type RoleRow = { role: UserRole; activo: boolean }

export { ADMIN_LOCKED }
export { PERMISSIONS, PERMISSION_KEYS } from '@/lib/permissions-config'

export async function getPermissionsForRole(role: UserRole): Promise<Set<Permission>> {
  try {
    const db = createSupabaseServerAdminClient()
    const { data } = await db
      .from('role_permissions')
      .select('permission, enabled')
      .eq('role', role)

    const defaults = new Set<Permission>(DEFAULT_PERMISSIONS[role] ?? [])
    if (!data || data.length === 0) return defaults

    // Merge: start from defaults, apply DB rows as overrides for known permissions
    const dbMap = new Map(data.map(r => [r.permission, r.enabled]))
    return new Set(
      PERMISSION_KEYS.filter(p => (dbMap.has(p) ? dbMap.get(p) : defaults.has(p)))
    )
  } catch {
    return new Set(DEFAULT_PERMISSIONS[role] ?? [])
  }
}

// Overrides de permisos por usuario individual (ej: ver contraseñas en
// Accesos Web), por encima de lo que da el rol -- ver SENSITIVE_PERMISSIONS
// en lib/permissions-config.ts y la pestaña "Acceso" de /admin/usuarios.
async function applyUserOverrides(userId: string, permissions: Set<Permission>) {
  try {
    const { data } = await createSupabaseServerAdminClient()
      .from('user_permission_overrides').select('permission, enabled').eq('user_id', userId)
    for (const row of data ?? []) {
      if (row.enabled) permissions.add(row.permission as Permission)
      else permissions.delete(row.permission as Permission)
    }
  } catch {}
  return permissions
}

export async function getCurrentUserAndRole(): Promise<{
  user: User | null
  role: RoleRow | null
  permissions: Set<Permission>
}> {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { user: null, role: null, permissions: new Set() }

  if (isAdminEmail(user.email)) {
    const role: RoleRow = { role: 'admin', activo: true }
    const permissions = await getPermissionsForRole('admin')
    ADMIN_LOCKED.forEach(p => permissions.add(p))
    await applyUserOverrides(user.id, permissions)
    return { user, role, permissions }
  }

  const { data } = await createSupabaseServerAdminClient()
    .from('user_roles').select('role, activo').eq('user_id', user.id).single()
  if (!data) return { user, role: null, permissions: new Set() }

  const roleRow = data as RoleRow
  const permissions = roleRow.activo
    ? await getPermissionsForRole(roleRow.role)
    : new Set<Permission>()

  if (roleRow.role === 'admin') {
    ADMIN_LOCKED.forEach(p => permissions.add(p))
  }
  if (roleRow.activo) await applyUserOverrides(user.id, permissions)

  return { user, role: roleRow, permissions }
}

export function canUpload(permissions: Set<Permission> | UserRole | null | undefined): boolean {
  if (!permissions) return false
  if (permissions instanceof Set) return permissions.has('upload_reports')
  return permissions === 'uploader' || permissions === 'admin'
}

export function isAdminRole(permissions: Set<Permission> | UserRole | null | undefined): boolean {
  if (!permissions) return false
  if (permissions instanceof Set) return permissions.has('manage_users')
  return permissions === 'admin'
}

export function canPublish(permissions: Set<Permission>): boolean {
  return permissions.has('publish_reports')
}

export function canManageCms(permissions: Set<Permission>): boolean {
  return permissions.has('manage_cms')
}

export async function logActivity(opts: {
  userId: string | null
  userEmail: string | null
  action: string
  resourceType?: string
  resourceId?: string
  metadata?: Record<string, unknown>
}) {
  try {
    await createSupabaseServerAdminClient().from('activity_log').insert({
      user_id: opts.userId,
      user_email: opts.userEmail,
      action: opts.action,
      resource_type: opts.resourceType ?? null,
      resource_id: opts.resourceId ?? null,
      metadata: opts.metadata ?? null,
    })
  } catch {}
}
