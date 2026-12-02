import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUserAndRole } from '@/lib/roles'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import { isSameOrigin } from '@/lib/csrf'
import { dbError } from '@/lib/api-error'

export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Borra todas las notas "de la misma serie" que la nota dada -- mismas
// texto/tipo/horario/modalidad que una nota creada vía "Hacer recurrente".
// No hay un id de serie guardado (cada repetición se crea como una fila
// independiente), así que se identifican por coincidencia exacta de esos
// campos, sin importar la fecha.
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { user, permissions } = await getCurrentUserAndRole()
  if (!user || !permissions.has('view_comercial')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const db = createSupabaseServerAdminClient()
  const { data: nota, error: errNota } = await db
    .from('comercial_calendario_notas')
    .select('texto, tipo, hora_inicio, hora_fin, modalidad')
    .eq('id', params.id)
    .single()
  if (errNota) return dbError(errNota)
  if (!nota) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let query = db
    .from('comercial_calendario_notas')
    .delete()
    .eq('texto', nota.texto)
    .eq('tipo', nota.tipo)

  query = nota.hora_inicio === null ? query.is('hora_inicio', null) : query.eq('hora_inicio', nota.hora_inicio)
  query = nota.hora_fin === null ? query.is('hora_fin', null) : query.eq('hora_fin', nota.hora_fin)
  query = nota.modalidad === null ? query.is('modalidad', null) : query.eq('modalidad', nota.modalidad)

  const { data: borradas, error } = await query.select('id')
  if (error) return dbError(error)

  return NextResponse.json({ ok: true, borradas: borradas?.length ?? 0, ids: (borradas ?? []).map(n => n.id) })
}
