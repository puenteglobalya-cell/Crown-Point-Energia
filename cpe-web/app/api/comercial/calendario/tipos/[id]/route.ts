import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

const ID_RE = /^[a-z0-9_]{1,40}$/
const COLOR_RE = /^#[0-9a-f]{6}$/i

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })

  const patch: Record<string, unknown> = {}
  if (typeof body.nombre === 'string') {
    const nombre = body.nombre.trim()
    if (!nombre || nombre.length > 40) return NextResponse.json({ error: 'Nombre inválido' }, { status: 400 })
    patch.nombre = nombre
  }
  if (typeof body.color === 'string') {
    if (!COLOR_RE.test(body.color.trim())) return NextResponse.json({ error: 'Color inválido' }, { status: 400 })
    patch.color = body.color.trim()
  }
  if (typeof body.orden === 'number') patch.orden = body.orden
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'Nada para actualizar' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_calendario_tipos')
    .update(patch)
    .eq('id', params.id)
    .select('id, nombre, color, orden')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { count } = await db.from('comercial_calendario_tipos').select('id', { count: 'exact', head: true })
  if ((count ?? 0) <= 1) return NextResponse.json({ error: 'Debe quedar al menos una categoría' }, { status: 400 })

  const { error } = await db.from('comercial_calendario_tipos').delete().eq('id', params.id)
  if (error) return dbError(error)

  return NextResponse.json({ ok: true })
}
