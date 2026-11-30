import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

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

export async function GET() {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_postits')
    .select('id, titulo, texto, items, hecho, orden, created_at')
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) return dbError(error)

  return NextResponse.json(data ?? [])
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  const texto = String(body.texto ?? '').trim()
  const titulo = String(body.titulo ?? '').trim().slice(0, 150) || null
  if (!texto && !titulo) return NextResponse.json({ error: 'Falta el título o el texto' }, { status: 400 })
  if (texto.length > 500) return NextResponse.json({ error: 'El texto no puede superar 500 caracteres' }, { status: 400 })
  const items = normalizarItems(body.items ?? [])
  if (items === null) return NextResponse.json({ error: 'Items inválidos' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { count } = await db.from('comercial_postits').select('id', { count: 'exact', head: true })
  const { data, error } = await db
    .from('comercial_postits')
    .insert({ texto, titulo, items, orden: count ?? 0, created_by: user.id })
    .select('id, titulo, texto, items, hecho, orden, created_at')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(data)
}
