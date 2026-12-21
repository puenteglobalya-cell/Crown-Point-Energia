import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { getCurrentUserAndRole, logActivity } from '@/lib/roles'
import { isSameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Alícuota de percepción provincial (Chubut, Santa Cruz, etc.) -- a
// diferencia de CABA, no sale de ningún padrón automático todavía, se carga
// a mano acá y vale fijo para todos los períodos hasta que se vuelva a
// editar (no tiene historial por mes como padron_agip_historico).
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  let percepcionProvincial: number | null = null
  if (body?.percepcionProvincial !== null && body?.percepcionProvincial !== undefined && body?.percepcionProvincial !== '') {
    const n = Number(body.percepcionProvincial)
    if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'El % de percepción no es válido.' }, { status: 400 })
    percepcionProvincial = n
  }

  const db = createSupabaseServerAdminClient()
  const { data, error } = await db
    .from('clientes_areas')
    .update({ percepcion_provincial: percepcionProvincial })
    .eq('id', params.id)
    .select('id, cliente, cuit, area, percepcion_provincial')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'editar_percepcion_provincial',
    resourceType: 'clientes_areas', metadata: { id: params.id, percepcionProvincial },
  })

  return NextResponse.json({ fila: data })
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('clientes_areas').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'borrar_cliente_area',
    resourceType: 'clientes_areas', metadata: { id: params.id },
  })

  return NextResponse.json({ ok: true })
}
