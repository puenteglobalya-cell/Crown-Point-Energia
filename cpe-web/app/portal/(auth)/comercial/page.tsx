import { redirect } from 'next/navigation'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import Link from 'next/link'
import ComercialClient from './ComercialClient'
import CalendarioComercial from './CalendarioComercial'
import PostItsComercial from './PostItsComercial'
import AccesosWeb from './AccesosWeb'
import IndicadoresSAP from './IndicadoresSAP'
import ComercialShell from './ComercialShell'
import NavButton from './NavButton'
import { MacroWidget } from '../MacroWidget'
import { getCurrentUserAndRole } from '@/lib/roles'
import { obtenerMaestroClientes } from '@/lib/comercial/maestroClientes'

export const dynamic = 'force-dynamic'

const TYPE_LABELS: Record<string, string> = {
  facturacion: 'Facturación',
  ingresos:    'Ventas Estimadas',
  comercial:   'Modelo Comercial',
}

export default async function ComercialPage() {
  const { permissions } = await getCurrentUserAndRole()
  if (!permissions.has('view_comercial')) redirect('/portal')

  const db = createSupabaseServerAdminClient()

  const [facturacionRes, ingresosRes, comercialRes, seRes, maestroClientes] = await Promise.all([
    db.from('reportes')
      .select('id, tipo_id:type_id, titulo, periodo, created_at')
      .eq('type_id', 'facturacion')
      .eq('estado', 'publicado')
      .order('created_at', { ascending: false })
      .limit(20),

    db.from('reportes')
      .select('id, tipo_id:type_id, titulo, periodo, created_at')
      .eq('type_id', 'ingresos')
      .eq('estado', 'publicado')
      .order('created_at', { ascending: false })
      .limit(20),

    db.from('reportes')
      .select('id, tipo_id:type_id, titulo, periodo, created_at')
      .eq('type_id', 'comercial')
      .eq('estado', 'publicado')
      .order('created_at', { ascending: false })
      .limit(20),

    db.from('se_referencias')
      .select('id, fecha_desde, fecha_hasta, scraped_at, headers, filas, brent_ref')
      .order('fecha_desde', { ascending: false })
      .limit(24),

    obtenerMaestroClientes(null).catch(() => ({ periodos: [], periodo: null, filas: [], sugeridos: [], indicadoresInfo: [] })),
  ])

  type ReporteRow = { id: string; tipo_id: string | null; titulo: string; periodo: string; created_at: string }

  // Rows already come sorted by created_at desc — keep only the latest
  // upload per período, so re-uploads of the same month don't clutter the list.
  function latestPerPeriodo(rows: ReporteRow[]) {
    const seen = new Set<string>()
    const out: ReporteRow[] = []
    for (const r of rows) {
      if (seen.has(r.periodo)) continue
      seen.add(r.periodo)
      out.push(r)
      if (out.length === 6) break
    }
    return out
  }

  const facturacion = latestPerPeriodo((facturacionRes.data ?? []) as ReporteRow[])
  const ingresos    = latestPerPeriodo((ingresosRes.data    ?? []) as ReporteRow[])
  const comercial   = latestPerPeriodo((comercialRes.data   ?? []) as ReporteRow[])
  const seList      = (seRes.data ?? []) as NonNullable<typeof seRes.data>
  const isAdmin     = permissions.has('manage_users')
  const verAccesos  = permissions.has('view_accesos')

  const totalReportes = facturacion.length + ingresos.length + comercial.length
  const totalClientesUnicos = new Set(maestroClientes.filas.map(f => f.cliente)).size
  const sinIndicador = maestroClientes.filas.filter(f => !f.indicador).length

  // ── Resumen Ejecutivo ──
  const resumen = (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20, marginBottom: 32, alignItems: 'stretch' }}>
        <CardMetrica
          titulo="Reportes publicados"
          valor={String(totalReportes)}
          detalle={`${facturacion.length} facturación · ${ingresos.length} ventas · ${comercial.length} modelo`}
        />
        <CardMetrica
          titulo="Clientes en el maestro"
          valor={String(totalClientesUnicos)}
          detalle={`${maestroClientes.filas.length} combinaciones cliente × área`}
        />
        <CardMetrica
          titulo="Indicadores SAP"
          valor={sinIndicador > 0 ? `${sinIndicador} sin asignar` : 'Todo asignado'}
          detalle="Cliente × Área × Indicador — crítico para facturar"
          destacar={sinIndicador > 0}
          accion={<NavButton target="indicadores" style={navCardBtnStyle}>Ver Indicadores SAP →</NavButton>}
        />
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', margin: '0 0 12px' }}>Últimos reportes</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        <ReporteGroup label={TYPE_LABELS.facturacion} color="#E07B30" items={facturacion} allHref="/portal?type=facturacion" />
        <ReporteGroup label={TYPE_LABELS.ingresos}    color="#1F2566" items={ingresos}    allHref="/portal?type=ingresos" />
        <ReporteGroup label={TYPE_LABELS.comercial}   color="#2a8a9e" items={comercial}   allHref="/portal?type=comercial" />
      </div>
    </div>
  )

  // ── Curvas de Gestión ──
  const curvas = (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Curva de futuros ICE Brent + Henry Hub, con selector de métrica y período.
      </p>
      <MacroWidget />
    </div>
  )

  // ── Calendario ──
  const calendario = (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Notas y pendientes del equipo comercial — fines de semana y feriados de Argentina resaltados.
      </p>
      <PostItsComercial />
      <CalendarioComercial />
    </div>
  )

  // ── Indicadores SAP ──
  const indicadores = (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Modelo 1 Cliente → N Áreas → N Indicadores SAP. Alícuota CABA tomada del Padrón AGIP vigente.
      </p>
      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <Link href="/portal/comercial/padron-agip" className="btn btn-secondary" style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14, borderRadius: 8 }}>
          Padrón AGIP — Alícuotas IIBB
        </Link>
        <Link href="/portal/comercial/maestro-clientes" className="btn btn-secondary" style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14, borderRadius: 8 }}>
          Ver / editar maestro completo →
        </Link>
      </div>
      <IndicadoresSAP
        filas={maestroClientes.filas}
        indicadoresInfo={maestroClientes.indicadoresInfo}
        periodo={maestroClientes.periodo}
        periodos={maestroClientes.periodos}
      />
    </div>
  )

  // ── Tablero y Clientes ──
  const tablero = (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Secretaría de Energía · oferta de comercio exterior de líquidos.
      </p>
      <ComercialClient seList={seList} isAdmin={isAdmin} />
    </div>
  )

  // ── Anexos / Links ──
  const anexos = verAccesos ? (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Links, usuarios y contraseñas del equipo comercial — visible solo para quienes tienen este permiso habilitado.
      </p>
      <AccesosWeb />
    </div>
  ) : null

  return (
    <ComercialShell
      resumen={resumen}
      curvas={curvas}
      calendario={calendario}
      indicadores={indicadores}
      tablero={tablero}
      anexos={anexos}
      verAccesos={verAccesos}
    />
  )
}

