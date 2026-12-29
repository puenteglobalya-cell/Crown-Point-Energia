'use client'

export const COMERCIAL_NAV_EVENT = 'cpe-comercial-nav'

export default function NavButton({
  target, children, style,
}: {
  target: 'resumen' | 'curvas' | 'calendario' | 'indicadores' | 'facturacion' | 'tablero' | 'anexos'
  children: React.ReactNode
  style?: React.CSSProperties
}) {
  return (
    <button
      onClick={() => window.dispatchEvent(new CustomEvent(COMERCIAL_NAV_EVENT, { detail: target }))}
      style={style}
    >
      {children}
    </button>
  )
}
