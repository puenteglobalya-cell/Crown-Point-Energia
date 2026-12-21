import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { parsearClientesSapExcel, normalizarCuit } from '@/lib/parsers/padronAgip'
import { getCurrentUserAndRole, logActivity } from '@/lib/roles'
import { isSameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { count } = await db.from('sap_clientes').select('*', { count: 'exact', head: true })
  const { data: ultimo } = await db
    .from('sap_clientes')
    .select('updated_at')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Con ?lista=1 devuelve además el detalle completo, para el listado
  // editable de alta manual (no hace falta para la carga masiva por Excel).
  if (req.nextUrl.searchParams.get('lista') === '1') {
    const { data: filas, error } = await db
      .from('sap_clientes')
      .select('cuit, codigo_sap, razon_social, oculto, updated_at')
      .order('razon_social', { ascending: true })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ total: count ?? 0, ultimaCarga: ultimo?.updated_at ?? null, filas: filas ?? [] })
  }

  return NextResponse.json({ total: count ?? 0, ultimaCarga: ultimo?.updated_at ?? null })
}

// Alta manual de un solo cliente (JSON), además de la carga masiva por Excel
// (multipart/form-data) -- se distinguen por el content-type de la request.
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const contentType = req.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const body = await req.json().catch(() => null)
    const cuit = normalizarCuit(body?.cuit)
    const codigoSap = String(body?.codigoSap ?? '').trim()
    const razonSocial = String(body?.razonSocial ?? '').trim()

    if (cuit.length < 10) return NextResponse.json({ error: 'El CUIT no es válido.' }, { status: 400 })
    if (!codigoSap) return NextResponse.json({ error: 'Falta el código SAP.' }, { status: 400 })

    const db = createSupabaseServerAdminClient()
    const { data, error } = await db
      .from('sap_clientes')
      .upsert({ cuit, codigo_sap: codigoSap, razon_social: razonSocial, updated_at: new Date().toISOString() }, { onConflict: 'cuit' })
      .select('cuit, codigo_sap, razon_social, updated_at')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await logActivity({
      userId: user.id, userEmail: user.email ?? '', action: 'crear_cliente_sap_manual',
      resourceType: 'sap_clientes', metadata: { cuit, codigoSap, razonSocial },
    })

    return NextResponse.json({ fila: data })
  }

  const form = await req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Falta el archivo Excel de clientes SAP.' }, { status: 400 })
  }

  let clientes
  try {
    clientes = await parsearClientesSapExcel(await file.arrayBuffer())
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
  if (clientes.length === 0) {
    return NextResponse.json({ error: 'No se encontraron clientes con CUIT y código SAP en el Excel.' }, { status: 400 })
  }

  const db = createSupabaseServerAdminClient()
  const filas = clientes.map(c => ({
    cuit: c.cuit, codigo_sap: c.codigoSap, razon_social: c.razonSocial, updated_at: new Date().toISOString(),
  }))
  // Upsert en lotes para no exceder el límite de una sola request a PostgREST.
  const LOTE = 1000
  for (let i = 0; i < filas.length; i += LOTE) {
    const { error } = await db.from('sap_clientes').upsert(filas.slice(i, i + LOTE), { onConflict: 'cuit' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'cargar_clientes_sap',
    resourceType: 'sap_clientes', metadata: { total: clientes.length, archivo: file.name },
  })

  return NextResponse.json({ total: clientes.length })
}

// Ocultar/mostrar un cliente (no lo borra -- un cliente oculto deja de
// aparecer en el cruce de cualquier carga futura del padrón AGIP).
export async function PATCH(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const cuit = normalizarCuit(body?.cuit)
  const oculto = Boolean(body?.oculto)
  if (cuit.length < 10) return NextResponse.json({ error: 'Falta el CUIT.' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('sap_clientes').update({ oculto }).eq('cuit', cuit)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: oculto ? 'ocultar_cliente_sap' : 'mostrar_cliente_sap',
    resourceType: 'sap_clientes', metadata: { cuit },
  })

  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const cuit = normalizarCuit(req.nextUrl.searchParams.get('cuit'))
  if (cuit.length < 10) return NextResponse.json({ error: 'Falta el CUIT a borrar.' }, { status: 400 })

  const db = createSupabaseServerAdminClient()
  const { error } = await db.from('sap_clientes').delete().eq('cuit', cuit)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'borrar_cliente_sap',
    resourceType: 'sap_clientes', metadata: { cuit },
  })

  return NextResponse.json({ ok: true })
}
