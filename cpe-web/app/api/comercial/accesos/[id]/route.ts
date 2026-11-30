import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'
import { encrypt, decrypt } from '@/lib/encryption'

export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function toClient(row: { password_enc: string | null } & Record<string, unknown>) {
  let password: string | null = null
  if (row.password_enc) {
    try { password = decrypt(Buffer.from(row.password_enc as string, 'base64')).toString('utf8') } catch { password = null }
  }
  const { password_enc, ...rest } = row
  return { ...rest, password }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_accesos')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof body.titulo === 'string') {
    const titulo = body.titulo.trim()
    if (!titulo || titulo.length > 150) return NextResponse.json({ error: 'Título inválido' }, { status: 400 })
    patch.titulo = titulo
  }
  if (typeof body.url === 'string') patch.url = body.url.trim().slice(0, 500) || null
  if (typeof body.usuario === 'string') patch.usuario = body.usuario.trim().slice(0, 200) || null
  if (typeof body.notas === 'string') patch.notas = body.notas.trim().slice(0, 1000) || null
  if (typeof body.password === 'string') {
    if (body.password.length > 500) return NextResponse.json({ error: 'Contraseña demasiado larga' }, { status: 400 })
    try {
      patch.password_enc = body.password ? encrypt(Buffer.from(body.password, 'utf8')).toString('base64') : null
    } catch (e) {
      return NextResponse.json({ error: `No se pudo cifrar la contraseña: ${e instanceof Error ? e.message : 'error desconocido'}` }, { status: 500 })
    }
  }
  if (typeof body.orden === 'number') patch.orden = body.orden
  if (Object.keys(patch).length === 1) return NextResponse.json({ error: 'Nada para actualizar' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_accesos')
    .update(patch)
    .eq('id', params.id)
    .select('id, titulo, url, usuario, password_enc, notas, orden, created_at')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(toClient(data))
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_accesos')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('comercial_accesos').delete().eq('id', params.id)
  if (error) return dbError(error)

  return NextResponse.json({ ok: true })
}
