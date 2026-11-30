import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'
import { encrypt, decrypt } from '@/lib/encryption'

export const runtime = 'nodejs'

type Row = {
  id: string
  titulo: string
  url: string | null
  usuario: string | null
  password_enc: string | null
  notas: string | null
  orden: number
  created_at: string
}

function toClient(row: Row) {
  let password: string | null = null
  if (row.password_enc) {
    try { password = decrypt(Buffer.from(row.password_enc, 'base64')).toString('utf8') } catch { password = null }
  }
  const { password_enc, ...rest } = row
  return { ...rest, password }
}

export async function GET() {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_accesos')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_accesos')
    .select('id, titulo, url, usuario, password_enc, notas, orden, created_at')
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) return dbError(error)

  return NextResponse.json((data ?? []).map(toClient))
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_accesos')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  const titulo = String(body.titulo ?? '').trim()
  if (!titulo || titulo.length > 150) return NextResponse.json({ error: 'Título inválido' }, { status: 400 })
  const url = String(body.url ?? '').trim().slice(0, 500) || null
  const usuario = String(body.usuario ?? '').trim().slice(0, 200) || null
  const notas = String(body.notas ?? '').trim().slice(0, 1000) || null
  const password = String(body.password ?? '')
  if (password.length > 500) return NextResponse.json({ error: 'Contraseña demasiado larga' }, { status: 400 })
  let password_enc: string | null = null
  try {
    password_enc = password ? encrypt(Buffer.from(password, 'utf8')).toString('base64') : null
  } catch (e) {
    return NextResponse.json({ error: `No se pudo cifrar la contraseña: ${e instanceof Error ? e.message : 'error desconocido'}` }, { status: 500 })
  }

  const db = createSupabaseServerAdminClient()
  const { count } = await db.from('comercial_accesos').select('id', { count: 'exact', head: true })
  const { data, error } = await db
    .from('comercial_accesos')
    .insert({ titulo, url, usuario, password_enc, notas, orden: count ?? 0, created_by: user.id })
    .select('id, titulo, url, usuario, password_enc, notas, orden, created_at')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(toClient(data))
}
