import { NextResponse } from 'next/server'
import { GET as getMacro, type MacroPoint } from '@/app/api/macro/route'
import { buildXlsxResponse } from '@/lib/xlsx-export'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

// "Ene-27" → "2027-01-01T00:00:00Z", para que Excel lo tome como fecha
function labelToIso(label: string): string {
  const [mes, yy] = label.split('-')
  return `20${yy}-${String(MESES.indexOf(mes) + 1).padStart(2, '0')}-01T00:00:00Z`
}

// Mismos datos (y mismo control de acceso) que el widget: reutiliza /api/macro.
export async function GET() {
  const res = await getMacro()
  if (!res.ok) return res

  const { points, updatedAt } = await res.json() as { points: MacroPoint[]; updatedAt: string }
  const rows = points.filter(p => p.brent > 0 || p.hh > 0)
  if (!rows.length) return NextResponse.json({ error: 'Sin precios disponibles' }, { status: 404 })

  // en-CA → YYYY-MM-DD
  const fecha = new Date(updatedAt).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })

  return buildXlsxResponse<MacroPoint>({
    sheetName: 'Brent y Henry Hub',
    filename: `brent-henry-hub_${fecha}.xlsx`,
    rows,
    // 0 significa "sin dato" en /api/macro → celda vacía
    columns: [
      { header: 'Contrato', width: 14, type: 'date', numFmt: 'mmm-yy', get: p => labelToIso(p.label) },
      { header: 'ICE Brent (USD/bbl)', width: 22, type: 'number', get: p => p.brent || undefined },
      { header: 'Henry Hub (USD/MMBtu)', width: 24, type: 'number', numFmt: '#,##0.000', get: p => p.hh || undefined },
    ],
  })
}
