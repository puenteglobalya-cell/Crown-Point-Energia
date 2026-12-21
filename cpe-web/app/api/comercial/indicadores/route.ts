import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { parsearIndicadoresExcel } from '@/lib/parsers/indicadores'
import { getCurrentUserAndRole, logActivity } from '@/lib/roles'
import { isSameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'

export async function GET() {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data: filas, error } = await db
    .from('indicadores_impuestos')
    .select('codigo, significado, iva_pct, caba_pct, provincial_pct, vigencia_desde, updated_at')
    .order('codigo', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ filas: filas ?? [] })
}

// Alta manual de una sola combinación (JSON), además de la carga masiva por
// Excel (multipart/form-data) -- se distinguen por el content-type.
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const contentType = req.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const body = await req.json().catch(() => null)
    const codigo = String(body?.codigo ?? '').trim().toUpperCase()
    const significado = String(body?.significado ?? '').trim()
    const ivaPct = Number(body?.ivaPct)
    const cabaPct = body?.cabaPct === null || body?.cabaPct === undefined || body?.cabaPct === '' ? null : Number(body.cabaPct)
    const provincialPct = body?.provincialPct === null || body?.provincialPct === undefined || body?.provincialPct === '' ? null : Number(body.provincialPct)
    const vigenciaDesde = body?.vigenciaDesde ? String(body.vigenciaDesde) : null

    if (!codigo) return NextResponse.json({ error: 'Falta el código.' }, { status: 400 })
    if (!significado) return NextResponse.json({ error: 'Falta el significado.' }, { status: 400 })
    if (!Number.isFinite(ivaPct) || ivaPct < 0) return NextResponse.json({ error: 'El % de IVA no es válido.' }, { status: 400 })
    if (cabaPct !== null && (!Number.isFinite(cabaPct) || cabaPct < 0)) return NextResponse.json({ error: 'El % de CABA no es válido.' }, { status: 400 })
    if (provincialPct !== null && (!Number.isFinite(provincialPct) || provincialPct < 0)) return NextResponse.json({ error: 'El % provincial no es válido.' }, { status: 400 })

    const db = createSupabaseServerAdminClient()
    const { data, error } = await db
      .from('indicadores_impuestos')
      .upsert(
        { codigo, significado, iva_pct: ivaPct, caba_pct: cabaPct, provincial_pct: provincialPct, vigencia_desde: vigenciaDesde, updated_at: new Date().toISOString() },
        { onConflict: 'codigo' },
      )
      .select('codigo, significado, iva_pct, caba_pct, provincial_pct, vigencia_desde, updated_at')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await logActivity({
      userId: user.id, userEmail: user.email ?? '', action: 'crear_indicador_manual',
      resourceType: 'indicadores_impuestos', metadata: { codigo },
    })

    return NextResponse.json({ fila: data })
  }

  const form = await req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Falta el archivo Excel de indicadores.' }, { status: 400 })
  }

  let indicadores
  try {
    indicadores = await parsearIndicadoresExcel(await file.arrayBuffer())
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }

  const db = createSupabaseServerAdminClient()
  const filas = indicadores.map(i => ({
    codigo: i.codigo, significado: i.significado, iva_pct: i.ivaPct, caba_pct: i.cabaPct,
    provincial_pct: i.provincialPct, vigencia_desde: i.vigenciaDesde, updated_at: new Date().toISOString(),
  }))
  const LOTE = 1000
  for (let i = 0; i < filas.length; i += LOTE) {
    const { error } = await db.from('indicadores_impuestos').upsert(filas.slice(i, i + LOTE), { onConflict: 'codigo' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'cargar_indicadores',
    resourceType: 'indicadores_impuestos', metadata: { total: indicadores.length, archivo: file.name },
  })

  return NextResponse.json({ total: indicadores.length })
}

export async function DELETE(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const codigo = (req.nextUrl.searchParams.get('codigo') ?? '').trim().toUpperCase()
  if (!codigo) return NextResponse.json({ error: 'Falta el código a borrar.' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('indicadores_impuestos').delete().eq('codigo', codigo)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'borrar_indicador',
    resourceType: 'indicadores_impuestos', metadata: { codigo },
  })

  return NextResponse.json({ ok: true })
}
