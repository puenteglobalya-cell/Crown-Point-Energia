import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { requireAdminUser } from '@/lib/admin-auth'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'
import { SENSITIVE_PERMISSIONS, type Permission } from '@/lib/permissions-config'

export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET — overrides del usuario para los permisos sensibles (no por rol)
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const adminUser = await requireAdminUser()
  if (!adminUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('user_permission_overrides')
    .select('permission, enabled')
    .eq('user_id', params.id)
  if (error) return dbError(error)

  const out: Record<string, boolean> = {}
  for (const p of SENSITIVE_PERMISSIONS) out[p] = false
  for (const row of data ?? []) out[row.permission] = row.enabled

  return NextResponse.json(out)
}

// PUT — togglea un override puntual (solo permisos sensibles reconocidos)
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const adminUser = await requireAdminUser()
  if (!adminUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  const permission = String(body.permission ?? '') as Permission
  if (!SENSITIVE_PERMISSIONS.includes(permission)) return NextResponse.json({ error: 'Permiso inválido' }, { status: 400 })
  if (typeof body.enabled !== 'boolean') return NextResponse.json({ error: 'Falta enabled' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('user_permission_overrides').upsert(
    { user_id: params.id, permission, enabled: body.enabled, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,permission' }
  )
  if (error) return dbError(error)

  return NextResponse.json({ ok: true })
}
