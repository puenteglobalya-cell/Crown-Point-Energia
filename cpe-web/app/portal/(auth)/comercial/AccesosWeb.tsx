'use client'

import { useEffect, useState } from 'react'

type Acceso = { id: string; titulo: string; url: string | null; usuario: string | null; password: string | null; notas: string | null; orden: number; created_at: string }

function confirmarBorrado(mensaje: string): boolean {
  const texto = window.prompt(`${mensaje}\n\nEscribí BORRAR para confirmar.`)
  return (texto ?? '').trim().toLowerCase() === 'borrar'
}

export default function AccesosWeb({ addTrigger }: { addTrigger?: number } = {}) {
  const [items, setItems] = useState<Acceso[]>([])
  const [loading, setLoading] = useState(true)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [visibles, setVisibles] = useState<Set<string>>(new Set())
  const [copiado, setCopiado] = useState('')

  // El botón "+ Agregar" del header de la sección (fuera de este componente)
  // incrementa addTrigger -- cada cambio abre el formulario.
  useEffect(() => {
    if (addTrigger) setMostrarForm(true)
  }, [addTrigger])

  useEffect(() => {
    fetch('/api/comercial/accesos')
      .then(r => r.ok ? r.json() : [])
      .then((rows: Acceso[]) => setItems(rows))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  async function agregar(datos: { titulo: string; url: string; usuario: string; password: string; notas: string }) {
    const res = await fetch('/api/comercial/accesos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(datos),
    })
    if (res.ok) {
      const nuevo = await res.json()
      setItems(prev => [...prev, nuevo])
      setMostrarForm(false)
    }
  }

  async function editar(id: string, patch: Partial<{ titulo: string; url: string; usuario: string; password: string; notas: string }>) {
    const res = await fetch(`/api/comercial/accesos/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (res.ok) {
      const actualizado = await res.json()
      setItems(prev => prev.map(i => i.id === id ? actualizado : i))
    }
  }

  async function borrar(item: Acceso) {
    if (!confirmarBorrado(`¿Eliminar el acceso "${item.titulo}"?`)) return
    setItems(prev => prev.filter(i => i.id !== item.id))
    await fetch(`/api/comercial/accesos/${item.id}`, { method: 'DELETE' }).catch(() => {})
  }

  function toggleVisible(id: string) {
    setVisibles(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  async function copiar(texto: string, label: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(label)
      setTimeout(() => setCopiado(''), 1800)
    } catch {}
  }

  if (loading) return <div style={{ fontSize: 12, color: '#8e91b0' }}>Cargando…</div>

  return (
    <div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
        {items.map(item => (
          <div key={item.id} style={{ background: 'var(--surface)', border: '1px solid var(--rule)', borderRadius: 10, padding: '12px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <input
                defaultValue={item.titulo}
                onBlur={e => { const v = e.target.value.trim(); if (v && v !== item.titulo) editar(item.id, { titulo: v }) }}
                style={{ fontSize: 14, fontWeight: 700, border: 'none', background: 'transparent', outline: 'none', color: 'var(--fg)', width: '60%' }}
              />
              <button onClick={() => borrar(item)} style={{ background: 'none', border: 'none', color: '#8e91b0', cursor: 'pointer', fontSize: 13 }}>Eliminar</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
              <Campo label="URL">
                <input
                  defaultValue={item.url ?? ''}
                  onBlur={e => editar(item.id, { url: e.target.value.trim() })}
                  placeholder="https://…"
                  style={inputStyle}
                />
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: '#2a8a9e' }}>Abrir ↗</a>
                )}
              </Campo>

              <Campo label="Usuario">
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    defaultValue={item.usuario ?? ''}
                    onBlur={e => editar(item.id, { usuario: e.target.value.trim() })}
                    placeholder="usuario@…"
                    style={inputStyle}
                  />
                  {item.usuario && (
                    <button onClick={() => copiar(item.usuario!, `usuario-${item.id}`)} className="btn" style={btnMini}>
                      {copiado === `usuario-${item.id}` ? '✓' : '⧉'}
                    </button>
                  )}
                </div>
              </Campo>

              <Campo label="Contraseña">
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type={visibles.has(item.id) ? 'text' : 'password'}
                    defaultValue={item.password ?? ''}
                    onBlur={e => editar(item.id, { password: e.target.value })}
                    placeholder="••••••••"
                    style={inputStyle}
                  />
                  <button onClick={() => toggleVisible(item.id)} className="btn" style={btnMini} title={visibles.has(item.id) ? 'Ocultar' : 'Mostrar'}>
                    {visibles.has(item.id) ? '🙈' : '👁'}
                  </button>
                  {item.password && (
                    <button onClick={() => copiar(item.password!, `pass-${item.id}`)} className="btn" style={btnMini}>
                      {copiado === `pass-${item.id}` ? '✓' : '⧉'}
                    </button>
                  )}
                </div>
              </Campo>
            </div>

            <textarea
              defaultValue={item.notas ?? ''}
              onBlur={e => editar(item.id, { notas: e.target.value.trim() })}
              placeholder="Notas (opcional)…"
              rows={1}
              style={{ ...inputStyle, width: '100%', marginTop: 8, resize: 'vertical', boxSizing: 'border-box' }}
            />
          </div>
        ))}
      </div>

      {mostrarForm ? (
        <FormAcceso onGuardar={agregar} onCancelar={() => setMostrarForm(false)} />
      ) : (
        <button onClick={() => setMostrarForm(true)} className="btn btn-primary" style={{ fontSize: 13, padding: '8px 16px' }}>
          + Agregar acceso
        </button>
      )}
    </div>
  )
}

const inputStyle: React.CSSProperties = { fontSize: 12.5, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--rule)', width: '100%', boxSizing: 'border-box' }
const btnMini: React.CSSProperties = { fontSize: 11, padding: '4px 7px', flexShrink: 0 }

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.03em', marginBottom: 3 }}>{label}</div>
      {children}
    </div>
  )
}

function FormAcceso({ onGuardar, onCancelar }: {
  onGuardar: (datos: { titulo: string; url: string; usuario: string; password: string; notas: string }) => void
  onCancelar: () => void
}) {
  const [titulo, setTitulo] = useState('')
  const [url, setUrl] = useState('')
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [notas, setNotas] = useState('')
  const [visible, setVisible] = useState(false)
  const [copiado, setCopiado] = useState(false)

  async function copiarPassword() {
    try {
      await navigator.clipboard.writeText(password)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    } catch {}
  }

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--rule)', borderRadius: 10, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título (ej: SAP, CAMMESA, Tango…)" maxLength={150} style={inputStyle} />
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="URL" style={inputStyle} />
      <input value={usuario} onChange={e => setUsuario(e.target.value)} placeholder="Usuario" style={inputStyle} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <input
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Contraseña"
          type={visible ? 'text' : 'password'}
          style={inputStyle}
        />
        <button onClick={() => setVisible(v => !v)} className="btn" style={btnMini} title={visible ? 'Ocultar' : 'Mostrar'}>
          {visible ? '🙈' : '👁'}
        </button>
        {password && (
          <button onClick={copiarPassword} className="btn" style={btnMini}>
            {copiado ? '✓' : '⧉'}
          </button>
        )}
      </div>
      <textarea value={notas} onChange={e => setNotas(e.target.value)} placeholder="Notas (opcional)" rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          disabled={!titulo.trim()}
          onClick={() => onGuardar({ titulo: titulo.trim(), url, usuario, password, notas })}
          className="btn btn-primary"
          style={{ fontSize: 12, padding: '6px 14px' }}
        >
          Guardar
        </button>
        <button onClick={onCancelar} className="btn" style={{ fontSize: 12, padding: '6px 14px' }}>Cancelar</button>
      </div>
    </div>
  )
}
