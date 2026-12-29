'use client'

import { useMemo, useState } from 'react'
import type { FilaMaestro, IndicadorInfo } from '@/lib/comercial/maestroClientes'

type Pill = 'todos' | 'caba' | 'chubut' | 'exento'

export default function IndicadoresSAP({
  filas: filasIniciales, indicadoresInfo, periodo: periodoInicial, periodos,
}: {
  filas: FilaMaestro[]
  indicadoresInfo: IndicadorInfo[]
  periodo: string | null
  periodos: string[]
}) {
  const [filas, setFilas] = useState(filasIniciales)
  const [periodo, setPeriodo] = useState(periodoInicial)
  const [cargandoPeriodo, setCargandoPeriodo] = useState(false)
  const [vista, setVista] = useState<'cliente' | 'tabla'>('cliente')
  const [busqueda, setBusqueda] = useState('')
  const [clienteSel, setClienteSel] = useState('')
  const [areaSel, setAreaSel] = useState('')
  const [pill, setPill] = useState<Pill>('todos')
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set())
  const [copiado, setCopiado] = useState('')

  async function cambiarPeriodo(nuevoPeriodo: string) {
    setPeriodo(nuevoPeriodo)
    setCargandoPeriodo(true)
    try {
      const res = await fetch(`/api/comercial/maestro-clientes?periodo=${encodeURIComponent(nuevoPeriodo)}`)
      if (res.ok) {
        const data = await res.json() as { periodo: string | null; filas: FilaMaestro[] }
        setFilas(data.filas)
        setPeriodo(data.periodo)
      }
    } finally {
      setCargandoPeriodo(false)
    }
  }

  const significadoPorCodigo = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of indicadoresInfo) if (i.significado) m.set(i.codigo, i.significado)
    return m
  }, [indicadoresInfo])

  const clientes = useMemo(() => Array.from(new Set(filas.map(f => f.cliente))).sort(), [filas])
  const areas = useMemo(() => Array.from(new Set(filas.map(f => f.area))).sort(), [filas])

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return filas.filter(f => {
      if (q && !(`${f.cliente} ${f.cuit} ${f.indicador ?? ''} ${f.area}`.toLowerCase().includes(q))) return false
      if (clienteSel && f.cliente !== clienteSel) return false
      if (areaSel && f.area !== areaSel) return false
      if (pill === 'caba' && !(f.caba != null && f.caba > 0)) return false
      if (pill === 'chubut' && f.provincia !== 'Chubut') return false
      if (pill === 'exento' && !(f.caba === 0 || f.caba == null)) return false
      return true
    })
  }, [filas, busqueda, clienteSel, areaSel, pill])

  const porCliente = useMemo(() => {
    const m = new Map<string, FilaMaestro[]>()
    for (const f of filtradas) {
      if (!m.has(f.cliente)) m.set(f.cliente, [])
      m.get(f.cliente)!.push(f)
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtradas])

  function toggleCliente(cliente: string) {
    setExpandidos(prev => {
      const next = new Set(prev)
      if (next.has(cliente)) next.delete(cliente); else next.add(cliente)
      return next
    })
  }

  function copiarIndicador(codigo: string) {
    navigator.clipboard.writeText(codigo).then(() => {
      setCopiado(codigo)
      setTimeout(() => setCopiado(''), 1800)
    }).catch(() => {})
  }

  const PILLS: { id: Pill; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'caba', label: 'CABA' },
    { id: 'chubut', label: 'Chubut' },
    { id: 'exento', label: 'Exento / 0%' },
  ]

  return (
    <div>
      {/* Barra de filtros */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
        <input
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          placeholder="Buscar cliente, CUIT o indicador…"
          style={{ fontSize: 13, padding: '8px 12px', borderRadius: 8, border: '1px solid #E2E8F0', minWidth: 220, flex: 1 }}
        />
        <select value={clienteSel} onChange={e => setClienteSel(e.target.value)} style={selStyle}>
          <option value="">Todos los clientes</option>
          {clientes.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={areaSel} onChange={e => setAreaSel(e.target.value)} style={selStyle}>
          <option value="">Todas las áreas</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <div style={{ display: 'flex', gap: 6 }}>
          {PILLS.map(p => (
            <button
              key={p.id}
              onClick={() => setPill(p.id)}
              style={{
                fontSize: 12, padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
                border: pill === p.id ? '1px solid #0F172A' : '1px solid #E2E8F0',
                background: pill === p.id ? '#0F172A' : '#FFFFFF',
                color: pill === p.id ? '#FFFFFF' : '#475569',
                fontWeight: 600,
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', borderRadius: 8, border: '1px solid #E2E8F0', overflow: 'hidden' }}>
          <button
            onClick={() => setVista('cliente')}
            style={{ fontSize: 12, padding: '7px 14px', border: 'none', cursor: 'pointer', fontWeight: 600, background: vista === 'cliente' ? '#0F172A' : '#FFFFFF', color: vista === 'cliente' ? '#FFFFFF' : '#475569' }}
          >
            Por Cliente
          </button>
          <button
            onClick={() => setVista('tabla')}
            style={{ fontSize: 12, padding: '7px 14px', border: 'none', cursor: 'pointer', fontWeight: 600, background: vista === 'tabla' ? '#0F172A' : '#FFFFFF', color: vista === 'tabla' ? '#FFFFFF' : '#475569' }}
          >
            Tabla plana
          </button>
        </div>
      </div>

      {periodo && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: '#64748B' }}>Padrón AGIP (alícuota CABA) del período:</span>
          {periodos.length > 1 ? (
            <select
              value={periodo}
              onChange={e => cambiarPeriodo(e.target.value)}
              style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 8px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#0F172A' }}
            >
              {periodos.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          ) : (
            <strong style={{ fontSize: 11.5, color: '#0F172A' }}>{periodo}</strong>
          )}
          {cargandoPeriodo && <span style={{ fontSize: 11, color: '#94A3B8' }}>Actualizando…</span>}
        </div>
      )}

      {filtradas.length === 0 ? (
        <p style={{ fontSize: 13, color: '#64748B' }}>No hay resultados para los filtros aplicados.</p>
      ) : vista === 'tabla' ? (
        <TablaPlana filas={filtradas} significadoPorCodigo={significadoPorCodigo} copiado={copiado} onCopiar={copiarIndicador} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <button onClick={() => setExpandidos(new Set(porCliente.map(([c]) => c)))} style={linkBtn}>Expandir todos</button>
            <span style={{ color: '#CBD5E1' }}>·</span>
            <button onClick={() => setExpandidos(new Set())} style={linkBtn}>Colapsar todos</button>
          </div>
          {porCliente.map(([cliente, filasCliente]) => {
            const abierto = expandidos.has(cliente)
            const pendientes = filasCliente.filter(f => !f.indicador).length
            return (
              <div key={cliente} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12, overflow: 'hidden' }}>
                <button
                  onClick={() => toggleCliente(cliente)}
                  style={{
                    width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '14px 18px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>{cliente}</span>
                  <span style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 10 }}>
                    {pendientes > 0 && (
                      <span style={{
                        fontSize: 10.5, fontWeight: 700, color: '#B45309', background: '#FEF3C7',
                        border: '1px solid #FDE68A', borderRadius: 999, padding: '2px 9px',
                      }}>
                        {pendientes === filasCliente.length ? 'Sin asignar' : `${pendientes} pendiente${pendientes !== 1 ? 's' : ''}`}
                      </span>
                    )}
                    {filasCliente.length} área{filasCliente.length !== 1 ? 's' : ''}
                    <span style={{ fontSize: 14, transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>⌄</span>
                  </span>
                </button>
                {abierto && (
                  <div style={{ borderTop: '1px solid #E2E8F0' }}>
                    <TablaPlana filas={filasCliente} significadoPorCodigo={significadoPorCodigo} copiado={copiado} onCopiar={copiarIndicador} ocultarCliente />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function TablaPlana({
  filas, significadoPorCodigo, copiado, onCopiar, ocultarCliente,
}: {
  filas: FilaMaestro[]
  significadoPorCodigo: Map<string, string>
  copiado: string
  onCopiar: (codigo: string) => void
  ocultarCliente?: boolean
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#F1F5F9' }}>
            {!ocultarCliente && <Th style={{ minWidth: 260 }}>Cliente</Th>}
            <Th>Área</Th>
            <Th>Indicador</Th>
            <Th style={{ minWidth: 260 }}>Nombre / Descripción</Th>
            <Th>IVA</Th>
            <Th>CABA</Th>
            <Th>Chubut</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.id} style={{ borderTop: '1px solid #E2E8F0' }}>
              {!ocultarCliente && <Td style={{ minWidth: 260, whiteSpace: 'normal' }}>{f.cliente}</Td>}
              <Td><b>{f.area}</b></Td>
              <Td>
                {f.indicador ? (
                  <span style={{
                    display: 'inline-block', fontSize: 12, fontWeight: 700, padding: '3px 9px',
                    borderRadius: 6, background: '#F1F5F9', color: '#0F172A',
                  }}>
                    {f.indicador}
                  </span>
                ) : <i style={{ color: '#94A3B8' }}>Sin asignar</i>}
              </Td>
              <Td style={{ minWidth: 260, whiteSpace: 'normal' }}>
                {f.indicador ? (significadoPorCodigo.get(f.indicador) ?? <i style={{ color: '#94A3B8' }}>—</i>) : '—'}
              </Td>
              <Td>{f.iva}</Td>
              <Td>{f.caba != null ? `${f.caba.toFixed(2).replace('.', ',')}%` : <i style={{ color: '#94A3B8' }}>A definir</i>}</Td>
              <Td>
                {f.provincia === 'Chubut'
                  ? (f.percepcionProvincial != null ? `${f.percepcionProvincial}%` : <i style={{ color: '#94A3B8' }}>—</i>)
                  : <span style={{ color: '#CBD5E1' }}>—</span>}
              </Td>
              <Td>
                {f.indicador && (
                  <button
                    onClick={() => onCopiar(f.indicador!)}
                    style={{
                      fontSize: 11, padding: '4px 10px', borderRadius: 8, cursor: 'pointer',
                      border: '1px solid #E2E8F0', background: copiado === f.indicador ? '#0F172A' : '#FFFFFF',
                      color: copiado === f.indicador ? '#FFFFFF' : '#475569', fontWeight: 600,
                    }}
                  >
                    {copiado === f.indicador ? '✓ Copiado' : 'Copiar'}
                  </button>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Th({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <th style={{ textAlign: 'left', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '.03em', whiteSpace: 'nowrap', ...style }}>
      {children}
    </th>
  )
}

function Td({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: '#334155', ...style }}>
      {children}
    </td>
  )
}

const selStyle: React.CSSProperties = { fontSize: 13, padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', background: '#FFFFFF' }
const linkBtn: React.CSSProperties = { fontSize: 12, color: '#0F172A', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline' }
