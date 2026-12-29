import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { obtenerMaestroClientes } from '@/lib/comercial/maestroClientes'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  try {
    const resultado = await obtenerMaestroClientes(req.nextUrl.searchParams.get('periodo'))
    return NextResponse.json(resultado)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
