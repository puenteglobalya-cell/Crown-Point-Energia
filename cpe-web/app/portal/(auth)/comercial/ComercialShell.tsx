'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { COMERCIAL_NAV_EVENT } from './NavButton'

type ViewId = 'resumen' | 'curvas' | 'calendario' | 'indicadores' | 'facturacion' | 'tablero' | 'anexos'

const NAV_ITEMS: { id: ViewId; label: string; badge?: string }[] = [
  { id: 'resumen',     label: 'Resumen Ejecutivo' },
  { id: 'curvas',      label: 'Curvas de Gestión' },
  { id: 'calendario',  label: 'Calendario' },
  { id: 'indicadores', label: 'Indicadores SAP', badge: 'Clave' },
  { id: 'facturacion', label: 'Facturación' },
  { id: 'tablero',     label: 'Tablero y Clientes' },
  { id: 'anexos',      label: 'Anexos / Links' },
]

const BADGE_STYLE: React.CSSProperties = {
  fontSize: 9.5, fontWeight: 700, color: '#0F172A', background: '#E2E8F0',
  borderRadius: 999, padding: '2px 7px', letterSpacing: '.03em',
}

const TITULOS: Record<ViewId, string> = {
  resumen:     'Resumen Ejecutivo',
  curvas:      'Curvas de Gestión',
  calendario:  'Calendario',
  indicadores: 'Indicadores SAP',
  facturacion: 'Facturación',
  tablero:     'Tablero y Clientes',
  anexos:      'Anexos / Links',
}

export default function ComercialShell({
  resumen, curvas, calendario, indicadores, facturacion, tablero, anexos, verAccesos, eventosHoyManana,
}: {
  resumen: ReactNode
  curvas: ReactNode
  calendario: ReactNode
  indicadores: ReactNode
  facturacion: ReactNode
  tablero: ReactNode
  anexos: ReactNode
  verAccesos: boolean
  eventosHoyManana?: number
}) {
  const [vista, setVista] = useState<ViewId>('resumen')
  const [sidebarAbierto, setSidebarAbierto] = useState(false)

  const baseItems = eventosHoyManana
    ? NAV_ITEMS.map(i => i.id === 'calendario' ? { ...i, badge: String(eventosHoyManana) } : i)
    : NAV_ITEMS
  const items = verAccesos ? baseItems : baseItems.filter(i => i.id !== 'anexos')

  useEffect(() => {
    function onNav(e: Event) {
      const id = (e as CustomEvent<ViewId>).detail
      if (id) ir(id)
    }
    window.addEventListener(COMERCIAL_NAV_EVENT, onNav)
    return () => window.removeEventListener(COMERCIAL_NAV_EVENT, onNav)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function ir(id: ViewId) {
    setVista(id)
    setSidebarAbierto(false)
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }

  const contenidos: Record<ViewId, ReactNode> = {
    resumen, curvas, calendario, indicadores, facturacion, tablero, anexos,
  }

  return (
    <div className="comercial-shell" style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <style>{`
        .comercial-shell * { box-sizing: border-box; }
        .comercial-shell .cs-layout { display: flex; }
        .comercial-shell .cs-sidebar { width: 260px; flex-shrink: 0; }
        .comercial-shell .cs-mobile-toggle { display: none; }
        @media (max-width: 899px) {
          .comercial-shell .cs-sidebar {
            position: fixed; inset: 0 auto 0 0; z-index: 100; transform: translateX(-100%);
            transition: transform .2s ease; box-shadow: 4px 0 24px rgba(0,0,0,.12);
          }
          .comercial-shell .cs-sidebar.cs-sidebar--open { transform: translateX(0); }
          .comercial-shell .cs-mobile-toggle { display: inline-flex; }
          .comercial-shell .cs-overlay { position: fixed; inset: 0; background: rgba(15,23,42,.35); z-index: 99; }
        }
      `}</style>

      <div className="cs-layout">
        {sidebarAbierto && <div className="cs-overlay" onClick={() => setSidebarAbierto(false)} />}

        <nav className="cs-sidebar" style={{
          background: '#FFFFFF', borderRight: '1px solid #E2E8F0', padding: '24px 16px',
        }}>
          <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: '#94A3B8', margin: '0 0 4px', padding: '0 8px' }}>
            Portal
          </p>
          <h1 style={{ fontSize: 17, fontWeight: 700, color: '#0F172A', margin: '0 0 20px', padding: '0 8px' }}>
            Reportes Comerciales
          </h1>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {items.map(item => {
              const activo = vista === item.id
              return (
                <li key={item.id}>
                  <button
                    onClick={() => ir(item.id)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', textAlign: 'left',
                      background: activo ? '#F1F5F9' : 'transparent',
                      color: activo ? '#0F172A' : '#475569',
                      fontWeight: activo ? 700 : 500, fontSize: 13.5,
                    }}
                  >
                    <span>{item.label}</span>
                    {item.badge && <span style={BADGE_STYLE}>{item.badge}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <main style={{ flex: 1, minWidth: 0 }}>
          <div style={{ maxWidth: 1440, margin: '0 auto', padding: '24px 20px' }} className="cs-main-pad">
            <style>{`@media (min-width: 640px) { .cs-main-pad { padding: 32px !important; } }`}</style>

            {/* Header contextual */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
              <button
                className="cs-mobile-toggle"
                onClick={() => setSidebarAbierto(true)}
                style={{
                  alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: 8,
                  border: '1px solid #E2E8F0', background: '#FFFFFF', cursor: 'pointer', fontSize: 16,
                }}
                aria-label="Abrir secciones"
              >
                ☰
              </button>

              {vista !== 'resumen' && (
                <button
                  onClick={() => ir('resumen')}
                  style={{
                    fontSize: 13, fontWeight: 600, color: '#475569', background: '#FFFFFF',
                    border: '1px solid #E2E8F0', borderRadius: 8, padding: '8px 14px', cursor: 'pointer',
                  }}
                >
                  ← Volver al Resumen
                </button>
              )}

              <h2 style={{ fontSize: 20, fontWeight: 700, color: '#0F172A', margin: 0 }}>
                {TITULOS[vista]}
              </h2>
            </div>

            {contenidos[vista]}
          </div>
        </main>
      </div>
    </div>
  )
}
