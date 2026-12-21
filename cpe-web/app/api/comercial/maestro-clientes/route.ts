import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { getCurrentUserAndRole } from '@/lib/roles'

export const runtime = 'nodejs'

// Único yacimiento en jurisdicción de Chubut -- el resto son CABA/Nación.
// Hardcodeado porque no cambia (a diferencia de la alícuota de CABA, que
// depende del padrón AGIP de cada mes).
const AREA_CHUBUT = 'ET/LT-PQ'

// Fijo por ahora -- no hay todavía una fuente de condición de IVA por
// cliente; si en algún momento varía por cliente, esto pasa a leerse de
// sap_clientes o de un campo nuevo en clientes_areas.
const IVA_FIJO = '21%'

export interface FilaMaestro {
  id: string
  cliente: string
  cuit: string
  area: string
  iva: string
  caba: number | null
  chubut: boolean
  indicador: string | null
}

export interface ClienteSugerido {
  cuit: string
  razonSocial: string
  codigoSap: string
}

export async function GET(req: NextRequest) {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()

  const { data: periodosRows, error: periodosErr } = await db
    .from('padron_agip_historico')
    .select('periodo, vigencia_desde')
    .order('vigencia_desde', { ascending: false })
  if (periodosErr) return NextResponse.json({ error: periodosErr.message }, { status: 500 })

  const periodos: string[] = []
  for (const r of periodosRows ?? []) {
    if (!periodos.includes(r.periodo)) periodos.push(r.periodo)
  }

  const periodoParam = req.nextUrl.searchParams.get('periodo')
  const periodo = periodoParam && periodos.includes(periodoParam) ? periodoParam : (periodos[0] ?? null)

  const { data: clientesAreas, error: caErr } = await db
    .from('clientes_areas')
    .select('id, cliente, cuit, area')
    .order('cliente', { ascending: true })
    .order('area', { ascending: true })
  if (caErr) return NextResponse.json({ error: caErr.message }, { status: 500 })

  let cabaPorCuit = new Map<string, number>()
  if (periodo) {
    const { data: padronRows, error: padronErr } = await db
      .from('padron_agip_historico')
      .select('cuit, alicuota_percepcion')
      .eq('periodo', periodo)
    if (padronErr) return NextResponse.json({ error: padronErr.message }, { status: 500 })
    cabaPorCuit = new Map((padronRows ?? []).map(r => [r.cuit, r.alicuota_percepcion]))
  }

  const filas: FilaMaestro[] = (clientesAreas ?? []).map(ca => ({
    id: ca.id,
    cliente: ca.cliente,
    cuit: ca.cuit,
    area: ca.area,
    iva: IVA_FIJO,
    caba: cabaPorCuit.get(ca.cuit) ?? null,
    chubut: ca.area === AREA_CHUBUT,
    indicador: null,
  }))

  // Clientes SAP (del Excel/alta manual subido en Padrón AGIP) que todavía
  // no tienen ninguna fila cliente×área cargada acá -- para sugerirlos en
  // vez de tener que tipear cada uno a mano de cero.
  const { data: sapRows, error: sapErr } = await db
    .from('sap_clientes')
    .select('cuit, razon_social, codigo_sap')
    .eq('oculto', false)
    .order('razon_social', { ascending: true })
  if (sapErr) return NextResponse.json({ error: sapErr.message }, { status: 500 })

  const cuitsConArea = new Set((clientesAreas ?? []).map(ca => ca.cuit))
  const sugeridos: ClienteSugerido[] = (sapRows ?? [])
    .filter(c => !cuitsConArea.has(c.cuit))
    .map(c => ({ cuit: c.cuit, razonSocial: c.razon_social ?? '', codigoSap: c.codigo_sap }))

  return NextResponse.json({ periodos, periodo, filas, sugeridos })
}