const navCardBtnStyle: React.CSSProperties = {
  fontSize: 12.5, fontWeight: 700, color: '#0F172A', background: 'none', border: 'none',
  cursor: 'pointer', padding: 0, textDecoration: 'underline', marginTop: 10, textAlign: 'left',
}

/* ── CardMetrica: una de las 3 tarjetas superiores del Resumen Ejecutivo ── */
function CardMetrica({
  titulo, valor, detalle, destacar, accion,
}: {
  titulo: string
  valor: string
  detalle: string
  destacar?: boolean
  accion?: React.ReactNode
}) {
  return (
    <div style={{
      background: '#FFFFFF', border: `1px solid ${destacar ? '#F59E0B55' : '#E2E8F0'}`, borderRadius: 12,
      padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    }}>
      <div>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: '#94A3B8', margin: '0 0 8px' }}>
          {titulo}
        </p>
        <p style={{ fontSize: 24, fontWeight: 700, color: destacar ? '#B45309' : '#0F172A', margin: '0 0 6px' }}>
          {valor}
        </p>
        <p style={{ fontSize: 12, color: '#64748B', margin: 0 }}>{detalle}</p>
      </div>
      {accion}
    </div>
  )
}

/* ── ReporteGroup sub-component ── */
function ReporteGroup({
  label, color, items, allHref,
}: {
  label:   string
  color:   string
  items:   { id: string; titulo: string; periodo: string; created_at: string }[]
  allHref: string
}) {
  return (
    <div style={{ background: '#FFFFFF', borderRadius: 12, border: '1px solid #E2E8F0', overflow: 'hidden' }}>
      {/* Group header */}
      <div style={{ padding: '14px 18px', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: color, display: 'inline-block' }} />
          <span style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>{label}</span>
        </div>
        <Link href={allHref} style={{ fontSize: 11, color: '#94A3B8', textDecoration: 'none' }}>
          Ver todos →
        </Link>
      </div>

      {items.length === 0 ? (
        <p style={{ padding: '20px 18px', fontSize: 13, color: '#94A3B8', margin: 0 }}>Sin reportes publicados.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {items.map((r, i) => (
            <li key={r.id} style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 18px',
              borderBottom: i < items.length - 1 ? '1px solid #E2E8F0' : 'none',
            }}>
              <div>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#0F172A' }}>{r.titulo}</span>
                <span style={{ fontSize: 11, color: '#94A3B8' }}>{r.periodo}</span>
              </div>
              <Link
                href={`/api/admin/reportes/${r.id}`}
                target="_blank"
                style={{ fontSize: 12, fontWeight: 600, color: color, textDecoration: 'none', flexShrink: 0 }}
              >
                Ver →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
