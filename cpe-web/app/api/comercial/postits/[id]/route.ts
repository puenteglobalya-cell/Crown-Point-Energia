import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ItemIn = { id?: string; texto?: string; hecho?: boolean }

function normalizarItems(raw: unknown): { id: string; texto: string; hecho: boolean }[] | null {
  if (!Array.isArray(raw)) return null
  const out: { id: string; texto: string; hecho: boolean }[] = []
  for (const it of raw as ItemIn[]) {
    const texto = String(it?.texto ?? '').trim()
    if (!texto) continue
    if (texto.length > 200) return null
    out.push({ id: typeof it.id === 'string' && it.id ? it.id : crypto.randomUUID(), texto, hecho: !!it.hecho })
  }
  if (out.length > 30) return null
  return out
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })

  const patch: Record<string, unknown> = {}
  if (typeof body.texto === 'string') {
    const texto = body.texto.trim()
    if (texto.length > 500) return NextResponse.json({ error: 'El texto no puede superar 500 caracteres' }, { status: 400 })
    patch.texto = texto
  }
  if (typeof body.titulo === 'string') {
    patch.titulo = body.titulo.trim().slice(0, 150) || null
  }
  if (body.items !== undefined) {
    const items = normalizarItems(body.items)
    if (items === null) return NextResponse.json({ error: 'Items inválidos' }, { status: 400 })
    patch.items = items
  }
  if (typeof body.hecho === 'boolean') patch.hecho = body.hecho
  if (typeof body.orden === 'number') patch.orden = body.orden
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'Nada para actualizar' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_postits')
    .update(patch)
    .eq('id', params.id)
    .select('id, titulo, texto, items, hecho, orden, created_at')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('comercial_postits').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
