import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { buscarClientesEnPadron, type ClienteSap } from '@/lib/parsers/padronAgip'
import { extraerTxtDeZip } from '@/lib/zip-lite'
import { extraerTxtDeRar } from '@/lib/rar-lite'
import { getCurrentUserAndRole, logActivity } from '@/lib/roles'
import { isSameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'
export const maxDuration = 300

// Un solo archivo directo dentro de "padron-agip/", sin "/" extra ni ".." --
// el path viaja desde el cliente y se usa directo contra Storage.
const PADRON_PATH_RE = /^padron-agip\/[^/]+$/

// El padrón de AGIP pesa decenas/cientos de MB (millones de líneas) -- se
// sube directo del browser a Supabase Storage (bucket "documents") y acá
// sólo se recibe el path, se descarga en streaming y se compara línea por
// línea contra los clientes SAP cargados, sin pasar el archivo entero por
// el body de esta request (Vercel limita el tamaño de body de las
// funciones serverless).
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { path } = await req.json().catch(() => ({ path: null }))
  if (!path || typeof path !== 'string' || !PADRON_PATH_RE.test(path) || path.includes('..')) {
    return NextResponse.json({ error: 'Falta el path del padrón subido.' }, { status: 400 })
  }

  const db = createSupabaseServerAdminClient()

  // Un cliente oculto no se cruza contra el padrón -- se excluye acá, no
  // solo en la vista, así no vuelve a aparecer en ninguna carga futura.
  const { data: clientesRows, error: clientesErr } = await db
    .from('sap_clientes')
    .select('cuit, codigo_sap, razon_social')
    .eq('oculto', false)
  if (clientesErr) return NextResponse.json({ error: clientesErr.message }, { status: 500 })
  if (!clientesRows || clientesRows.length === 0) {
    return NextResponse.json({ error: 'No hay clientes SAP cargados todavía -- subí primero el Excel de clientes.' }, { status: 400 })
  }
  const clientesPorCuit = new Map<string, ClienteSap>(
    clientesRows.map(c => [c.cuit, { cuit: c.cuit, codigoSap: c.codigo_sap, razonSocial: c.razon_social ?? '' }])
  )

  const { data: descarga, error: descargaErr } = await db.storage.from('documents').download(path)
  if (descargaErr || !descarga) {
    return NextResponse.json({ error: descargaErr?.message ?? 'No se pudo descargar el padrón subido.' }, { status: 400 })
  }

  // El .zip/.rar viaja comprimido tal cual hasta Storage (pesa una fracción
  // del padrón real); se descomprime acá antes de parsearlo línea por línea.
  let streamParaParsear: ReadableStream<Uint8Array>
  if (/\.zip$/i.test(path) || /\.rar$/i.test(path)) {
    try {
      const buf = await descarga.arrayBuffer()
      const txt = /\.rar$/i.test(path) ? await extraerTxtDeRar(buf) : extraerTxtDeZip(buf)
      streamParaParsear = new Blob([new Uint8Array(txt)]).stream()
    } catch (e) {
      await db.storage.from('documents').remove([path])
      return NextResponse.json({ error: `Error al descomprimir el padrón: ${(e as Error).message}` }, { status: 400 })
    }
  } else {
    streamParaParsear = descarga.stream()
  }

  let matches, periodo
  try {
    ;({ matches, periodo } = await buscarClientesEnPadron(streamParaParsear, clientesPorCuit))
  } catch (e) {
    return NextResponse.json({ error: `Error leyendo el padrón: ${(e as Error).message}` }, { status: 400 })
  } finally {
    await db.storage.from('documents').remove([path])
  }

  // Se guarda el cruce con historial por período (mes de facturación al que
  // corresponde el padrón), así la grilla del maestro de clientes puede
  // traer la alícuota que correspondía a un mes anterior, no solo la última.
  if (periodo && matches.length > 0) {
    const filas = matches.map(m => ({
      periodo,
      cuit: m.cuit,
      alicuota_percepcion: m.alicuotaPercepcion,
      alicuota_retencion: m.alicuotaRetencion,
      caracter: m.caracter,
      vigencia_desde: m.vigenciaDesde,
      vigencia_hasta: m.vigenciaHasta,
      nombre: m.nombre,
    }))
    const LOTE = 1000
    for (let i = 0; i < filas.length; i += LOTE) {
      const { error } = await db.from('padron_agip_historico').upsert(filas.slice(i, i + LOTE), { onConflict: 'periodo,cuit' })
      if (error) return NextResponse.json({ error: `Error guardando el historial del padrón: ${error.message}` }, { status: 500 })
    }

    // Solo hace falta el historial reciente para el maestro de clientes --
    // se borran los períodos más viejos y se dejan sólo los últimos 2.
    const PERIODOS_A_CONSERVAR = 2
    const { data: periodosRows } = await db
      .from('padron_agip_historico')
      .select('periodo, vigencia_desde')
      .order('vigencia_desde', { ascending: false })
    if (periodosRows) {
      const periodosUnicos = [...new Set(periodosRows.map(p => p.periodo))]
      const periodosABorrar = periodosUnicos.slice(PERIODOS_A_CONSERVAR)
      if (periodosABorrar.length > 0) {
        await db.from('padron_agip_historico').delete().in('periodo', periodosABorrar)
      }
    }
  }

  await logActivity({
    userId: user.id, userEmail: user.email ?? '', action: 'procesar_padron_agip',
    resourceType: 'padron_agip', metadata: { matches: matches.length, periodo },
  })

  matches.sort((a, b) => a.razonSocialSap.localeCompare(b.razonSocialSap))
  return NextResponse.json({ matches, periodo })
}
