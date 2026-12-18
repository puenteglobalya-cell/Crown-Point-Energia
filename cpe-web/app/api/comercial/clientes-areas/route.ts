import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { normalizarCuit } from '@/lib/parsers/padronAgip'
import { getCurrentUserAndRole, logActivity } from '@/lib/roles'
import { isSameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'

const AREAS = ['ET/LT-PQ', 'PC-KK', 'RCLV', 'CH', 'PPCO'] as const

export async function GET() {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('clientes_areas')
    .select('id, cliente, cuit, area')
    .order('cliente', { ascending: true })
    .order('area', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ filas: data ?? [] })
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const cliente = String(body?.cliente ?? '').trim()
  const cuit = normalizarCuit(body?.cuit)
  const area = String(body?.area ?? '').trim()

  if (!cliente) return NextResponse.json({ error: 'Falta el nombre del cliente.' }, { status: 400 })
  if (cuit.length < 10) return NextResponse.json({ error: 'El CUIT no es válido.' }, { status: 400 })
  if (!AREAS.includes(area as typeof AREAS[number])) {
    return NextResponse.json({ error: `Área inválida. Debe ser una de: ${AREAS.join(', ')}.` }, { status: 400 })
  }

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('clientes_areas')
    .insert({ cliente, cuit, area })
    .select('id, cliente, cuit, area')
    .single()
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'Ese cliente ya está cargado en esa área.' }, { status: 409 })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'crear_cliente_area',
    resourceType: 'clientes_areas', metadata: { cliente, cuit, area },
  })

  return NextResponse.json({ fila: data })
}
