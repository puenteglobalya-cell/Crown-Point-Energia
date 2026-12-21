'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'

type FilaMaestro = {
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

type ClienteArea = { id: string; cliente: string; cuit: string; area: string }
type ClienteSugerido = { cuit: string; razonSocial: string; codigoSap: string; areasDisponibles: string[] }

type IndicadorFila = {
  codigo: string
  significado: string
  iva_pct: number
  caba_pct: number | null
  provincial_pct: number | null
  vigencia_desde: string | null
  updated_at: string
}

const AREAS = ['ET/LT-PQ', 'PC-KK', 'RCLV', 'CH', 'PPCO'] as const

export default function MaestroClientesPage() {
  const [periodos, setPeriodos] = useState<string[]>([])
  const [periodo, setPeriodo] = useState<string | null>(null)
  const [filas, setFilas] = useState<FilaMaestro[]>([])
  const [sugeridos, setSugeridos] = useState<ClienteSugerido[]>([])
  const [areaSugerido, setAreaSugerido] = useState<Record<string, typeof AREAS[number]>>({})
  const [agregandoSugerido, setAgregandoSugerido] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [err, setErr] = useState('')

  const [nuevoCliente, setNuevoCliente] = useState('')
  const [nuevoCuit, setNuevoCuit] = useState('')
  const [nuevaArea, setNuevaArea] = useState<typeof AREAS[number]>('ET/LT-PQ')
  const [guardando, setGuardando] = useState(false)
  const [altaErr, setAltaErr] = useState('')

  const [percepcionDraft, setPercepcionDraft] = useState<Record<string, string>>({})
  const [guardandoPercepcion, setGuardandoPercepcion] = useState<string | null>(null)

  const indFileRef = useRef<HTMLInputElement>(null)
  const [indicadores, setIndicadores] = useState<IndicadorFila[]>([])
  const [mostrarIndicadores, setMostrarIndicadores] = useState(false)
  const [indCargando, setIndCargando] = useState(false)
  const [indErr, setIndErr] = useState('')

  const [nuevoCodigo, setNuevoCodigo] = useState('')
  const [nuevoSignificado, setNuevoSignificado] = useState('')
  const [nuevoIva, setNuevoIva] = useState('21')
  const [nuevoCaba, setNuevoCaba] = useState('')
  const [nuevoProvincial, setNuevoProvincial] = useState('')
  const [indAltaGuardando, setIndAltaGuardando] = useState(false)
  const [indAltaErr, setIndAltaErr] = useState('')
  const [editandoCodigo, setEditandoCodigo] = useState<string | null>(null)

  async function cargarIndicadores() {
    setIndCargando(true)
    try {
      const res = await fetch('/api/comercial/indicadores')
      if (res.ok) {
        const data = await res.json()
        setIndicadores(data.filas ?? [])
      }
    } finally {
      setIndCargando(false)
    }
  }

  async function toggleIndicadores() {
    const next = !mostrarIndicadores
    setMostrarIndicadores(next)
    if (next) await cargarIndicadores()
  }

  async function handleIndicadoresFile(file: File) {
    setIndErr('')
    setIndCargando(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/comercial/indicadores', { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al cargar el Excel de indicadores.')
      await cargarIndicadores()
      setMostrarIndicadores(true)
      await cargar(periodo ?? undefined)
    } catch (e) {
      setIndErr((e as Error).message)
    } finally {
      setIndCargando(false)
      if (indFileRef.current) indFileRef.current.value = ''
    }
  }

  async function agregarIndicadorManual() {
    setIndAltaErr('')
    if (!nuevoCodigo.trim()) { setIndAltaErr('Falta el código.'); return }
    if (!nuevoSignificado.trim()) { setIndAltaErr('Falta el significado.'); return }
    setIndAltaGuardando(true)
    try {
      const res = await fetch('/api/comercial/indicadores', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          codigo: nuevoCodigo.trim(),
          significado: nuevoSignificado.trim(),
          ivaPct: Number(nuevoIva.replace(',', '.')),
          cabaPct: nuevoCaba.trim() === '' ? null : Number(nuevoCaba.replace(',', '.')),
          provincialPct: nuevoProvincial.trim() === '' ? null : Number(nuevoProvincial.replace(',', '.')),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al agregar el indicador.')
      cancelarEdicionIndicador()
      await cargarIndicadores()
      await cargar(periodo ?? undefined)
    } catch (e) {
      setIndAltaErr((e as Error).message)
    } finally {
      setIndAltaGuardando(false)
    }
  }

  function editarIndicador(i: IndicadorFila) {
    setEditandoCodigo(i.codigo)
    setNuevoCodigo(i.codigo)
    setNuevoSignificado(i.significado)
    setNuevoIva(String(i.iva_pct).replace('.', ','))
    setNuevoCaba(i.caba_pct != null ? String(i.caba_pct).replace('.', ',') : '')
    setNuevoProvincial(i.provincial_pct != null ? String(i.provincial_pct).replace('.', ',') : '')
    setIndAltaErr('')
  }

  function cancelarEdicionIndicador() {
    setEditandoCodigo(null)
    setNuevoCodigo('')
    setNuevoSignificado('')
    setNuevoIva('21')
    setNuevoCaba('')
    setNuevoProvincial('')
  }

  async function borrarIndicador(codigo: string) {
    if (!confirm(`¿Borrar el indicador ${codigo}?`)) return
    const res = await fetch(`/api/comercial/indicadores?codigo=${encodeURIComponent(codigo)}`, { method: 'DELETE' })
    if (res.ok) {
      if (editandoCodigo === codigo) cancelarEdicionIndicador()
      await cargarIndicadores()
      await cargar(periodo ?? undefined)
    }
  }

  async function cargar(periodoElegido?: string) {
    setCargando(true)
    setErr('')
    try {
      const qs = periodoElegido ? `?periodo=${encodeURIComponent(periodoElegido)}` : ''
      const res = await fetch(`/api/comercial/maestro-clientes${qs}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al cargar el maestro.')
      setPeriodos(data.periodos ?? [])
      setPeriodo(data.periodo ?? null)
      setFilas(data.filas ?? [])
      setSugeridos(data.sugeridos ?? [])
      setPercepcionDraft(Object.fromEntries(
        (data.filas ?? []).map((f: FilaMaestro) => [f.id, f.percepcionProvincial != null ? String(f.percepcionProvincial).replace('.', ',') : ''])
      ))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargar() }, [])

  async function agregarSugerido(s: ClienteSugerido) {
    setAgregandoSugerido(s.cuit)
    try {
      const area = areaSugerido[s.cuit] ?? s.areasDisponibles[0]
      const res = await fetch('/api/comercial/clientes-areas', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cliente: s.razonSocial || s.cuit, cuit: s.cuit, area }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al agregar el cliente.')
      await cargar(periodo ?? undefined)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setAgregandoSugerido(null)
    }
  }

  async function agregarFila() {
    setAltaErr('')
    if (!nuevoCliente.trim()) { setAltaErr('Falta el nombre del cliente.'); return }
    if (nuevoCuit.replace(/\D/g, '').length < 10) { setAltaErr('El CUIT no es válido.'); return }
    setGuardando(true)
    try {
      const res = await fetch('/api/comercial/clientes-areas', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cliente: nuevoCliente.trim(), cuit: nuevoCuit, area: nuevaArea }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al agregar la fila.')
      setNuevoCliente('')
      setNuevoCuit('')
      await cargar(periodo ?? undefined)
    } catch (e) {
      setAltaErr((e as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  async function guardarPercepcionProvincial(fila: FilaMaestro) {
    const draft = (percepcionDraft[fila.id] ?? '').trim()
    const actual = fila.percepcionProvincial != null ? String(fila.percepcionProvincial).replace('.', ',') : ''
    if (draft === actual) return // sin cambios, no hace falta guardar
    setGuardandoPercepcion(fila.id)
    try {
      const valor = draft === '' ? null : Number(draft.replace(',', '.'))
      const res = await fetch(`/api/comercial/clientes-areas/${fila.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ percepcionProvincial: valor }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al guardar el %.')
      await cargar(periodo ?? undefined)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setGuardandoPercepcion(null)
    }
  }

  async function borrarFila(id: string) {
    if (!confirm('¿Borrar esta fila del maestro?')) return
    const res = await fetch(`/api/comercial/clientes-areas/${id}`, { method: 'DELETE' })
    if (res.ok) await cargar(periodo ?? undefined)
  }

  return (
    <div className="portal-page">
      <div className="portal-header">
        <div>
          <h1 className="portal-header__title">Maestro de Clientes — IVA / IIBB por área</h1>
          <p className="portal-header__subtitle">
            Cliente × área (yacimiento) × período, con la alícuota de percepción CABA del padrón AGIP correspondiente al mes de facturación.
          </p>
        </div>
        <Link href="/portal/comercial" className="btn btn-secondary" style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14 }}>
          Volver
        </Link>
      </div>

      <section className="portal-section">
        <h2 className="portal-section__title">Agregar cliente a un área</h2>
        <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
          Un cliente puede estar cargado en más de un área — agregá una fila por cada combinación cliente/área.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text" placeholder="Cliente" value={nuevoCliente}
            onChange={e => setNuevoCliente(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, minWidth: 220 }}
          />
          <input
            type="text" placeholder="CUIT" value={nuevoCuit}
            onChange={e => setNuevoCuit(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 160 }}
          />
          <select
            value={nuevaArea} onChange={e => setNuevaArea(e.target.value as typeof AREAS[number])}
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14 }}
          >
            {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="btn btn-primary" disabled={guardando} onClick={agregarFila} style={{ padding: '8px 18px', fontSize: 14 }}>
            {guardando ? 'Agregando…' : 'Agregar'}
          </button>
        </div>
        {altaErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{altaErr}</p>}
      </section>

      {sugeridos.length > 0 && (
        <section className="portal-section">
          <h2 className="portal-section__title">Clientes sugeridos</h2>
          <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
            Clientes SAP que ya subiste en Padrón AGIP y todavía no están en el maestro — elegí el área y agregalos
            sin tener que tipearlos de nuevo.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="t" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th>CUIT</th>
                  <th>Razón social</th>
                  <th>Código SAP</th>
                  <th>Área</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {sugeridos.map(s => (
                  <tr key={s.cuit}>
                    <td>{s.cuit}</td>
                    <td>{s.razonSocial || '—'}</td>
                    <td><b>{s.codigoSap}</b></td>
                    <td>
                      <select
                        value={areaSugerido[s.cuit] ?? s.areasDisponibles[0]}
                        onChange={e => setAreaSugerido(prev => ({ ...prev, [s.cuit]: e.target.value as typeof AREAS[number] }))}
                        style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #ccc', fontSize: 13 }}
                      >
                        {s.areasDisponibles.map(a => <option key={a} value={a}>{a}</option>)}
                      </select>
                    </td>
                    <td>
                      <button
                        className="btn btn-secondary"
                        disabled={agregandoSugerido === s.cuit}
                        onClick={() => agregarSugerido(s)}
                        style={{ padding: '6px 14px', fontSize: 13 }}
                      >
                        {agregandoSugerido === s.cuit ? 'Agregando…' : 'Agregar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="portal-section">
        <h2 className="portal-section__title">Maestro de Indicadores (combinación SAP de impuestos)</h2>
        <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
          Subí el Excel de la pantalla &quot;Indicador impuestos&quot; de SAP (Código / Significado / In.validez / Tipo
          impositivo) para poder calcular el Indicador de cada fila de la grilla a partir de su IVA + CABA + provincial.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <label className="btn btn-secondary" style={{ cursor: 'pointer', padding: '10px 20px', fontSize: 14 }}>
            {indCargando ? 'Cargando…' : 'Subir Excel de indicadores'}
            <input
              ref={indFileRef}
              type="file"
              accept=".xlsx"
              hidden
              disabled={indCargando}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleIndicadoresFile(f) }}
            />
          </label>
          <button onClick={toggleIndicadores} className="btn btn-secondary" style={{ padding: '8px 16px', fontSize: 13 }}>
            {mostrarIndicadores ? 'Ocultar lista' : 'Ver / editar indicadores cargados'}
          </button>
        </div>
        {indErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{indErr}</p>}

        <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #eee' }}>
          <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
            {editandoCodigo ? `Editando ${editandoCodigo}` : 'Agregar una combinación a mano'}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text" placeholder="Código" value={nuevoCodigo}
              onChange={e => setNuevoCodigo(e.target.value)}
              disabled={!!editandoCodigo}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 100 }}
            />
            <input
              type="text" placeholder="Significado" value={nuevoSignificado}
              onChange={e => setNuevoSignificado(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, minWidth: 220 }}
            />
            <input
              type="text" placeholder="IVA %" value={nuevoIva} inputMode="decimal"
              onChange={e => setNuevoIva(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 90 }}
            />
            <input
              type="text" placeholder="CABA % (opcional)" value={nuevoCaba} inputMode="decimal"
              onChange={e => setNuevoCaba(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 140 }}
            />
            <input
              type="text" placeholder="Provincial % (opcional)" value={nuevoProvincial} inputMode="decimal"
              onChange={e => setNuevoProvincial(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 150 }}
            />
            <button className="btn btn-primary" disabled={indAltaGuardando} onClick={agregarIndicadorManual} style={{ padding: '8px 18px', fontSize: 14 }}>
              {indAltaGuardando ? 'Guardando…' : (editandoCodigo ? 'Guardar' : 'Agregar')}
            </button>
            {editandoCodigo && (
              <button className="btn btn-secondary" disabled={indAltaGuardando} onClick={cancelarEdicionIndicador} style={{ padding: '8px 18px', fontSize: 14 }}>
                Cancelar
              </button>
            )}
          </div>
          {indAltaErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{indAltaErr}</p>}
        </div>

        {mostrarIndicadores && (
          <div style={{ marginTop: 18, overflowX: 'auto' }}>
            {indCargando ? (
              <p style={{ fontSize: 13, color: 'var(--muted2, #667)' }}>Cargando…</p>
            ) : (
              <table className="t" style={{ width: '100%', fontSize: 13 }}>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Significado</th>
                    <th>IVA</th>
                    <th>CABA</th>
                    <th>Provincial</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {indicadores.map(i => (
                    <tr key={i.codigo}>
                      <td><b>{i.codigo}</b></td>
                      <td>{i.significado}</td>
                      <td>{i.iva_pct}%</td>
                      <td>{i.caba_pct != null ? `${i.caba_pct}%` : '—'}</td>
                      <td>{i.provincial_pct != null ? `${i.provincial_pct}%` : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button onClick={() => editarIndicador(i)} style={{ fontSize: 12, background: 'none', border: 'none', cursor: 'pointer', marginRight: 10 }}>
                          Editar
                        </button>
                        <button onClick={() => borrarIndicador(i.codigo)} style={{ fontSize: 12, color: 'var(--rojo, #c0392b)', background: 'none', border: 'none', cursor: 'pointer' }}>
                          Borrar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {indicadores.length === 0 && (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--muted2, #667)' }}>Sin indicadores cargados</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      <section className="portal-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2 className="portal-section__title" style={{ margin: 0 }}>Grilla</h2>
          {periodos.length > 0 && (
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
              Período:
              <select
                value={periodo ?? ''}
                onChange={e => cargar(e.target.value)}
                style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14 }}
              >
                {periodos.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          )}
        </div>

        {periodos.length === 0 && !cargando && (
          <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginTop: 12 }}>
            Todavía no hay ningún padrón AGIP cargado — subí uno en{' '}
            <Link href="/portal/comercial/padron-agip">Padrón AGIP</Link> para tener valores de CABA acá.
          </p>
        )}

        {err && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{err}</p>}

        {!cargando && filas.length > 0 && (
          <div style={{ overflowX: 'auto', marginTop: 16 }}>
            <table className="t" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>CUIT</th>
                  <th>Área</th>
                  <th>Período</th>
                  <th>IVA</th>
                  <th>CABA</th>
                  <th>Provincia</th>
                  <th>Indicador</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filas.map(f => (
                  <tr key={f.id}>
                    <td>{f.cliente}</td>
                    <td>{f.cuit}</td>
                    <td><b>{f.area}</b></td>
                    <td>{periodo ?? '—'}</td>
                    <td>{f.iva}</td>
                    <td>{f.caba != null ? `${f.caba.toFixed(2).replace('.', ',')}%` : <i style={{ color: 'var(--muted2, #667)' }}>A definir</i>}</td>
                    <td>
                      {f.provincia ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{f.provincia}</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="%"
                            value={percepcionDraft[f.id] ?? ''}
                            onChange={e => setPercepcionDraft(prev => ({ ...prev, [f.id]: e.target.value }))}
                            onBlur={() => guardarPercepcionProvincial(f)}
                            disabled={guardandoPercepcion === f.id}
                            style={{ width: 56, padding: '4px 6px', borderRadius: 6, border: '1px solid #ccc', fontSize: 13 }}
                          />
                          <span>%</span>
                        </div>
                      ) : '—'}
                    </td>
                    <td>{f.indicador ?? '—'}</td>
                    <td>
                      <button onClick={() => borrarFila(f.id)} style={{ fontSize: 12, color: 'var(--rojo, #c0392b)', background: 'none', border: 'none', cursor: 'pointer' }}>
                        Borrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!cargando && filas.length === 0 && periodos.length > 0 && (
          <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginTop: 12 }}>Todavía no agregaste ningún cliente al maestro.</p>
        )}
      </section>
    </div>
  )
}
