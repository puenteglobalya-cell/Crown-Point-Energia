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
import type { DatosFacturacion } from '@/lib/parsers/facturacion'

export const dynamic = 'force-dynamic'

const MES_LABELS_CORTO = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']

// El período crudo de `reportes.periodo` viene como "YYYY-MM" o
// "YYYY-MM_YYYY-MM" (rango) -- lo mostramos como "Mon-YY" o
// "Mon-YY — Mon-YY" para que coincida con el título del reporte.
function formatPeriodoLabel(periodo: string): string {
  function unMes(s: string): string | null {
    const m = s.match(/^(\d{4})-(\d{2})$/)
    if (!m) return null
    const mes = MES_LABELS_CORTO[parseInt(m[2], 10) - 1]
    return mes ? `${mes}-${m[1].slice(2)}` : null
  }
  const rango = periodo.split('_')
  if (rango.length === 2) {
    const [a, b] = rango.map(unMes)
    if (a && b) return a === b ? a : `${a} — ${b}`
  }
  return unMes(periodo) ?? periodo
}

const TYPE_LABELS: Record<string, string> = {
  facturacion: 'Facturación',
  ingresos:    'Ventas Estimadas',
  comercial:   'Modelo Comercial',
}

export default async function ComercialPage() {
  const { permissions } = await getCurrentUserAndRole()
  if (!permissions.has('view_comercial')) redirect('/portal')

  const db = createSupabaseServerAdminClient()

  // Fecha de hoy/mañana en huso horario de Argentina (sin DST, así que un
  // offset fijo de -3hs alcanza para no depender de Intl por entorno).
  const ahoraAr = new Date(Date.now() - 3 * 60 * 60 * 1000)
  const hoyIso = ahoraAr.toISOString().slice(0, 10)
  const mananaIso = new Date(ahoraAr.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const [facturacionRes, ingresosRes, comercialRes, seRes, maestroClientes, notasRes, tiposRes, facturacionDetalleRes] = await Promise.all([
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

    db.from('comercial_calendario_notas')
      .select('id, fecha, texto, hecho, tipo, hora_inicio, hora_fin, modalidad')
      .gte('fecha', hoyIso)
      .lte('fecha', mananaIso)
      .order('fecha', { ascending: true })
      .order('hora_inicio', { ascending: true, nullsFirst: false }),

    db.from('comercial_calendario_tipos')
      .select('id, nombre, color, orden')
      .order('orden', { ascending: true }),

    db.from('reportes')
      .select('id, titulo, periodo, datos')
      .eq('type_id', 'facturacion')
      .eq('estado', 'publicado')
      .order('created_at', { ascending: false })
      .limit(1),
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

  type NotaRow = {
    id: string; fecha: string; texto: string; hecho: boolean; tipo: string | null
    hora_inicio: string | null; hora_fin: string | null; modalidad: 'presencial' | 'virtual' | null
  }
  type TipoCategoria = { id: string; nombre: string; color: string }
  const notasAgenda = (notasRes.data ?? []) as NotaRow[]
  const coloresPorTipo = new Map(((tiposRes.data ?? []) as TipoCategoria[]).map(t => [t.id, t.color]))
  const notasHoy = notasAgenda.filter(n => n.fecha === hoyIso)
  const notasManana = notasAgenda.filter(n => n.fecha === mananaIso)

  // ── Facturación definitiva (último reporte de facturación publicado) ──
  const facturacionReporte = facturacionDetalleRes.data?.[0] as { id: string; titulo: string; periodo: string; datos: DatosFacturacion } | undefined
  const facturacionDatos = facturacionReporte?.datos ?? null

  type ResumenBloque = { bloque: string; volumen: number; dolares: number; precio: number | null }
  function resumenPorBloque(datos: DatosFacturacion, filtro: (l: DatosFacturacion['lineas'][number]) => boolean, orden: string[]): ResumenBloque[] {
    const m = new Map<string, { volumen: number; dolares: number }>()
    for (const l of datos.lineas) {
      if (!filtro(l)) continue
      if (!m.has(l.bloque)) m.set(l.bloque, { volumen: 0, dolares: 0 })
      const acc = m.get(l.bloque)!
      acc.volumen += l.cantidad
      acc.dolares += l.importe_usd
    }
    const rows = Array.from(m.entries()).map(([bloque, acc]) => ({
      bloque, volumen: acc.volumen, dolares: acc.dolares,
      precio: acc.volumen !== 0 ? acc.dolares / acc.volumen : null,
    }))
    return rows.sort((a, b) => {
      const ia = orden.indexOf(a.bloque), ib = orden.indexOf(b.bloque)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
  }

  const resumenPetroleo = facturacionDatos
    ? resumenPorBloque(facturacionDatos, l => l.es_petroleo, ['ET', 'PCKK', 'CH', 'PPC', 'ENA'])
    : []
  const resumenGas = facturacionDatos
    ? resumenPorBloque(facturacionDatos, l => l.es_gas, ['Gas'])
    : []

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

      <div style={{
        background: '#F8FAFC', border: '1px solid #E2E8F0', borderLeft: '4px solid #334155',
        borderRadius: 12, padding: 20, marginBottom: 32,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', margin: 0 }}>Agenda — hoy y mañana</h3>
          <NavButton
            target="calendario"
            style={{
              fontSize: 12.5, fontWeight: 600, color: '#334155', background: '#FFFFFF',
              border: '1px solid #CBD5E1', borderRadius: 8, padding: '7px 14px', cursor: 'pointer',
            }}
          >
            Ver calendario completo →
          </NavButton>
        </div>
        <div className="cs-agenda-cols" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 0 }}>
          <style>{`@media (min-width: 640px) { .cs-agenda-cols { grid-template-columns: 1fr 1fr !important; column-gap: 24px; } .cs-agenda-cols > div:first-child { border-right: 1px solid #E2E8F0; padding-right: 24px; } }`}</style>
          <AgendaDia titulo="Hoy" notas={notasHoy} coloresPorTipo={coloresPorTipo} />
          <div style={{ paddingTop: 20 }} className="cs-agenda-manana">
            <style>{`@media (min-width: 640px) { .cs-agenda-manana { padding-top: 0 !important; padding-left: 0; } }`}</style>
            <AgendaDia titulo="Mañana" notas={notasManana} coloresPorTipo={coloresPorTipo} />
          </div>
        </div>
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

  // ── Facturación ──
  const facturacion_vista = (
    <div>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px' }}>
        Precios, volúmenes y dólares definitivos facturados — último reporte de facturación publicado.
      </p>
      {!facturacionDatos ? (
        <p style={{ fontSize: 13, color: '#94A3B8' }}>Todavía no hay ningún reporte de facturación publicado.</p>
      ) : (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', margin: '0 0 2px' }}>{facturacionReporte?.titulo}</h3>
              <p style={{ fontSize: 12, color: '#64748B', margin: 0 }}>Período: {facturacionDatos.periodo}</p>
            </div>
            <Link
              href={`/api/admin/reportes/${facturacionReporte?.id}`}
              target="_blank"
              style={{
                fontSize: 12.5, fontWeight: 600, color: '#334155', background: '#FFFFFF',
                border: '1px solid #CBD5E1', borderRadius: 8, padding: '7px 14px', textDecoration: 'none',
              }}
            >
              Ver reporte completo →
            </Link>
          </div>

          <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '.03em' }}>Petróleo</h4>
          <TablaFacturacionBloques filas={resumenPetroleo} unidad="bbl" />

          {resumenGas.length > 0 && (
            <>
              <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', margin: '28px 0 10px', textTransform: 'uppercase', letterSpacing: '.03em' }}>Gas</h4>
              <TablaFacturacionBloques filas={resumenGas} unidad="m³" />
            </>
          )}

          <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', margin: '28px 0 10px', textTransform: 'uppercase', letterSpacing: '.03em' }}>Dólares facturados por mes</h4>
          <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12, overflow: 'hidden', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#F1F5F9' }}>
                  {facturacionDatos.meses.map(m => (
                    <th key={m} style={{ textAlign: 'right', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                      {facturacionDatos.mes_labels[m] ?? m}
                    </th>
                  ))}
                  <th style={{ textAlign: 'right', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#0F172A', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderTop: '1px solid #E2E8F0' }}>
                  {facturacionDatos.meses.map(m => (
                    <td key={m} style={{ textAlign: 'right', padding: '10px 14px', color: '#334155', whiteSpace: 'nowrap' }}>
                      US$ {Math.round(facturacionDatos.resumen.por_mes[m] ?? 0).toLocaleString('es-AR')}
                    </td>
                  ))}
                  <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                    US$ {Math.round(facturacionDatos.resumen.neto).toLocaleString('es-AR')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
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
      facturacion={facturacion_vista}
      tablero={tablero}
      anexos={anexos}
      verAccesos={verAccesos}
      eventosHoyManana={notasHoy.length + notasManana.length}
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

/* ── AgendaDia: lista de notas del calendario de un día, dentro del Resumen ── */
function AgendaDia({
  titulo, notas, coloresPorTipo,
}: {
  titulo: string
  notas: { id: string; texto: string; hecho: boolean; tipo: string | null; hora_inicio: string | null; hora_fin: string | null; modalidad: 'presencial' | 'virtual' | null }[]
  coloresPorTipo: Map<string, string>
}) {
  return (
    <div>
      <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: '#94A3B8', margin: '0 0 10px' }}>
        {titulo}
      </p>
      {notas.length === 0 ? (
        <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>Sin eventos.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {notas.map(n => (
            <li key={n.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%', marginTop: 6, flexShrink: 0,
                background: coloresPorTipo.get(n.tipo ?? '') ?? '#2a8a9e',
              }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <p style={{ fontSize: 13.5, fontWeight: 700, color: n.hecho ? '#94A3B8' : '#0F172A', margin: 0, textDecoration: n.hecho ? 'line-through' : 'none' }}>
                  {n.texto}
                </p>
                {(n.hora_inicio || n.modalidad) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {n.hora_inicio && (
                      <span style={{
                        fontSize: 11, fontWeight: 700, color: '#334155', background: '#E2E8F0',
                        borderRadius: 999, padding: '2px 9px', letterSpacing: '.01em',
                      }}>
                        {n.hora_inicio.slice(0, 5)}{n.hora_fin ? `–${n.hora_fin.slice(0, 5)}` : ''}
                      </span>
                    )}
                    {n.modalidad && (
                      <span style={{ fontSize: 11.5, color: '#64748B' }}>
                        {n.modalidad === 'presencial' ? 'Presencial' : 'Virtual'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ── TablaFacturacionBloques: precio/volumen/dólares por bloque, en la vista Facturación ── */
function TablaFacturacionBloques({
  filas, unidad,
}: {
  filas: { bloque: string; volumen: number; dolares: number; precio: number | null }[]
  unidad: string
}) {
  if (filas.length === 0) return <p style={{ fontSize: 13, color: '#94A3B8' }}>Sin datos.</p>
  const totalVolumen = filas.reduce((a, f) => a + f.volumen, 0)
  const totalDolares = filas.reduce((a, f) => a + f.dolares, 0)
  return (
    <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12, overflow: 'hidden', overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#F1F5F9' }}>
            <th style={{ textAlign: 'left', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Área</th>
            <th style={{ textAlign: 'right', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Volumen ({unidad})</th>
            <th style={{ textAlign: 'right', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Precio prom. (US$/{unidad})</th>
            <th style={{ textAlign: 'right', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Dólares facturados</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.bloque} style={{ borderTop: '1px solid #E2E8F0' }}>
              <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0F172A' }}>{f.bloque}</td>
              <td style={{ textAlign: 'right', padding: '10px 14px', color: '#334155' }}>{Math.round(f.volumen).toLocaleString('es-AR')}</td>
              <td style={{ textAlign: 'right', padding: '10px 14px', color: '#334155' }}>{f.precio != null ? f.precio.toFixed(2).replace('.', ',') : '—'}</td>
              <td style={{ textAlign: 'right', padding: '10px 14px', color: '#334155' }}>US$ {Math.round(f.dolares).toLocaleString('es-AR')}</td>
            </tr>
          ))}
          <tr style={{ borderTop: '2px solid #E2E8F0', background: '#F8FAFC' }}>
            <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0F172A' }}>Total</td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 700, color: '#0F172A' }}>{Math.round(totalVolumen).toLocaleString('es-AR')}</td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 700, color: '#0F172A' }}>
              {totalVolumen !== 0 ? (totalDolares / totalVolumen).toFixed(2).replace('.', ',') : '—'}
            </td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 700, color: '#0F172A' }}>US$ {Math.round(totalDolares).toLocaleString('es-AR')}</td>
          </tr>
        </tbody>
      </table>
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
                <span style={{ fontSize: 11, color: '#94A3B8' }}>{formatPeriodoLabel(r.periodo)}</span>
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
