'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'

type MatchPadronAgip = {
  cuit: string
  caracter: string
  alicuotaPercepcion: number
  alicuotaRetencion: number
  vigenciaDesde: string
  vigenciaHasta: string
  nombre: string
  codigoSap: string
  razonSocialSap: string
}

type ClienteSapFila = { cuit: string; codigo_sap: string; razon_social: string | null; oculto: boolean; updated_at: string }

const AGIP_REF_URL = 'https://www.agip.gob.ar/agentes/agentes-de-recaudacion-e-informacion'

export default function PadronAgipPage() {
  const sapFileRef = useRef<HTMLInputElement>(null)
  const padronFileRef = useRef<HTMLInputElement>(null)

  const [sapTotal, setSapTotal] = useState<number | null>(null)
  const [sapUltimaCarga, setSapUltimaCarga] = useState<string | null>(null)
  const [sapCargando, setSapCargando] = useState(false)
  const [sapErr, setSapErr] = useState('')

  const [mostrarListaSap, setMostrarListaSap] = useState(false)
  const [listaSap, setListaSap] = useState<ClienteSapFila[]>([])
  const [listaSapCargando, setListaSapCargando] = useState(false)

  const [nuevoCuit, setNuevoCuit] = useState('')
  const [nuevoCodigoSap, setNuevoCodigoSap] = useState('')
  const [nuevaRazonSocial, setNuevaRazonSocial] = useState('')
  const [altaGuardando, setAltaGuardando] = useState(false)
  const [altaErr, setAltaErr] = useState('')

  const [padronCargando, setPadronCargando] = useState(false)
  const [padronProgreso, setPadronProgreso] = useState('')
  const [padronErr, setPadronErr] = useState('')
  const [matches, setMatches] = useState<MatchPadronAgip[] | null>(null)
  const [periodo, setPeriodo] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const supabase = createSupabaseBrowserClient()

  async function cargarEstadoSap() {
    const res = await fetch('/api/comercial/sap-clientes')
    if (!res.ok) return
    const data = await res.json()
    setSapTotal(data.total)
    setSapUltimaCarga(data.ultimaCarga)
  }

  useEffect(() => { cargarEstadoSap() }, [])

  async function cargarListaSap() {
    setListaSapCargando(true)
    try {
      const res = await fetch('/api/comercial/sap-clientes?lista=1')
      if (res.ok) {
        const data = await res.json()
        setListaSap(data.filas ?? [])
      }
    } finally {
      setListaSapCargando(false)
    }
  }

  async function toggleListaSap() {
    const next = !mostrarListaSap
    setMostrarListaSap(next)
    if (next) await cargarListaSap()
  }

  async function agregarClienteManual() {
    setAltaErr('')
    if (nuevoCuit.replace(/\D/g, '').length < 10) { setAltaErr('El CUIT no es válido.'); return }
    if (!nuevoCodigoSap.trim()) { setAltaErr('Falta el código SAP.'); return }
    setAltaGuardando(true)
    try {
      const res = await fetch('/api/comercial/sap-clientes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cuit: nuevoCuit, codigoSap: nuevoCodigoSap.trim(), razonSocial: nuevaRazonSocial.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al agregar el cliente.')
      setNuevoCuit('')
      setNuevoCodigoSap('')
      setNuevaRazonSocial('')
      await cargarEstadoSap()
      if (mostrarListaSap) await cargarListaSap()
    } catch (e) {
      setAltaErr((e as Error).message)
    } finally {
      setAltaGuardando(false)
    }
  }

  async function borrarClienteSap(cuit: string) {
    if (!confirm(`¿Borrar el cliente con CUIT ${cuit}?`)) return
    const res = await fetch(`/api/comercial/sap-clientes?cuit=${encodeURIComponent(cuit)}`, { method: 'DELETE' })
    if (res.ok) {
      await cargarEstadoSap()
      await cargarListaSap()
    }
  }

  // Ocultar no borra el cliente -- sólo lo saca del cruce del padrón (acá y
  // en cualquier carga futura). Si la grilla de resultados del padrón está
  // mostrando esta fila, se saca de ahí al toque, sin tener que re-procesar
  // el padrón de nuevo.
  async function ocultarClienteSap(cuit: string, oculto: boolean) {
    const res = await fetch('/api/comercial/sap-clientes', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cuit, oculto }),
    })
    if (!res.ok) return
    if (mostrarListaSap) await cargarListaSap()
    if (oculto) setMatches(prev => prev ? prev.filter(m => m.cuit !== cuit) : prev)
  }

  async function handleSapFile(file: File) {
    setSapErr('')
    setSapCargando(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/comercial/sap-clientes', { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al cargar el Excel de clientes SAP.')
      await cargarEstadoSap()
    } catch (e) {
      setSapErr((e as Error).message)
    } finally {
      setSapCargando(false)
      if (sapFileRef.current) sapFileRef.current.value = ''
    }
  }

  async function handlePadronFile(file: File) {
    setPadronErr('')
    setMatches(null)
    setPadronCargando(true)
    try {
      const esZip = /\.zip$/i.test(file.name)
      const esRar = /\.rar$/i.test(file.name)
      const contentType = esZip ? 'application/zip' : esRar ? 'application/x-rar-compressed' : 'text/plain'

      setPadronProgreso('Subiendo padrón…')
      const path = `padron-agip/${Date.now()}-${file.name}`
      // Importante: se sube el ArrayBuffer, no el File directo -- si se le
      // pasa un File (que es un Blob), supabase-js arma un FormData y usa el
      // content-type que el navegador le asignó al archivo (que para .rar
      // varía según el SO, a veces "application/x-compressed" y no es un
      // mime type permitido en el bucket), ignorando el contentType que le
      // pasamos acá a mano.
      const bytes = await file.arrayBuffer()
      const { error: uploadErr } = await supabase.storage
        .from('documents')
        .upload(path, bytes, { upsert: false, contentType })
      if (uploadErr) throw new Error(`Error al subir el archivo: ${uploadErr.message}`)

      setPadronProgreso('Procesando y cruzando contra clientes SAP…')
      const res = await fetch('/api/comercial/padron-agip', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al procesar el padrón.')
      setMatches(data.matches)
      setPeriodo(data.periodo ?? null)
    } catch (e) {
      setPadronErr((e as Error).message)
    } finally {
      setPadronCargando(false)
      setPadronProgreso('')
      if (padronFileRef.current) padronFileRef.current.value = ''
    }
  }

  const filtrados = (matches ?? []).filter(m => {
    if (!busqueda.trim()) return true
    const q = busqueda.trim().toLowerCase()
    return m.cuit.includes(q) || m.razonSocialSap.toLowerCase().includes(q) || m.codigoSap.toLowerCase().includes(q)
  })

  return (
    <div className="portal-page">
      <div className="portal-header">
        <div>
          <h1 className="portal-header__title">Padrón AGIP — Alícuotas IIBB</h1>
          <p className="portal-header__subtitle">
            Subí el padrón de agentes de recaudación de AGIP (CABA) y obtené la alícuota de percepción/retención
            y el código SAP de cada cliente propio.
          </p>
        </div>
        <Link href="/portal/comercial" className="btn btn-secondary" style={{ textDecoration: 'none', padding: '10px 20px', fontSize: 14 }}>
          Volver
        </Link>
      </div>

      <section className="portal-section">
        <h2 className="portal-section__title">1. Clientes SAP (CUIT ↔ código SAP)</h2>
        <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
          Subí el Excel de clientes de SAP (export de KNA1 — Cliente general) para tener la tabla de referencia
          CUIT → código SAP. Solo hace falta repetirlo cuando cambien los clientes.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <label className="btn btn-secondary" style={{ cursor: 'pointer', padding: '10px 20px', fontSize: 14 }}>
            {sapCargando ? 'Cargando…' : 'Subir Excel de clientes SAP'}
            <input
              ref={sapFileRef}
              type="file"
              accept=".xlsx"
              hidden
              disabled={sapCargando}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleSapFile(f) }}
            />
          </label>
          <span style={{ fontSize: 13, color: 'var(--muted2, #667)' }}>
            {sapTotal != null
              ? `${sapTotal.toLocaleString('es-AR')} clientes cargados${sapUltimaCarga ? ` · última carga: ${new Date(sapUltimaCarga).toLocaleString('es-AR')}` : ''}`
              : 'Sin clientes cargados todavía'}
          </span>
          <button onClick={toggleListaSap} className="btn btn-secondary" style={{ padding: '8px 16px', fontSize: 13 }}>
            {mostrarListaSap ? 'Ocultar lista' : 'Ver / editar clientes cargados'}
          </button>
        </div>
        {sapErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{sapErr}</p>}

        <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #eee' }}>
          <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Agregar un cliente a mano</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text" placeholder="CUIT" value={nuevoCuit}
              onChange={e => setNuevoCuit(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 160 }}
            />
            <input
              type="text" placeholder="Código SAP" value={nuevoCodigoSap}
              onChange={e => setNuevoCodigoSap(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, width: 160 }}
            />
            <input
              type="text" placeholder="Razón social (opcional)" value={nuevaRazonSocial}
              onChange={e => setNuevaRazonSocial(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #ccc', fontSize: 14, minWidth: 220 }}
            />
            <button className="btn btn-primary" disabled={altaGuardando} onClick={agregarClienteManual} style={{ padding: '8px 18px', fontSize: 14 }}>
              {altaGuardando ? 'Agregando…' : 'Agregar'}
            </button>
          </div>
          {altaErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{altaErr}</p>}
        </div>

        {mostrarListaSap && (
          <div style={{ marginTop: 18, overflowX: 'auto' }}>
            {listaSapCargando ? (
              <p style={{ fontSize: 13, color: 'var(--muted2, #667)' }}>Cargando…</p>
            ) : (
              <table className="t" style={{ width: '100%', fontSize: 13 }}>
                <thead>
                  <tr>
                    <th>CUIT</th>
                    <th>Código SAP</th>
                    <th>Razón social</th>
                    <th></th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {listaSap.map(c => (
                    <tr key={c.cuit} style={c.oculto ? { opacity: 0.5 } : undefined}>
                      <td>{c.cuit}</td>
                      <td><b>{c.codigo_sap}</b></td>
                      <td>{c.razon_social || '—'}{c.oculto ? ' (oculto)' : ''}</td>
                      <td>
                        <button onClick={() => ocultarClienteSap(c.cuit, !c.oculto)} style={{ fontSize: 12, background: 'none', border: 'none', cursor: 'pointer' }}>
                          {c.oculto ? 'Mostrar' : 'Ocultar'}
                        </button>
                      </td>
                      <td>
                        <button onClick={() => borrarClienteSap(c.cuit)} style={{ fontSize: 12, color: 'var(--rojo, #c0392b)', background: 'none', border: 'none', cursor: 'pointer' }}>
                          Borrar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {listaSap.length === 0 && (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--muted2, #667)' }}>Sin clientes cargados</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      <section className="portal-section">
        <h2 className="portal-section__title">2. Padrón AGIP del período</h2>
        <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
          Subí el .rar o .zip tal como lo bajás de AGIP (se sube comprimido, sin extraer nada, y se descomprime acá
          en el servidor) o el .txt si ya lo extrajiste a mano. Referencia:{' '}
          <a href={AGIP_REF_URL} target="_blank" rel="noopener noreferrer">agentes de recaudación — AGIP</a>.
        </p>
        <label className="btn btn-primary" style={{ cursor: 'pointer', padding: '10px 20px', fontSize: 14, display: 'inline-block' }}>
          {padronCargando ? (padronProgreso || 'Procesando…') : 'Subir padrón (.rar, .zip o .txt)'}
          <input
            ref={padronFileRef}
            type="file"
            accept=".txt,.zip,.rar"
            hidden
            disabled={padronCargando || !sapTotal}
            onChange={e => { const f = e.target.files?.[0]; if (f) handlePadronFile(f) }}
          />
        </label>
        {!sapTotal && <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginTop: 10 }}>Primero cargá los clientes SAP (paso 1).</p>}
        {padronErr && <p style={{ color: 'var(--rojo, #c0392b)', fontSize: 13, marginTop: 10 }}>{padronErr}</p>}
      </section>

      {matches && (
        <section className="portal-section">
          <h2 className="portal-section__title">
            Resultado — {matches.length} cliente(s) encontrados en el padrón
            {periodo ? ` · período ${periodo}` : ''}
          </h2>
          {periodo && (
            <p style={{ fontSize: 13, color: 'var(--muted2, #667)', marginBottom: 12 }}>
              Guardado en el historial — ya está disponible en el{' '}
              <Link href="/portal/comercial/maestro-clientes">maestro de clientes</Link> para el período {periodo}.
            </p>
          )}
          <input
            type="text"
            placeholder="Buscar por CUIT, razón social o código SAP…"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            style={{ width: '100%', maxWidth: 420, padding: '8px 12px', marginBottom: 14, borderRadius: 8, border: '1px solid #ccc', fontSize: 14 }}
          />
          <div style={{ overflowX: 'auto' }}>
            <table className="t" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th>CUIT</th>
                  <th>Razón social (SAP)</th>
                  <th>Código SAP</th>
                  <th>Alícuota percepción</th>
                  <th>Alícuota retención</th>
                  <th>Vigencia</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map(m => (
                  <tr key={m.cuit}>
                    <td>{m.cuit}</td>
                    <td>{m.razonSocialSap || m.nombre || '—'}</td>
                    <td><b>{m.codigoSap}</b></td>
                    <td>{m.alicuotaPercepcion.toFixed(2).replace('.', ',')}%</td>
                    <td>{m.alicuotaRetencion.toFixed(2).replace('.', ',')}%</td>
                    <td>{m.vigenciaDesde} a {m.vigenciaHasta}</td>
                    <td>
                      <button onClick={() => ocultarClienteSap(m.cuit, true)} style={{ fontSize: 12, color: 'var(--rojo, #c0392b)', background: 'none', border: 'none', cursor: 'pointer' }}>
                        Ocultar
                      </button>
                    </td>
                  </tr>
                ))}
                {filtrados.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--muted2, #667)' }}>Sin resultados</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
