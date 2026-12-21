import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { getCurrentUserAndRole } from '@/lib/roles'

export const runtime = 'nodejs'

// Provincia de cada yacimiento/área -- hardcodeado porque no cambia (a
// diferencia de la alícuota de CABA, que depende del padrón AGIP de cada
// mes). Sólo determina en qué provincia puede corresponder percepción de
// IIBB local además de CABA -- no calcula ningún % todavía (eso depende de
// si hay ventas en esa provincia, y de cada padrón provincial propio).
const PROVINCIA_POR_AREA: Record<string, string> = {
  'ET/LT-PQ': 'Chubut',
  'PC-KK': 'Santa Cruz',
  'RCLV': 'Tierra del Fuego',
  'CH': 'Mendoza',
  'PPCO': 'Mendoza',
}

// Fijo por ahora -- no hay todavía una fuente de condición de IVA por
// cliente; si en algún momento varía por cliente, esto pasa a leerse de
// sap_clientes o de un campo nuevo en clientes_areas.
const IVA_FIJO = '21%'

export interface FilaMaestro {
  id: string
  cliente: string
  cuit: string
  area: string
  provincia: string | null
  percepcionProvincial: number | null
  iva: string
  caba: number | null
  indicador: string | null
}

const TODAS_LAS_AREAS = ['ET/LT-PQ', 'PC-KK', 'RCLV', 'CH', 'PPCO']

const EPSILON = 0.005

function aproxIguales(a: number, b: number): boolean {
  return Math.abs(a - b) < EPSILON
}

// Busca en el maestro de indicadores el código cuya combinación de IVA +
// CABA + provincial coincide con la fila. Mientras el CABA de la fila no
// esté definido (padrón AGIP sin ese CUIT todavía) no se busca nada, para
// no mostrar un indicador que podría no corresponder.
function buscarIndicador(indicadores: IndicadorMaestro[], caba: number | null, provincial: number | null): string | null {
  if (caba === null) return null
  const cabaNum = caba
  const provincialNum = provincial ?? 0
  const match = indicadores.find(i =>
    aproxIguales(i.iva_pct, 21) &&
    aproxIguales(i.caba_pct ?? 0, cabaNum) &&
    aproxIguales(i.provincial_pct ?? 0, provincialNum),
  )
  return match?.codigo ?? null
}

interface IndicadorMaestro {
  codigo: string
  iva_pct: number
  caba_pct: number | null
  provincial_pct: number | null
}

export interface ClienteSugerido {
  cuit: string
  razonSocial: string
  codigoSap: string
  areasDisponibles: string[]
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
    .select('id, cliente, cuit, area, percepcion_provincial')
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

  const { data: indicadoresRows, error: indErr } = await db
    .from('indicadores_impuestos')
    .select('codigo, iva_pct, caba_pct, provincial_pct')
  if (indErr) return NextResponse.json({ error: indErr.message }, { status: 500 })
  const indicadores: IndicadorMaestro[] = indicadoresRows ?? []

  const filas: FilaMaestro[] = (clientesAreas ?? []).map(ca => {
    const caba = cabaPorCuit.get(ca.cuit) ?? null
    const percepcionProvincial = ca.percepcion_provincial ?? null
    return {
      id: ca.id,
      cliente: ca.cliente,
      cuit: ca.cuit,
      area: ca.area,
      provincia: PROVINCIA_POR_AREA[ca.area] ?? null,
      percepcionProvincial,
      iva: IVA_FIJO,
      caba,
      indicador: buscarIndicador(indicadores, caba, percepcionProvincial),
    }
  })

  // Clientes SAP (del Excel/alta manual subido en Padrón AGIP) a los que
  // todavía les falta alguna área por cargar acá -- un cliente puede estar
  // en más de un yacimiento, así que no se saca de la lista apenas tiene
  // una sola área asignada, sólo cuando ya tiene las 5.
  const { data: sapRows, error: sapErr } = await db
    .from('sap_clientes')
    .select('cuit, razon_social, codigo_sap')
    .eq('oculto', false)
    .order('razon_social', { ascending: true })
  if (sapErr) return NextResponse.json({ error: sapErr.message }, { status: 500 })

  const areasPorCuit = new Map<string, Set<string>>()
  for (const ca of clientesAreas ?? []) {
    if (!areasPorCuit.has(ca.cuit)) areasPorCuit.set(ca.cuit, new Set())
    areasPorCuit.get(ca.cuit)!.add(ca.area)
  }
  const sugeridos: ClienteSugerido[] = (sapRows ?? [])
    .map(c => {
      const asignadas = areasPorCuit.get(c.cuit)
      const areasDisponibles = TODAS_LAS_AREAS.filter(a => !asignadas?.has(a))
      return { cuit: c.cuit, razonSocial: c.razon_social ?? '', codigoSap: c.codigo_sap, areasDisponibles }
    })
    .filter(c => c.areasDisponibles.length > 0)

  return NextResponse.json({ periodos, periodo, filas, sugeridos })
}
