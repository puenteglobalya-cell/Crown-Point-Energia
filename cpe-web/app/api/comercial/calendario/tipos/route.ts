import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

const ID_RE = /^[a-z0-9_]{1,40}$/
const COLOR_RE = /^#[0-9a-f]{6}$/i

export async function GET() {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_calendario_tipos')
    .select('id, nombre, color, orden')
    .order('orden', { ascending: true })
  if (error) return dbError(error)

  return NextResponse.json(data ?? [])
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  const nombre = String(body.nombre ?? '').trim()
  const color = String(body.color ?? '').trim()
  if (!nombre || nombre.length > 40) return NextResponse.json({ error: 'Nombre inválido' }, { status: 400 })
  if (!COLOR_RE.test(color)) return NextResponse.json({ error: 'Color inválido' }, { status: 400 })

  const id = nombre.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 40) || `tipo_${Date.now()}`
  if (!ID_RE.test(id)) return NextResponse.json({ error: 'Nombre inválido' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { count } = await db.from('comercial_calendario_tipos').select('id', { count: 'exact', head: true })
  const { data, error } = await db
    .from('comercial_calendario_tipos')
    .insert({ id, nombre, color, orden: count ?? 0 })
    .select('id, nombre, color, orden')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(data)
}
