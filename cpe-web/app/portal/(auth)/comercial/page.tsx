import { redirect } from 'next/navigation'
import { createSupabaseServerAdminClient } from '@/lib/supabase'
import Link from 'next/link'
import ComercialClient from './ComercialClient'
import CalendarioComercial from './CalendarioComercial'
import PostItsComercial from './PostItsComercial'
import AccesosWeb from './AccesosWeb'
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

    obtenerMaestroClientes(null).catch(() => ({ periodos: [], periodo: null, filas: [], sugeridos: [] })),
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

  const NAV_ITEMS = [
    { id: 'sec-reportes',    label: 'Reportes' },
    { id: 'sec-forecast',    label: 'Forecast de Precios' },
    { id: 'sec-calendario',  label: 'Calendario' },
    { id: 'sec-fletes',      label: 'Fletes' },
    { id: 'sec-maestro',     label: 'Indicadores de Impuestos' },
    { id: 'sec-referencia',  label: 'Referencia de Mercado' },
    ...(verAccesos ? [{ id: 'sec-accesos', label: 'Accesos Web' }] : []),
  ]

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto', padding: '24px 20px', display: 'flex', gap: 32, alignItems: 'flex-start' }}>

      {/* ── Sidebar de navegación ── */}
      <nav style={{
        width: 190, flexShrink: 0, position: 'sticky', top: 24,
        display: 'none',
      }} className="comercial-sidebar">
        <p style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: '#8e91b0', margin: '0 0 10px' }}>
          Secciones
        </p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {NAV_ITEMS.map(item => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                style={{
                  display: 'block', padding: '7px 10px', borderRadius: 8,
                  fontSize: 13, fontWeight: 500, color: 'var(--fg)',
                  textDecoration: 'none', borderLeft: '2px solid transparent',
                }}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <style>{`@media (min-width: 900px) { .comercial-sidebar { display: block !important; } }`}</style>

      <div style={{ flex: 1, minWidth: 0 }}>

      {/* ── Header ── */}
      <div style={{ marginBottom: 32 }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: '#8e91b0', margin: '0 0 4px' }}>
          Portal
        </p>
        <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--fg)', fontFamily: 'var(--font-display)', margin: 0 }}>
          Reportes Comerciales
        </h1>
      </div>

      {/* ── Reportes ── */}
      <section id="sec-reportes" style={{ marginBottom: 40, scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 16px', fontFamily: 'var(--font-display)' }}>
          Reportes
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>

          {/* Facturación */}
          <ReporteGroup
            label={TYPE_LABELS.facturacion}
            color="#E07B30"
            items={facturacion}
            allHref="/portal?type=facturacion"
          />

          {/* Ventas estimadas */}
          <ReporteGroup
            label={TYPE_LABELS.ingresos}
            color="#1F2566"
            items={ingresos}
            allHref="/portal?type=ingresos"
          />

          {/* Modelo comercial */}
          <ReporteGroup
            label={TYPE_LABELS.comercial}
            color="#2a8a9e"
            items={comercial}
            allHref="/portal?type=comercial"
          />

        </div>
      </section>

      {/* ── Forecast de precios ── */}
      <section id="sec-forecast" style={{ marginBottom: 40, scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
          Forecast de Precios
        </h2>
        <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
          Curva de futuros ICE Brent + Henry Hub — próximos 12 meses
        </p>
        <MacroWidget />
      </section>

      {/* ── Calendario / To-Do ── */}
      <section id="sec-calendario" style={{ marginBottom: 40, scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
          Calendario
        </h2>
        <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
          Notas y pendientes del equipo comercial — fines de semana y feriados de Argentina resaltados
        </p>
        <PostItsComercial />
        <CalendarioComercial />
      </section>

      {/* ── Fletes ── */}
      <section id="sec-fletes" style={{ marginBottom: 40, scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
          Fletes — Razonabilidad vs. Mercado
        </h2>
        <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
          Flete real vs. esperado por cargamento y apertura del spread Brent–FOB
        </p>
        <Link
          href="/portal/comercial/fletes"
          className="btn btn-secondary"
          style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14, display: 'inline-block' }}
        >
          Ver seguimiento de fletes →
        </Link>
      </section>

      {/* ── Indicadores de Impuestos (IVA/IIBB por área) ── */}
      <section id="sec-maestro" style={{ marginBottom: 40, scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
          Indicadores de Impuestos — IVA / IIBB por área
        </h2>
        <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
          Cliente × área × período, con la alícuota de percepción CABA del padrón AGIP y el código de indicador SAP
        </p>
        <Link
          href="/portal/comercial/padron-agip"
          className="btn btn-secondary"
          style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14, display: 'inline-block' }}
        >
          Padrón AGIP — Alícuotas IIBB
        </Link>
        <Link
          href="/portal/comercial/maestro-clientes"
          className="btn btn-secondary"
          style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14, display: 'inline-block', marginLeft: 10 }}
        >
          Ver / editar maestro completo →
        </Link>

        {maestroClientes.filas.length > 0 ? (
          <div style={{ overflowX: 'auto', marginTop: 20 }}>
            <table className="t" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>CUIT</th>
                  <th>Área</th>
                  <th>IVA</th>
                  <th>CABA</th>
                  <th>Provincia</th>
                  <th>Indicador</th>
                </tr>
              </thead>
              <tbody>
                {maestroClientes.filas.map(f => (
                  <tr key={f.id}>
                    <td>{f.cliente}</td>
                    <td>{f.cuit}</td>
                    <td><b>{f.area}</b></td>
                    <td>{f.iva}</td>
                    <td>{f.caba != null ? `${f.caba.toFixed(2).replace('.', ',')}%` : <i style={{ color: '#8e91b0' }}>A definir</i>}</td>
                    <td>{f.provincia ? `${f.provincia}${f.percepcionProvincial != null ? ` ${f.percepcionProvincial}%` : ''}` : '—'}</td>
                    <td><b>{f.indicador ?? '—'}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {maestroClientes.periodo && (
              <p style={{ fontSize: 11, color: '#8e91b0', marginTop: 8 }}>Período: {maestroClientes.periodo}</p>
            )}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: '#8e91b0', marginTop: 16 }}>Todavía no hay clientes cargados en el maestro.</p>
        )}
      </section>

      {/* ── Referencia de Mercado SE ── */}
      <section id="sec-referencia" style={{ scrollMarginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
          Referencia de Mercado
        </h2>
        <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
          Secretaría de Energía · oferta de comercio exterior de líquidos
        </p>
        <ComercialClient seList={seList} isAdmin={isAdmin} />
      </section>

      {/* ── Accesos Web ── */}
      {verAccesos && (
        <section id="sec-accesos" style={{ marginTop: 40, scrollMarginTop: 24 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--fg)', margin: '0 0 4px', fontFamily: 'var(--font-display)' }}>
            Accesos Web
          </h2>
          <p style={{ fontSize: 12, color: '#8e91b0', margin: '0 0 16px' }}>
            Links, usuarios y contraseñas del equipo comercial — visible solo para quienes tienen este permiso habilitado
          </p>
          <AccesosWeb />
        </section>
      )}

      </div>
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
    <div style={{ background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--rule)', overflow: 'hidden' }}>
      {/* Group header */}
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: color, display: 'inline-block' }} />
          <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--fg)' }}>{label}</span>
        </div>
        <Link href={allHref} style={{ fontSize: 11, color: '#8e91b0', textDecoration: 'none' }}>
          Ver todos →
        </Link>
      </div>

      {items.length === 0 ? (
        <p style={{ padding: '20px 18px', fontSize: 13, color: '#8e91b0', margin: 0 }}>Sin reportes publicados.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {items.map((r, i) => (
            <li key={r.id} style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 18px',
              borderBottom: i < items.length - 1 ? '1px solid var(--rule)' : 'none',
            }}>
              <div>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--fg)' }}>{r.titulo}</span>
                <span style={{ fontSize: 11, color: '#8e91b0' }}>{r.periodo}</span>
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
