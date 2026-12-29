import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { requireAnyActiveUser } from '@/lib/admin-auth'
import { isSameOrigin } from '@/lib/csrf'
import type { MacroPoint } from '../route'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const user = await requireAnyActiveUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => null) as { points?: MacroPoint[] } | null
  const points = Array.isArray(body?.points) ? body!.points! : []
  if (points.length === 0) return NextResponse.json({ error: 'Sin datos para exportar' }, { status: 400 })

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Crown Point Energía'
  wb.created = new Date()

  const ws = wb.addWorksheet('Macro')
  ws.columns = [
    { header: 'Mes', key: 'mes', width: 12 },
    { header: 'ICE Brent (USD/bbl)', key: 'brent', width: 22 },
    { header: 'Henry Hub (USD/MMBtu)', key: 'hh', width: 24 },
  ]
  ws.getRow(1).font = { bold: true }

  for (const p of points) {
    if (p.brent <= 0 && p.hh <= 0) continue
    ws.addRow({
      mes: p.label,
      brent: p.brent > 0 ? Number(p.brent.toFixed(2)) : null,
      hh: p.hh > 0 ? Number(p.hh.toFixed(3)) : null,
    })
  }
  ws.getColumn('brent').numFmt = '0.00'
  ws.getColumn('hh').numFmt = '0.000'

  const buffer = await wb.xlsx.writeBuffer()
  const stamp = new Date().toISOString().slice(0, 10)

  return new NextResponse(buffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="macro-cpe-${stamp}.xlsx"`,
    },
  })
}
