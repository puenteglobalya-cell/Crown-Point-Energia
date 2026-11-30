'use client'

import { useEffect, useRef, useState } from 'react'

type Item = { id: string; texto: string; hecho: boolean }
type PostIt = { id: string; titulo: string | null; texto: string; items: Item[]; hecho: boolean; orden: number; created_at: string }

// Colores de post-it clásicos, rotados por índice -- no hace falta elegir
// color a mano, cada tarjeta nueva toma el siguiente de la paleta.
const COLORES = ['#fff3a0', '#ffd9a0', '#c8f0c2', '#bfe3ff', '#f3c8ff', '#ffc8d9']

function uid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random())
}

export default function PostItsComercial() {
  const [items, setItems] = useState<PostIt[]>([])
  const [nuevoTitulo, setNuevoTitulo] = useState('')
  const [agregando, setAgregando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/comercial/postits')
      .then(r => r.ok ? r.json() : [])
      .then((rows: PostIt[]) => setItems(rows.map(r => ({ ...r, items: r.items ?? [] }))))
      .catch(() => {})
  }, [])

  async function agregar() {
    const titulo = nuevoTitulo.trim()
    if (!titulo) return
    setAgregando(true)
    try {
      const res = await fetch('/api/comercial/postits', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ titulo, texto: '', items: [] }),
      })
      if (res.ok) {
        const item = await res.json() as PostIt
        setItems(prev => [...prev, { ...item, items: item.items ?? [] }])
        setNuevoTitulo('')
        inputRef.current?.focus()
      }
    } finally {
      setAgregando(false)
    }
  }

  async function guardarPatch(id: string, patch: Record<string, unknown>) {
    await fetch(`/api/comercial/postits/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {})
  }

  async function toggleHecho(item: PostIt) {
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, hecho: !i.hecho } : i))
    await guardarPatch(item.id, { hecho: !item.hecho })
  }

  async function editarTitulo(item: PostIt, titulo: string) {
    if (titulo === (item.titulo ?? '')) return
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, titulo } : i))
    await guardarPatch(item.id, { titulo })
  }

  async function editarTexto(item: PostIt, texto: string) {
    if (texto === item.texto) return
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, texto } : i))
    await guardarPatch(item.id, { texto })
  }

  async function agregarSubitem(item: PostIt, texto: string) {
    const t = texto.trim()
    if (!t) return
    const nuevos = [...item.items, { id: uid(), texto: t, hecho: false }]
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, items: nuevos } : i))
    await guardarPatch(item.id, { items: nuevos })
  }

  async function toggleSubitem(item: PostIt, subId: string) {
    const nuevos = item.items.map(s => s.id === subId ? { ...s, hecho: !s.hecho } : s)
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, items: nuevos } : i))
    await guardarPatch(item.id, { items: nuevos })
  }

  async function borrarSubitem(item: PostIt, subId: string) {
    const nuevos = item.items.filter(s => s.id !== subId)
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, items: nuevos } : i))
    await guardarPatch(item.id, { items: nuevos })
  }

  async function borrar(item: PostIt) {
    const texto = window.prompt(`¿Eliminar "${item.titulo || item.texto}"?\n\nEscribí BORRAR para confirmar.`)
    if ((texto ?? '').trim().toLowerCase() !== 'borrar') return
    setItems(prev => prev.filter(i => i.id !== item.id))
    await fetch(`/api/comercial/postits/${item.id}`, { method: 'DELETE' }).catch(() => {})
  }

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 10 }}>
        📌 Pendientes sueltos — sin fecha
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        {items.map((item, i) => {
          const pendientes = item.items.filter(s => !s.hecho).length
          return (
            <div
              key={item.id}
              style={{
                background: COLORES[i % COLORES.length],
                width: 190,
                minHeight: 130,
                borderRadius: 2,
                padding: '12px 12px 10px',
                boxShadow: '2px 3px 8px rgba(0,0,0,0.15)',
                transform: `rotate(${(i % 3) - 1}deg)`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <input type="checkbox" checked={item.hecho} onChange={() => toggleHecho(item)} style={{ cursor: 'pointer', marginTop: 3 }} />
                <button onClick={() => borrar(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: 'rgba(0,0,0,0.4)', lineHeight: 1 }}>×</button>
              </div>

              <input
                defaultValue={item.titulo ?? ''}
                onBlur={e => editarTitulo(item, e.target.value.trim())}
                placeholder="Título…"
                maxLength={150}
                style={{
                  background: 'transparent', border: 'none', outline: 'none',
                  fontSize: 13, fontWeight: 700, fontFamily: 'inherit', color: '#2a2410',
                  textDecoration: item.hecho ? 'line-through' : 'none',
                  opacity: item.hecho ? 0.55 : 1,
                }}
              />

              <textarea
                defaultValue={item.texto}
                onBlur={e => editarTexto(item, e.target.value)}
                onInput={e => {
                  const el = e.currentTarget
                  el.style.height = 'auto'
                  el.style.height = `${el.scrollHeight}px`
                }}
                ref={el => {
                  if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
                }}
                placeholder="Detalle (opcional)…"
                maxLength={500}
                rows={2}
                style={{
                  background: 'transparent', border: 'none', resize: 'none', outline: 'none',
                  fontSize: 11.5, fontFamily: 'inherit', color: '#2a2410', overflow: 'hidden',
                  opacity: item.hecho ? 0.55 : 0.85,
                }}
              />

              {pendientes > 0 && (
                <div style={{ fontSize: 9.5, fontWeight: 700, color: 'rgba(0,0,0,0.55)' }}>
                  {pendientes} pendiente{pendientes > 1 ? 's' : ''} de {item.items.length}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {item.items.map(sub => (
                  <div key={sub.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
                    <input type="checkbox" checked={sub.hecho} onChange={() => toggleSubitem(item, sub.id)} style={{ marginTop: 2, cursor: 'pointer' }} />
                    <span style={{
                      flex: 1, fontSize: 11, color: '#2a2410', wordBreak: 'break-word',
                      textDecoration: sub.hecho ? 'line-through' : 'none',
                      opacity: sub.hecho ? 0.5 : 1,
                    }}>
                      {sub.texto}
                    </span>
                    <button onClick={() => borrarSubitem(item, sub.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'rgba(0,0,0,0.35)', padding: 0, lineHeight: 1 }}>×</button>
                  </div>
                ))}
              </div>

              <SubitemInput onAdd={texto => agregarSubitem(item, texto)} />
            </div>
          )
        })}

        {/* Tarjeta para agregar una nueva */}
        <div style={{ width: 190, minHeight: 130, borderRadius: 2, padding: '12px', border: '2px dashed var(--rule)', display: 'flex', flexDirection: 'column', gap: 8, justifyContent: 'center' }}>
          <input
            ref={inputRef}
            value={nuevoTitulo}
            onChange={e => setNuevoTitulo(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') agregar() }}
            placeholder="Título de la tarea…"
            maxLength={150}
            style={{ fontSize: 12, padding: '6px 8px', borderRadius: 4, border: '1px solid var(--rule)', width: '100%', boxSizing: 'border-box' }}
          />
          <button
            disabled={agregando || !nuevoTitulo.trim()}
            onClick={agregar}
            className="btn btn-primary"
            style={{ fontSize: 11, padding: '6px 10px' }}
          >
            + Agregar
          </button>
        </div>
      </div>
    </div>
  )
}

function SubitemInput({ onAdd }: { onAdd: (texto: string) => void }) {
  const [valor, setValor] = useState('')
  return (
    <input
      value={valor}
      onChange={e => setValor(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && valor.trim()) { onAdd(valor.trim()); setValor('') }
      }}
      placeholder="+ sub-item…"
      maxLength={200}
      style={{
        background: 'rgba(255,255,255,0.4)', border: '1px dashed rgba(0,0,0,0.2)', borderRadius: 3,
        fontSize: 10.5, padding: '3px 6px', outline: 'none', marginTop: 2,
      }}
    />
  )
}
