import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

const TIPO_ID_RE = /^[a-z0-9_]{1,40}$/
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/

type ItemIn = { id?: string; texto?: string; hecho?: boolean }

// A diferencia del PATCH, siempre genera ids nuevos -- esto solo se usa al
// crear una nota (copia de mes / repetición), donde los items vienen de
// otra nota y no deben compartir id con ella.
function normalizarItems(raw: unknown): { id: string; texto: string; hecho: boolean }[] | null {
  if (!Array.isArray(raw)) return null
  const out: { id: string; texto: string; hecho: boolean }[] = []
  for (const it of raw as ItemIn[]) {
    const texto = String(it?.texto ?? '').trim()
    if (!texto) continue
    if (texto.length > 200) return null
    out.push({ id: crypto.randomUUID(), texto, hecho: !!it?.hecho })
  }
  if (out.length > 30) return null
  return out
}

export async function GET(req: NextRequest) {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')
  if (!desde || !hasta || !/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return NextResponse.json({ error: 'Parámetros desde/hasta inválidos (YYYY-MM-DD)' }, { status: 400 })
  }

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_calendario_notas')
    .select('id, fecha, texto, hecho, tipo, hora_inicio, hora_fin, modalidad, items, created_at, comercial_calendario_adjuntos(id, file_name, file_size, created_at)')
    .gte('fecha', desde)
    .lte('fecha', hasta)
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
  const fecha = String(body.fecha ?? '')
  const texto = String(body.texto ?? '').trim()
  const tipo = typeof body.tipo === 'string' && TIPO_ID_RE.test(body.tipo) ? body.tipo : 'general'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 })
  if (!texto) return NextResponse.json({ error: 'Falta el texto' }, { status: 400 })
  if (texto.length > 500) return NextResponse.json({ error: 'El texto no puede superar 500 caracteres' }, { status: 400 })

  const hora_inicio = typeof body.hora_inicio === 'string' && HORA_RE.test(body.hora_inicio) ? body.hora_inicio : null
  const hora_fin = typeof body.hora_fin === 'string' && HORA_RE.test(body.hora_fin) ? body.hora_fin : null
  const modalidad = body.modalidad === 'presencial' || body.modalidad === 'virtual' ? body.modalidad : null

  let items: { id: string; texto: string; hecho: boolean }[] | undefined
  if (body.items !== undefined) {
    const normalizados = normalizarItems(body.items)
    if (normalizados === null) return NextResponse.json({ error: 'Items inválidos' }, { status: 400 })
    items = normalizados
  }

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('comercial_calendario_notas')
    .insert({ fecha, texto, tipo, hora_inicio, hora_fin, modalidad, items, created_by: user.id })
    .select('id, fecha, texto, hecho, tipo, hora_inicio, hora_fin, modalidad, items, created_at')
    .single()
  if (error) return dbError(error)

  return NextResponse.json(data)
}
