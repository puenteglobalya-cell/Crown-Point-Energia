'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

type Adjunto = { id: string; file_name: string; file_size: number | null; created_at: string }
type TipoNota = string
type Modalidad = 'presencial' | 'virtual'
type SubItem = { id: string; texto: string; hecho: boolean }
type Nota = {
  id: string; fecha: string; texto: string; hecho: boolean; tipo?: TipoNota
  hora_inicio?: string | null; hora_fin?: string | null; modalidad?: Modalidad | null
  items?: SubItem[]
  created_at: string; comercial_calendario_adjuntos?: Adjunto[]
}

function uid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random())
}

function avanceDe(nota: Nota): number | null {
  const items = nota.items ?? []
  if (items.length === 0) return null
  return Math.round((items.filter(i => i.hecho).length / items.length) * 100)
}
type Licencia = { id: string; nombre: string; tipo: 'vacaciones' | 'licencia'; fecha_desde: string; fecha_hasta: string; notas: string | null }
type TipoCategoria = { id: string; nombre: string; color: string; orden: number }

const CATEGORIA_FALLBACK: TipoCategoria = { id: 'general', nombre: 'General', color: '#2a8a9e', orden: 0 }
const COLORES_SUGERIDOS = ['#2a8a9e', '#4aad6e', '#e05555', '#8e6fc9', '#d4a84b', '#e07b30', '#c0556b', '#3c6e9e']

// Paleta determinística por nombre -- la misma persona siempre sale con el
// mismo color, sin tener que asignarlo a mano.
const PALETA_LICENCIAS = ['#2a8a9e', '#d4a84b', '#8e6fc9', '#4aad6e', '#e07b30', '#c0556b']
function colorPorNombre(nombre: string) {
  let hash = 0
  for (let i = 0; i < nombre.length; i++) hash = (hash * 31 + nombre.charCodeAt(i)) >>> 0
  return PALETA_LICENCIAS[hash % PALETA_LICENCIAS.length]
}

// Feriados nacionales de Argentina 2026 (Ley 27.399 + Decreto 614/2025 de
// traslados). Si el calendario navega a otro año sin datos acá, simplemente
// no se etiqueta ningún feriado ese mes -- no se inventan fechas.
const FERIADOS_AR: Record<string, string> = {
  '2026-01-01': 'Año Nuevo',
  '2026-02-16': 'Carnaval',
  '2026-02-17': 'Carnaval',
  '2026-03-23': 'No laborable (turístico)',
  '2026-03-24': 'Día de la Memoria',
  '2026-04-02': 'Malvinas / Jueves Santo',
  '2026-04-03': 'Viernes Santo',
  '2026-05-01': 'Día del Trabajo',
  '2026-05-25': 'Revolución de Mayo',
  '2026-06-15': 'Gral. Güemes (traslado)',
  '2026-06-20': 'Día de la Bandera',
  '2026-07-09': 'Día de la Independencia',
  '2026-07-10': 'No laborable (turístico)',
  '2026-08-17': 'Gral. San Martín',
  '2026-10-12': 'Diversidad Cultural',
  '2026-11-23': 'Soberanía Nacional (traslado)',
  '2026-12-07': 'No laborable (turístico)',
  '2026-12-08': 'Inmaculada Concepción',
  '2026-12-25': 'Navidad',
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DIAS_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

function toIso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function startOfDay(d: Date) {
  const n = new Date(d)
  n.setHours(0, 0, 0, 0)
  return n
}

// Suma N meses a una fecha ISO, recortando el día si el mes destino es más
// corto (31 ene + 1 mes -> 28/29 feb, no 3 de marzo).
function addMonthsClamped(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00')
  const dia = d.getDate()
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const ultimoDia = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(dia, ultimoDia))
  return toIso(target)
}

type RecurrenciaTipo = 'mensual' | 'semanal' | 'dias_habiles' | 'inicio_mes' | 'fin_mes'

function esHabil(iso: string): boolean {
  const d = new Date(iso + 'T00:00:00')
  const dow = d.getDay() // 0=domingo .. 6=sábado
  if (dow === 0 || dow === 6) return false
  if (FERIADOS_AR[iso]) return false
  return true
}

function sumarDiasHabiles(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00')
  let restantes = n
  while (restantes > 0) {
    d.setDate(d.getDate() + 1)
    if (esHabil(toIso(d))) restantes--
  }
  return toIso(d)
}

function primerHabilDeMes(year: number, month: number): string {
  const d = new Date(year, month, 1)
  while (!esHabil(toIso(d))) d.setDate(d.getDate() + 1)
  return toIso(d)
}

function ultimoHabilDeMes(year: number, month: number): string {
  const d = new Date(year, month + 1, 0)
  while (!esHabil(toIso(d))) d.setDate(d.getDate() - 1)
  return toIso(d)
}

// Calcula las próximas N fechas de ocurrencia a partir de (sin incluir)
// fechaBase, según el tipo de recurrencia elegido.
function calcularFechasRecurrentes(fechaBase: string, tipo: RecurrenciaTipo, cantidad: number, diasHabilesCada = 1): string[] {
  const fechas: string[] = []
  if (tipo === 'mensual') {
    for (let i = 1; i <= cantidad; i++) fechas.push(addMonthsClamped(fechaBase, i))
  } else if (tipo === 'semanal') {
    const d = new Date(fechaBase + 'T00:00:00')
    for (let i = 1; i <= cantidad; i++) { d.setDate(d.getDate() + 7); fechas.push(toIso(d)) }
  } else if (tipo === 'dias_habiles') {
    let actual = fechaBase
    for (let i = 1; i <= cantidad; i++) { actual = sumarDiasHabiles(actual, diasHabilesCada); fechas.push(actual) }
  } else if (tipo === 'inicio_mes') {
    const base = new Date(fechaBase + 'T00:00:00')
    for (let i = 1; i <= cantidad; i++) fechas.push(primerHabilDeMes(base.getFullYear(), base.getMonth() + i))
  } else if (tipo === 'fin_mes') {
    const base = new Date(fechaBase + 'T00:00:00')
    for (let i = 1; i <= cantidad; i++) fechas.push(ultimoHabilDeMes(base.getFullYear(), base.getMonth() + i))
  }
  return fechas
}

const RECURRENCIA_LABELS: Record<RecurrenciaTipo, string> = {
  mensual: 'Mensual (mismo día)',
  semanal: 'Semanal (mismo día de la semana)',
  dias_habiles: 'Cada N días hábiles',
  inicio_mes: 'Principio de mes (1er día hábil)',
  fin_mes: 'Fin de mes (último día hábil)',
}

// Confirmación "escribí BORRAR" antes de cualquier eliminación -- evita
// que un click accidental en la × borre una nota/licencia sin querer.
function confirmarBorrado(mensaje: string): boolean {
  const texto = window.prompt(`${mensaje}\n\nEscribí BORRAR para confirmar.`)
  return (texto ?? '').trim().toLowerCase() === 'borrar'
}

function fmtSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function CalendarioComercial() {
  const [cursor, setCursor] = useState(() => startOfDay(new Date()))
  const [notas, setNotas] = useState<Record<string, Nota[]>>({})
  const [loading, setLoading] = useState(false)
  const [draftFecha, setDraftFecha] = useState<string | null>(null)
  const [draftTexto, setDraftTexto] = useState('')
  const [draftTipoNota, setDraftTipoNota] = useState<TipoNota>('general')
  const [draftHoraInicio, setDraftHoraInicio] = useState('')
  const [draftHoraFin, setDraftHoraFin] = useState('')
  const [draftModalidad, setDraftModalidad] = useState<Modalidad | ''>('')
  const [draftRepetir, setDraftRepetir] = useState(false)
  const [draftTipo, setDraftTipo] = useState<RecurrenciaTipo>('mensual')
  const [draftCantidad, setDraftCantidad] = useState(3)
  const [draftDiasHabiles, setDraftDiasHabiles] = useState(5)
  const [copiandoMes, setCopiandoMes] = useState(false)
  const [copiaDestino, setCopiaDestino] = useState('')
  const [saving, setSaving] = useState(false)
  const [modalNota, setModalNota] = useState<Nota | null>(null)
  const [flash, setFlash] = useState('')
  const [licencias, setLicencias] = useState<Licencia[]>([])
  const [mostrarFormLicencia, setMostrarFormLicencia] = useState(false)
  const [categorias, setCategorias] = useState<TipoCategoria[]>([CATEGORIA_FALLBACK])
  const [mostrarCategorias, setMostrarCategorias] = useState(false)

  function colorDeTipo(tipo?: TipoNota) {
    return categorias.find(c => c.id === tipo)?.color ?? CATEGORIA_FALLBACK.color
  }
  function labelDeTipo(tipo?: TipoNota) {
    return categorias.find(c => c.id === tipo)?.nombre ?? CATEGORIA_FALLBACK.nombre
  }

  useEffect(() => {
    fetch('/api/comercial/calendario/tipos')
      .then(r => r.ok ? r.json() : [])
      .then((rows: TipoCategoria[]) => { if (rows.length) setCategorias(rows) })
      .catch(() => {})
  }, [])

  async function agregarCategoria(nombre: string, color: string) {
    const res = await fetch('/api/comercial/calendario/tipos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nombre, color }),
    })
    if (res.ok) {
      const nueva = await res.json()
      setCategorias(prev => [...prev, nueva])
    } else {
      const err = await res.json().catch(() => null)
      setFlash(err?.error ?? 'Error al guardar')
    }
    setTimeout(() => setFlash(''), 2500)
  }

  async function editarCategoria(id: string, patch: { nombre?: string; color?: string }) {
    setCategorias(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c))
    await fetch(`/api/comercial/calendario/tipos/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {})
  }

  async function borrarCategoria(id: string) {
    if (categorias.length <= 1) { setFlash('Debe quedar al menos una categoría'); setTimeout(() => setFlash(''), 2500); return }
    if (!confirmarBorrado('¿Eliminar esta categoría? Las notas que la usan quedarán con ese color hasta que se les cambie el tipo.')) return
    setCategorias(prev => prev.filter(c => c.id !== id))
    await fetch(`/api/comercial/calendario/tipos/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  const hoy = useMemo(() => startOfDay(new Date()), [])
  const en7dias = useMemo(() => {
    const d = new Date(hoy)
    d.setDate(d.getDate() + 6)
    return d
  }, [hoy])

  // Grilla de semanas lunes-domingo cubriendo el mes visible.
  const semanas = useMemo(() => {
    const year = cursor.getFullYear()
    const month = cursor.getMonth()
    const primerDia = new Date(year, month, 1)
    const ultimoDia = new Date(year, month + 1, 0)
    const offsetInicio = (primerDia.getDay() + 6) % 7
    const inicioGrilla = new Date(primerDia)
    inicioGrilla.setDate(inicioGrilla.getDate() - offsetInicio)
    const offsetFin = (7 - ((ultimoDia.getDay() + 6) % 7) - 1) % 7
    const finGrilla = new Date(ultimoDia)
    finGrilla.setDate(finGrilla.getDate() + offsetFin)

    const dias: Date[] = []
    const d = new Date(inicioGrilla)
    while (d <= finGrilla) {
      dias.push(new Date(d))
      d.setDate(d.getDate() + 1)
    }
    const out: Date[][] = []
    for (let i = 0; i < dias.length; i += 7) out.push(dias.slice(i, i + 7))
    return out
  }, [cursor])

  const rangoDesde = toIso(semanas[0][0])
  const rangoHasta = toIso(semanas[semanas.length - 1][6])

  // Rango editable para exportar / imprimir / compartir -- arranca en
  // "hoy + 30 días" y se puede ajustar a un día, una semana, el mes
  // visible, o cualquier rango arbitrario sin tener que navegar el calendario.
  const [expDesde, setExpDesde] = useState(() => toIso(new Date()))
  const [expHasta, setExpHasta] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 30)
    return toIso(d)
  })
  const montadoRef = useRef(false)
  useEffect(() => {
    if (!montadoRef.current) { montadoRef.current = true; return }
    setExpDesde(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-01`)
    setExpHasta(toIso(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0)))
  }, [cursor])

  function fetchNotas(desde: string, hasta: string) {
    setLoading(true)
    return fetch(`/api/comercial/calendario?desde=${desde}&hasta=${hasta}`)
      .then(r => r.ok ? r.json() : [])
      .then((rows: Nota[]) => {
        const byFecha: Record<string, Nota[]> = {}
        for (const n of rows) (byFecha[n.fecha] ??= []).push(n)
        return byFecha
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    let cancelado = false
    fetchNotas(rangoDesde, rangoHasta).then(byFecha => { if (!cancelado) setNotas(byFecha) }).catch(() => {})
    fetch(`/api/comercial/calendario/licencias?desde=${rangoDesde}&hasta=${rangoHasta}`)
      .then(r => r.ok ? r.json() : [])
      .then((rows: Licencia[]) => { if (!cancelado) setLicencias(rows) })
      .catch(() => {})
    return () => { cancelado = true }
  }, [rangoDesde, rangoHasta])

  function licenciasDelDia(iso: string) {
    return licencias.filter(l => l.fecha_desde <= iso && iso <= l.fecha_hasta)
  }

  async function agregarLicencia(nombre: string, tipo: 'vacaciones' | 'licencia', desde: string, hasta: string) {
    const res = await fetch('/api/comercial/calendario/licencias', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nombre, tipo, fecha_desde: desde, fecha_hasta: hasta }),
    })
    if (res.ok) {
      const nueva = await res.json() as Licencia
      setLicencias(prev => [...prev, nueva])
      setMostrarFormLicencia(false)
    } else {
      setFlash((await res.json().catch(() => null))?.error ?? 'Error al guardar')
      setTimeout(() => setFlash(''), 2500)
    }
  }

  async function borrarLicencia(id: string) {
    if (!confirmarBorrado('¿Eliminar esta licencia/vacación?')) return
    setLicencias(prev => prev.filter(l => l.id !== id))
    await fetch(`/api/comercial/calendario/licencias/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  async function crearNota(
    fecha: string, texto: string, tipo?: TipoNota,
    horaInicio?: string | null, horaFin?: string | null, modalidad?: Modalidad | null,
    items?: SubItem[],
  ): Promise<Nota | null> {
    const res = await fetch('/api/comercial/calendario', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        fecha, texto, tipo, hora_inicio: horaInicio || null, hora_fin: horaFin || null, modalidad: modalidad || null,
        items: items && items.length > 0 ? items : undefined,
      }),
    })
    if (!res.ok) return null
    return res.json() as Promise<Nota>
  }

  // Antes de crear copias (recurrencia, "copiar mes"), chequea si ya existe
  // una nota con el mismo texto en la misma fecha y le pregunta al usuario
  // si quiere omitir esas duplicadas o crearlas igual.
  async function filtrarNoDuplicadas<T extends { fecha: string; texto: string }>(candidatas: T[]): Promise<T[]> {
    if (candidatas.length === 0) return []
    const fechasOrdenadas = [...candidatas.map(c => c.fecha)].sort()
    const existentesPorFecha = await fetchNotas(fechasOrdenadas[0], fechasOrdenadas[fechasOrdenadas.length - 1])
    const clave = (fecha: string, texto: string) => `${fecha}|${texto.trim().toLowerCase()}`
    const setExistente = new Set(Object.values(existentesPorFecha).flat().map(n => clave(n.fecha, n.texto)))
    const duplicadas = candidatas.filter(c => setExistente.has(clave(c.fecha, c.texto)))
    if (duplicadas.length === 0) return candidatas

    const omitir = window.confirm(
      `${duplicadas.length} de ${candidatas.length} nota(s) ya existen con el mismo texto en esa fecha.\n\n` +
      `Aceptar → omitir las duplicadas y crear solo las nuevas.\n` +
      `Cancelar → crearlas igual (van a quedar duplicadas).`
    )
    if (!omitir) return candidatas
    const dupSet = new Set(duplicadas.map(d => clave(d.fecha, d.texto)))
    return candidatas.filter(c => !dupSet.has(clave(c.fecha, c.texto)))
  }

  async function agregarNota(fecha: string) {
    const texto = draftTexto.trim()
    if (!texto) return
    setSaving(true)
    try {
      let candidatas: { fecha: string; texto: string; tipo: TipoNota; horaInicio: string; horaFin: string; modalidad: Modalidad | '' }[] =
        [{ fecha, texto, tipo: draftTipoNota, horaInicio: draftHoraInicio, horaFin: draftHoraFin, modalidad: draftModalidad }]
      if (draftRepetir) {
        candidatas = candidatas.concat(
          calcularFechasRecurrentes(fecha, draftTipo, draftCantidad, draftDiasHabiles).map(f => (
            { fecha: f, texto, tipo: draftTipoNota, horaInicio: draftHoraInicio, horaFin: draftHoraFin, modalidad: draftModalidad }
          ))
        )
      }
      if (candidatas.length > 1) candidatas = await filtrarNoDuplicadas(candidatas)
      if (candidatas.length === 0) { setDraftFecha(null); setDraftTexto(''); setDraftRepetir(false); return }

      const creadas = await Promise.all(candidatas.map(c => crearNota(c.fecha, c.texto, c.tipo, c.horaInicio, c.horaFin, c.modalidad || null)))
      setNotas(prev => {
        const next = { ...prev }
        creadas.forEach((nota, i) => {
          if (!nota) return
          const f = candidatas[i].fecha
          next[f] = [...(next[f] ?? []), nota]
        })
        return next
      })
      setDraftTexto('')
      setDraftFecha(null)
      setDraftRepetir(false)
      setDraftTipoNota('general')
      setDraftHoraInicio('')
      setDraftHoraFin('')
      setDraftModalidad('')
    } finally {
      setSaving(false)
    }
  }

  async function copiarMes(mesDestinoIso: string) {
    // mesDestinoIso = "YYYY-MM-01" del mes elegido como destino.
    const destino = new Date(mesDestinoIso + 'T00:00:00')
    const offsetMeses = (destino.getFullYear() - cursor.getFullYear()) * 12 + (destino.getMonth() - cursor.getMonth())
    if (offsetMeses === 0) { setCopiandoMes(false); return }

    // Traer todas las notas del mes visible (no solo las ya cargadas en la
    // grilla, que puede incluir días de meses vecinos) directamente del mes
    // calendario puro -- del 1 al último día de `cursor`.
    const desdeMes = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-01`
    const hastaMes = toIso(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0))
    const origenes = await fetchNotas(desdeMes, hastaMes)

    const porCrear = Object.values(origenes).flat()
    if (porCrear.length === 0) { setFlash('No hay notas en el mes actual para copiar'); setTimeout(() => setFlash(''), 2500); setCopiandoMes(false); return }

    let candidatas = porCrear.map(n => ({
      fecha: addMonthsClamped(n.fecha, offsetMeses), texto: n.texto, tipo: n.tipo,
      horaInicio: n.hora_inicio ?? null, horaFin: n.hora_fin ?? null, modalidad: n.modalidad ?? null,
      items: n.items ?? [],
    }))
    candidatas = await filtrarNoDuplicadas(candidatas)
    if (candidatas.length === 0) { setFlash('No se copió nada (todo ya existía)'); setTimeout(() => setFlash(''), 2500); setCopiandoMes(false); setCopiaDestino(''); return }

    const creadas = await Promise.all(candidatas.map(c => crearNota(c.fecha, c.texto, c.tipo, c.horaInicio, c.horaFin, c.modalidad, c.items)))
    const nuevasPorFecha: Record<string, Nota[]> = {}
    creadas.forEach((nota, i) => {
      if (!nota) return
      const f = candidatas[i].fecha
      ;(nuevasPorFecha[f] ??= []).push(nota)
    })
    // Si el mes destino es el mes visible, fusionar directo; si no, solo avisar.
    if (offsetMeses === 0) {
      setNotas(prev => {
        const next = { ...prev }
        for (const [f, arr] of Object.entries(nuevasPorFecha)) next[f] = [...(next[f] ?? []), ...arr]
        return next
      })
    }
    setFlash(`${creadas.filter(Boolean).length} nota(s) copiadas a ${MESES[destino.getMonth()]} ${destino.getFullYear()}`)
    setTimeout(() => setFlash(''), 3500)
    setCopiandoMes(false)
    setCopiaDestino('')
    // Si estábamos parados en el mes destino, refrescar la grilla visible.
    if (toIso(destino).slice(0, 7) === toIso(cursor).slice(0, 7)) {
      fetchNotas(rangoDesde, rangoHasta).then(setNotas).catch(() => {})
    }
  }

  async function toggleHecho(nota: Nota) {
    setNotas(prev => ({
      ...prev,
      [nota.fecha]: prev[nota.fecha].map(n => n.id === nota.id ? { ...n, hecho: !n.hecho } : n),
    }))
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hecho: !nota.hecho }),
    }).catch(() => {})
  }

  async function borrarNota(nota: Nota) {
    if (!confirmarBorrado(`¿Eliminar la nota "${nota.texto}"?`)) return
    setNotas(prev => ({ ...prev, [nota.fecha]: prev[nota.fecha].filter(n => n.id !== nota.id) }))
    if (modalNota?.id === nota.id) setModalNota(null)
    await fetch(`/api/comercial/calendario/${nota.id}`, { method: 'DELETE' }).catch(() => {})
  }

  async function borrarSerieNota(nota: Nota) {
    if (!confirmarBorrado(`¿Eliminar TODAS las notas de la serie "${nota.texto}" (todas las fechas)?`)) return
    const res = await fetch(`/api/comercial/calendario/${nota.id}/serie`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) { setFlash('No se pudo eliminar la serie'); setTimeout(() => setFlash(''), 2500); return }
    const { ids } = await res.json() as { ids: string[] }
    const idsBorradas = new Set(ids)
    setNotas(prev => {
      const next: Record<string, Nota[]> = {}
      for (const [f, arr] of Object.entries(prev)) next[f] = arr.filter(n => !idsBorradas.has(n.id))
      return next
    })
    if (modalNota && idsBorradas.has(modalNota.id)) setModalNota(null)
    setFlash(`${idsBorradas.size} nota(s) de la serie eliminadas`)
    setTimeout(() => setFlash(''), 3000)
  }

  async function guardarTextoModal(nota: Nota, texto: string) {
    setNotas(prev => ({ ...prev, [nota.fecha]: prev[nota.fecha].map(n => n.id === nota.id ? { ...n, texto } : n) }))
    setModalNota(prev => prev ? { ...prev, texto } : prev)
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texto }),
    }).catch(() => {})
  }

  async function cambiarTipoNota(nota: Nota, tipo: TipoNota) {
    setNotas(prev => ({ ...prev, [nota.fecha]: prev[nota.fecha].map(n => n.id === nota.id ? { ...n, tipo } : n) }))
    setModalNota(prev => prev ? { ...prev, tipo } : prev)
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tipo }),
    }).catch(() => {})
  }

  async function cambiarHorario(nota: Nota, horaInicio: string, horaFin: string, modalidad: Modalidad | '') {
    const patch = { hora_inicio: horaInicio || null, hora_fin: horaFin || null, modalidad: modalidad || null }
    setNotas(prev => ({ ...prev, [nota.fecha]: prev[nota.fecha].map(n => n.id === nota.id ? { ...n, ...patch } : n) }))
    setModalNota(prev => prev ? { ...prev, ...patch } : prev)
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {})
  }

  async function cambiarItemsNota(nota: Nota, items: SubItem[]) {
    setNotas(prev => ({ ...prev, [nota.fecha]: prev[nota.fecha].map(n => n.id === nota.id ? { ...n, items } : n) }))
    setModalNota(prev => prev ? { ...prev, items } : prev)
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items }),
    }).catch(() => {})
  }

  async function agregarSubitemNota(nota: Nota, texto: string) {
    const t = texto.trim()
    if (!t) return
    await cambiarItemsNota(nota, [...(nota.items ?? []), { id: uid(), texto: t, hecho: false }])
  }

  async function toggleSubitemNota(nota: Nota, subId: string) {
    await cambiarItemsNota(nota, (nota.items ?? []).map(s => s.id === subId ? { ...s, hecho: !s.hecho } : s))
  }

  async function editarSubitemNota(nota: Nota, subId: string, texto: string) {
    await cambiarItemsNota(nota, (nota.items ?? []).map(s => s.id === subId ? { ...s, texto } : s))
  }

  async function borrarSubitemNota(nota: Nota, subId: string) {
    await cambiarItemsNota(nota, (nota.items ?? []).filter(s => s.id !== subId))
  }

  async function posponerNota(nota: Nota, nuevaFecha: string) {
    if (nuevaFecha === nota.fecha) return
    setNotas(prev => {
      const sinNota = { ...prev, [nota.fecha]: prev[nota.fecha].filter(n => n.id !== nota.id) }
      const moved = { ...nota, fecha: nuevaFecha }
      sinNota[nuevaFecha] = [...(sinNota[nuevaFecha] ?? []), moved]
      return sinNota
    })
    setModalNota(prev => prev ? { ...prev, fecha: nuevaFecha } : prev)
    await fetch(`/api/comercial/calendario/${nota.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fecha: nuevaFecha }),
    }).catch(() => {})
  }

  async function repetirDesdeNota(nota: Nota, tipo: RecurrenciaTipo, cantidad: number, diasHabiles: number) {
    let candidatas = calcularFechasRecurrentes(nota.fecha, tipo, cantidad, diasHabiles).map(f => ({
      fecha: f, texto: nota.texto, tipo: nota.tipo,
      horaInicio: nota.hora_inicio ?? null, horaFin: nota.hora_fin ?? null, modalidad: nota.modalidad ?? null,
      items: nota.items ?? [],
    }))
    candidatas = await filtrarNoDuplicadas(candidatas)
    if (candidatas.length === 0) { setFlash('No se creó nada (todo ya existía)'); setTimeout(() => setFlash(''), 2500); return }

    const creadas = await Promise.all(candidatas.map(c => crearNota(c.fecha, c.texto, c.tipo, c.horaInicio, c.horaFin, c.modalidad, c.items)))
    setNotas(prev => {
      const next = { ...prev }
      creadas.forEach((n, i) => {
        if (!n) return
        const f = candidatas[i].fecha
        next[f] = [...(next[f] ?? []), n]
      })
      return next
    })
    setFlash(`${creadas.filter(Boolean).length} ocurrencia(s) creada(s)`)
    setTimeout(() => setFlash(''), 2500)
  }

  function cambiarMes(delta: number) {
    setCursor(c => new Date(c.getFullYear(), c.getMonth() + delta, 1))
  }

  function setPreset(tipo: 'dia' | 'semana' | 'mes') {
    if (tipo === 'dia') {
      setExpDesde(toIso(hoy)); setExpHasta(toIso(hoy))
    } else if (tipo === 'semana') {
      const offset = (hoy.getDay() + 6) % 7
      const lunes = new Date(hoy); lunes.setDate(lunes.getDate() - offset)
      const domingo = new Date(lunes); domingo.setDate(domingo.getDate() + 6)
      setExpDesde(toIso(lunes)); setExpHasta(toIso(domingo))
    } else {
      setExpDesde(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-01`)
      setExpHasta(toIso(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0)))
    }
  }

  function descargarExcel() {
    window.open(`/api/comercial/calendario/export?desde=${expDesde}&hasta=${expHasta}`, '_blank')
  }

  async function imprimirRango() {
    const byFecha = await fetchNotas(expDesde, expHasta)
    const fechas = Object.keys(byFecha).sort()
    const filas = fechas.map(fecha => {
      const d = new Date(fecha + 'T00:00:00')
      const label = `${DIAS_LARGO[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`
      const items = byFecha[fecha].map(n => `<li style="margin-bottom:4px${n.hecho ? ';text-decoration:line-through;color:#999' : ''}">${n.texto}</li>`).join('')
      return `<div style="margin-bottom:14px"><div style="font-weight:700;font-size:13px;color:#1b3f6e;border-bottom:1px solid #ddd;padding-bottom:4px;margin-bottom:6px">${label}</div><ul style="margin:0;padding-left:18px;font-size:13px">${items}</ul></div>`
    }).join('')

    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Calendario Comercial ${expDesde} a ${expHasta}</title>
      <style>body{font-family:-apple-system,Arial,sans-serif;padding:32px;color:#1a2235}
      h1{font-size:18px;margin:0 0 4px}p{color:#888;font-size:12px;margin:0 0 24px}</style></head>
      <body><h1>Calendario Comercial</h1><p>${expDesde} a ${expHasta}</p>
      ${filas || '<p>Sin notas en este rango.</p>'}
      <script>window.onload=()=>window.print()</script>
      </body></html>`

    const win = window.open('', '_blank')
    if (win) { win.document.write(html); win.document.close() }
  }

  async function compartirRango() {
    const byFecha = await fetchNotas(expDesde, expHasta)
    const fechas = Object.keys(byFecha).sort()
    const lineas = fechas.flatMap(fecha => {
      const d = new Date(fecha + 'T00:00:00')
      const label = `${DIAS_LARGO[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`
      return [`*${label}*`, ...byFecha[fecha].map(n => `- ${n.hecho ? '✓ ' : ''}${n.texto}`), '']
    })
    const texto = [`Calendario Comercial (${expDesde} a ${expHasta})`, '', ...lineas].join('\n')
    try {
      await navigator.clipboard.writeText(texto)
      setFlash('Copiado al portapapeles')
    } catch {
      setFlash('No se pudo copiar')
    }
    setTimeout(() => setFlash(''), 2500)
  }

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--rule)', borderRadius: 12, overflow: 'visible' }}>
      <style>{`
        .cpe-cal-day { transition: transform .15s ease, box-shadow .15s ease; cursor: default; }
        .cpe-nota-row input[type="checkbox"]:not(:checked) { opacity: 0; transition: opacity .12s ease; }
        .cpe-nota-row:hover input[type="checkbox"] { opacity: 1; }
        .cpe-cal-day:hover {
          position: relative;
          z-index: 20;
          transform: scale(1.4);
          box-shadow: 0 14px 34px rgba(0,0,0,0.28);
          background: var(--surface) !important;
          border-radius: 8px;
        }
      `}</style>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--rule)', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => cambiarMes(-1)} className="btn" style={{ padding: '6px 12px', fontSize: 13 }}>←</button>
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--fg)', minWidth: 160, textAlign: 'center' }}>
            {MESES[cursor.getMonth()]} {cursor.getFullYear()}
          </span>
          <button onClick={() => cambiarMes(1)} className="btn" style={{ padding: '6px 12px', fontSize: 13 }}>→</button>
          <button onClick={() => setCursor(startOfDay(new Date(hoy.getFullYear(), hoy.getMonth(), 1)))} className="btn" style={{ padding: '6px 14px', fontSize: 12 }}>
            Hoy
          </button>
        </div>
      </div>

      {/* Barra de exportación / rango */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 18px', borderBottom: '1px solid var(--rule)', background: 'var(--surface-2, #fafbfe)' }}>
        <span style={{ fontSize: 11, color: '#8e91b0', fontWeight: 600 }}>RANGO:</span>
        <button onClick={() => setPreset('dia')} className="btn" style={{ padding: '4px 10px', fontSize: 11 }}>Día</button>
        <button onClick={() => setPreset('semana')} className="btn" style={{ padding: '4px 10px', fontSize: 11 }}>Semana</button>
        <button onClick={() => setPreset('mes')} className="btn" style={{ padding: '4px 10px', fontSize: 11 }}>Mes</button>
        <input type="date" value={expDesde} onChange={e => setExpDesde(e.target.value)} style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }} />
        <span style={{ fontSize: 11, color: '#8e91b0' }}>a</span>
        <input type="date" value={expHasta} onChange={e => setExpHasta(e.target.value)} style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }} />
        <span style={{ flex: 1 }} />
        <button onClick={descargarExcel} className="btn" style={{ padding: '5px 12px', fontSize: 11 }}>⬇ Excel</button>
        <button onClick={imprimirRango} className="btn" style={{ padding: '5px 12px', fontSize: 11 }}>🖨 Imprimir / PDF</button>
        <button onClick={compartirRango} className="btn" style={{ padding: '5px 12px', fontSize: 11 }}>↗ Compartir</button>
        <button onClick={() => setCopiandoMes(v => !v)} className="btn" style={{ padding: '5px 12px', fontSize: 11 }}>📋 Copiar mes</button>
        {flash && <span style={{ fontSize: 11, color: '#2d7a4a', fontWeight: 600 }}>{flash}</span>}
      </div>

      {copiandoMes && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
          <span style={{ fontSize: 11, color: '#8e91b0' }}>
            Copiar todas las notas de <strong>{MESES[cursor.getMonth()]} {cursor.getFullYear()}</strong> a:
          </span>
          <input
            type="month"
            value={copiaDestino}
            onChange={e => setCopiaDestino(e.target.value)}
            style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}
          />
          <button
            disabled={!copiaDestino}
            onClick={() => copiarMes(`${copiaDestino}-01`)}
            style={{ fontSize: 11, padding: '4px 10px', borderRadius: 4, border: 'none', background: '#2a8a9e', color: 'white', cursor: 'pointer' }}
          >
            Copiar
          </button>
        </div>
      )}

      {/* Leyenda */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '8px 18px', fontSize: 10.5, color: '#9a9db8', borderBottom: '1px solid var(--rule)', overflowX: 'auto' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'rgba(120,120,130,0.35)', border: '1px solid rgba(120,120,130,0.55)', display: 'inline-block' }} />Finde/feriado</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: 2, border: '1.5px solid #2a8a9e', display: 'inline-block' }} />Próx. 7 días</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}><span style={{ width: 4, height: 4, borderRadius: '50%', background: '#2a8a9e', opacity: 0.7, display: 'inline-block' }} />Rango</span>
        <span style={{ width: 1, height: 12, background: 'var(--rule)', flexShrink: 0 }} />
        {categorias.map(t => (
          <span key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: t.color, display: 'inline-block' }} />
            {t.nombre}
          </span>
        ))}
        <span style={{ flex: 1 }} />
        <button onClick={() => setMostrarCategorias(v => !v)} className="btn" style={{ fontSize: 10.5, padding: '3px 9px', flexShrink: 0 }}>
          {mostrarCategorias ? 'Cerrar' : '⚙ Categorías'}
        </button>
      </div>

      {mostrarCategorias && (
        <GestionCategorias
          categorias={categorias}
          onAgregar={agregarCategoria}
          onEditar={editarCategoria}
          onBorrar={borrarCategoria}
        />
      )}

      {/* Licencias / vacaciones */}
      <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0' }}>LICENCIAS / VACACIONES:</span>
          {licencias.map(l => (
            <span key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, background: `${colorPorNombre(l.nombre)}18`, border: `1px solid ${colorPorNombre(l.nombre)}55`, borderRadius: 20, padding: '3px 8px' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: colorPorNombre(l.nombre), display: 'inline-block' }} />
              {l.nombre} · {l.tipo === 'vacaciones' ? 'Vac.' : 'Lic.'} {l.fecha_desde.slice(5)} a {l.fecha_hasta.slice(5)}
              <button onClick={() => borrarLicencia(l.id)} style={{ background: 'none', border: 'none', color: '#8e91b0', cursor: 'pointer', fontSize: 12, padding: 0, marginLeft: 2 }}>×</button>
            </span>
          ))}
          <button onClick={() => setMostrarFormLicencia(v => !v)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>
            {mostrarFormLicencia ? 'Cancelar' : '+ Agregar'}
          </button>
        </div>
        {mostrarFormLicencia && <FormLicencia onGuardar={agregarLicencia} />}
      </div>

      {/* Encabezado de días */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', background: 'var(--surface-2, #fafbfe)' }}>
        {DIAS.map(d => (
          <div key={d} style={{ padding: '9px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#9a9db8', textAlign: 'center', borderBottom: '1px solid var(--rule)' }}>
            {d.slice(0, 3)}
          </div>
        ))}
      </div>

      {/* Grilla */}
      {semanas.map((semana, wi) => (
        <div key={wi} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: wi < semanas.length - 1 ? '1px solid var(--rule)' : 'none' }}>
          {semana.map((dia, di) => {
            const iso = toIso(dia)
            const esDelMes = dia.getMonth() === cursor.getMonth()
            const esFinde = di >= 5
            const feriado = FERIADOS_AR[iso]
            const esProximos7 = dia >= hoy && dia <= en7dias
            const esHoy = iso === toIso(hoy)
            const items = notas[iso] ?? []
            const licenciasHoy = licenciasDelDia(iso)
            const esEnRango = iso >= expDesde && iso <= expHasta
            const bg = licenciasHoy.length > 0
              ? `${colorPorNombre(licenciasHoy[0].nombre)}10`
              : (feriado || esFinde ? 'rgba(120,120,130,0.10)' : 'transparent')
            const tieneContenido = items.length > 0 || !!feriado || licenciasHoy.length > 0

            return (
              <div
                key={iso}
                className="cpe-cal-day"
                style={{
                  minHeight: tieneContenido ? 112 : 64,
                  padding: '9px 9px 11px',
                  borderRight: di < 6 ? '1px solid var(--rule)' : 'none',
                  background: bg,
                  opacity: esDelMes ? 1 : 0.35,
                  outline: esProximos7 ? '1.5px solid #2a8a9e' : 'none',
                  outlineOffset: -1,
                  position: 'relative',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{
                      fontSize: 12.5, fontWeight: esHoy ? 800 : 500, color: esHoy ? '#fff' : 'var(--fg)',
                      background: esHoy ? '#2a8a9e' : 'transparent',
                      width: esHoy ? 20 : 'auto', height: esHoy ? 20 : 'auto',
                      borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {dia.getDate()}
                    </span>
                    {esEnRango && (
                      <span title="Dentro del rango seleccionado" style={{ width: 4, height: 4, borderRadius: '50%', background: '#2a8a9e', display: 'inline-block', opacity: 0.6 }} />
                    )}
                  </span>
                  <button
                    onClick={() => { setDraftFecha(iso); setDraftTexto('') }}
                    style={{ fontSize: 13, lineHeight: 1, background: 'none', border: 'none', color: '#c3c5d6', cursor: 'pointer', padding: 2, opacity: 0.8 }}
                    title="Agregar nota"
                  >
                    +
                  </button>
                </div>

                {feriado && (
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#6b6b78', marginBottom: 4, lineHeight: 1.3 }}>
                    {feriado}
                  </div>
                )}

                {licenciasHoy.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 4 }}>
                    {licenciasHoy.map(l => (
                      <div key={l.id} title={`${l.tipo === 'vacaciones' ? 'Vacaciones' : 'Licencia'}: ${l.nombre} (${l.fecha_desde} a ${l.fecha_hasta})`}
                        style={{ fontSize: 9.5, fontWeight: 700, color: colorPorNombre(l.nombre), background: `${colorPorNombre(l.nombre)}18`, borderRadius: 3, padding: '1px 5px', lineHeight: 1.4 }}>
                        {l.nombre}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {items.map(n => {
                    const nAdjuntos = n.comercial_calendario_adjuntos?.length ?? 0
                    const c = colorDeTipo(n.tipo)
                    const avance = avanceDe(n)
                    return (
                      <div
                        key={n.id}
                        className="cpe-nota-row"
                        style={{
                          display: 'flex', alignItems: 'flex-start', gap: 5, fontSize: 10.5, lineHeight: 1.35,
                          background: n.hecho ? 'transparent' : `${c}14`,
                          borderRadius: 6, padding: '3px 6px 3px 5px',
                        }}
                      >
                        <span style={{ width: 5, height: 5, borderRadius: '50%', background: c, flexShrink: 0, marginTop: 5 }} />
                        <input
                          type="checkbox"
                          checked={n.hecho}
                          onChange={() => toggleHecho(n)}
                          style={{ marginTop: 1, flexShrink: 0, cursor: 'pointer', width: 11, height: 11 }}
                        />
                        <span
                          onClick={() => setModalNota(n)}
                          style={{ flex: 1, textDecoration: n.hecho ? 'line-through' : 'none', color: n.hecho ? '#b0b2c4' : 'var(--fg)', wordBreak: 'break-word', cursor: 'pointer' }}
                          title={labelDeTipo(n.tipo)}
                        >
                          {n.hora_inicio && (
                            <strong style={{ fontWeight: 700 }}>
                              {n.hora_inicio.slice(0, 5)}{n.hora_fin ? `–${n.hora_fin.slice(0, 5)}` : ''}{' '}
                            </strong>
                          )}
                          {n.modalidad && <span title={n.modalidad === 'virtual' ? 'Virtual' : 'Presencial'}>{n.modalidad === 'virtual' ? '💻 ' : '📍 '}</span>}
                          {n.texto}
                          {avance !== null && !n.hecho && (
                            <span style={{ marginLeft: 5, fontWeight: 700, fontSize: 9.5, color: avance === 100 ? 'var(--cp-green, #5C8700)' : '#8a8fa8' }}>
                              {avance}%
                            </span>
                          )}
                          {nAdjuntos > 0 && <span style={{ color: '#2a8a9e', marginLeft: 4 }}>📎{nAdjuntos}</span>}
                        </span>
                        <button
                          onClick={() => borrarNota(n)}
                          style={{ background: 'none', border: 'none', color: '#b0b2c4', cursor: 'pointer', fontSize: 11, padding: 0, flexShrink: 0, opacity: 0.7 }}
                          title="Borrar"
                        >
                          ×
                        </button>
                      </div>
                    )
                  })}
                </div>

                {draftFecha === iso && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <input
                      autoFocus
                      value={draftTexto}
                      onChange={e => setDraftTexto(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') agregarNota(iso)
                        if (e.key === 'Escape') { setDraftFecha(null); setDraftTexto('') }
                      }}
                      placeholder="Nueva nota…"
                      maxLength={500}
                      style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)', width: '100%', boxSizing: 'border-box' }}
                    />
                    <select
                      value={draftTipoNota}
                      onChange={e => setDraftTipoNota(e.target.value as TipoNota)}
                      style={{ fontSize: 10, padding: '2px 4px', borderRadius: 3, border: '1px solid var(--rule)', color: colorDeTipo(draftTipoNota) }}
                    >
                      {categorias.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                    </select>
                    <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                      <input
                        type="time"
                        value={draftHoraInicio}
                        onChange={e => setDraftHoraInicio(e.target.value)}
                        style={{ fontSize: 10, padding: '2px 3px', borderRadius: 3, border: '1px solid var(--rule)', width: 66 }}
                      />
                      <span style={{ fontSize: 10, color: '#8e91b0' }}>a</span>
                      <input
                        type="time"
                        value={draftHoraFin}
                        onChange={e => setDraftHoraFin(e.target.value)}
                        style={{ fontSize: 10, padding: '2px 3px', borderRadius: 3, border: '1px solid var(--rule)', width: 66 }}
                      />
                    </div>
                    <select
                      value={draftModalidad}
                      onChange={e => setDraftModalidad(e.target.value as Modalidad | '')}
                      style={{ fontSize: 10, padding: '2px 4px', borderRadius: 3, border: '1px solid var(--rule)' }}
                    >
                      <option value="">Modalidad (opcional)</option>
                      <option value="presencial">📍 Presencial</option>
                      <option value="virtual">💻 Virtual</option>
                    </select>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#8e91b0', cursor: 'pointer' }}>
                      <input type="checkbox" checked={draftRepetir} onChange={e => setDraftRepetir(e.target.checked)} />
                      Repetir
                    </label>
                    {draftRepetir && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                        <select
                          value={draftTipo}
                          onChange={e => setDraftTipo(e.target.value as RecurrenciaTipo)}
                          style={{ fontSize: 10, padding: '2px 4px', borderRadius: 3, border: '1px solid var(--rule)' }}
                        >
                          {(Object.keys(RECURRENCIA_LABELS) as RecurrenciaTipo[]).map(t => (
                            <option key={t} value={t}>{RECURRENCIA_LABELS[t]}</option>
                          ))}
                        </select>
                        {draftTipo === 'dias_habiles' && (
                          <>
                            <span style={{ fontSize: 10, color: '#8e91b0' }}>cada</span>
                            <input
                              type="number" min={1} max={60} value={draftDiasHabiles}
                              onChange={e => setDraftDiasHabiles(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                              style={{ width: 32, fontSize: 10, padding: '2px 4px', borderRadius: 3, border: '1px solid var(--rule)' }}
                            />
                            <span style={{ fontSize: 10, color: '#8e91b0' }}>días hábiles</span>
                          </>
                        )}
                        <input
                          type="number" min={1} max={24} value={draftCantidad}
                          onChange={e => setDraftCantidad(Math.min(24, Math.max(1, Number(e.target.value) || 1)))}
                          style={{ width: 32, fontSize: 10, padding: '2px 4px', borderRadius: 3, border: '1px solid var(--rule)' }}
                        />
                        <span style={{ fontSize: 10, color: '#8e91b0' }}>veces</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        disabled={saving || !draftTexto.trim()}
                        onClick={() => agregarNota(iso)}
                        style={{ fontSize: 10.5, padding: '3px 8px', borderRadius: 4, border: 'none', background: '#2a8a9e', color: 'white', cursor: 'pointer' }}
                      >
                        Guardar
                      </button>
                      <button
                        onClick={() => { setDraftFecha(null); setDraftTexto(''); setDraftRepetir(false); setDraftHoraInicio(''); setDraftHoraFin(''); setDraftModalidad('') }}
                        style={{ fontSize: 10.5, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--rule)', background: 'none', cursor: 'pointer' }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}

      {loading && (
        <div style={{ padding: '10px 18px', fontSize: 11, color: '#8e91b0' }}>Cargando…</div>
      )}

      {modalNota && (
        <NotaModal
          nota={modalNota}
          categorias={categorias}
          onClose={() => setModalNota(null)}
          onGuardarTexto={texto => guardarTextoModal(modalNota, texto)}
          onCambiarTipo={tipo => cambiarTipoNota(modalNota, tipo)}
          onCambiarHorario={(horaInicio, horaFin, modalidad) => cambiarHorario(modalNota, horaInicio, horaFin, modalidad)}
          onAgregarSubitem={texto => agregarSubitemNota(modalNota, texto)}
          onToggleSubitem={subId => toggleSubitemNota(modalNota, subId)}
          onEditarSubitem={(subId, texto) => editarSubitemNota(modalNota, subId, texto)}
          onBorrarSubitem={subId => borrarSubitemNota(modalNota, subId)}
          onPosponer={nuevaFecha => posponerNota(modalNota, nuevaFecha)}
          onRepetir={(tipo, cantidad, diasHabiles) => repetirDesdeNota(modalNota, tipo, cantidad, diasHabiles)}
          onBorrar={() => borrarNota(modalNota)}
          onBorrarSerie={() => borrarSerieNota(modalNota)}
          onAdjuntoSubido={adjunto => {
            setNotas(prev => ({
              ...prev,
              [modalNota.fecha]: prev[modalNota.fecha].map(n => n.id === modalNota.id
                ? { ...n, comercial_calendario_adjuntos: [...(n.comercial_calendario_adjuntos ?? []), adjunto] }
                : n),
            }))
            setModalNota(prev => prev ? { ...prev, comercial_calendario_adjuntos: [...(prev.comercial_calendario_adjuntos ?? []), adjunto] } : prev)
          }}
          onAdjuntoBorrado={adjuntoId => {
            setNotas(prev => ({
              ...prev,
              [modalNota.fecha]: prev[modalNota.fecha].map(n => n.id === modalNota.id
                ? { ...n, comercial_calendario_adjuntos: (n.comercial_calendario_adjuntos ?? []).filter(a => a.id !== adjuntoId) }
                : n),
            }))
            setModalNota(prev => prev ? { ...prev, comercial_calendario_adjuntos: (prev.comercial_calendario_adjuntos ?? []).filter(a => a.id !== adjuntoId) } : prev)
          }}
        />
      )}
    </div>
  )
}

function GestionCategorias({
  categorias, onAgregar, onEditar, onBorrar,
}: {
  categorias: TipoCategoria[]
  onAgregar: (nombre: string, color: string) => void
  onEditar: (id: string, patch: { nombre?: string; color?: string }) => void
  onBorrar: (id: string) => void
}) {
  const [nombre, setNombre] = useState('')
  const [color, setColor] = useState(COLORES_SUGERIDOS[0])

  return (
    <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)', background: 'var(--surface-2, #fafbfe)' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>
        Categorías de nota
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
        {categorias.map(c => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="color"
              value={c.color}
              onChange={e => onEditar(c.id, { color: e.target.value })}
              style={{ width: 26, height: 22, padding: 0, border: '1px solid var(--rule)', borderRadius: 4, cursor: 'pointer' }}
            />
            <input
              defaultValue={c.nombre}
              onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.nombre) onEditar(c.id, { nombre: v }) }}
              style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)', width: 160 }}
            />
            <button onClick={() => onBorrar(c.id)} style={{ background: 'none', border: 'none', color: '#8e91b0', cursor: 'pointer', fontSize: 13 }}>×</button>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type="color"
          value={color}
          onChange={e => setColor(e.target.value)}
          style={{ width: 26, height: 22, padding: 0, border: '1px solid var(--rule)', borderRadius: 4, cursor: 'pointer' }}
        />
        <input
          value={nombre}
          onChange={e => setNombre(e.target.value)}
          placeholder="Nueva categoría…"
          maxLength={40}
          style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)', width: 160 }}
        />
        <button
          disabled={!nombre.trim()}
          onClick={() => { onAgregar(nombre.trim(), color); setNombre('') }}
          style={{ fontSize: 11, padding: '4px 10px', borderRadius: 4, border: 'none', background: '#2a8a9e', color: 'white', cursor: 'pointer' }}
        >
          + Agregar
        </button>
      </div>
    </div>
  )
}

function FormLicencia({ onGuardar }: { onGuardar: (nombre: string, tipo: 'vacaciones' | 'licencia', desde: string, hasta: string) => void }) {
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<'vacaciones' | 'licencia'>('vacaciones')
  const [desde, setDesde] = useState(toIso(new Date()))
  const [hasta, setHasta] = useState(toIso(new Date()))

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 8 }}>
      <input
        value={nombre}
        onChange={e => setNombre(e.target.value)}
        placeholder="Nombre"
        maxLength={100}
        style={{ fontSize: 11, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)', width: 140 }}
      />
      <select value={tipo} onChange={e => setTipo(e.target.value as 'vacaciones' | 'licencia')} style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}>
        <option value="vacaciones">Vacaciones</option>
        <option value="licencia">Licencia</option>
      </select>
      <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }} />
      <span style={{ fontSize: 11, color: '#8e91b0' }}>a</span>
      <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }} />
      <button
        disabled={!nombre.trim() || hasta < desde}
        onClick={() => onGuardar(nombre.trim(), tipo, desde, hasta)}
        style={{ fontSize: 11, padding: '4px 10px', borderRadius: 4, border: 'none', background: '#2a8a9e', color: 'white', cursor: 'pointer' }}
      >
        Guardar
      </button>
    </div>
  )
}

function NotaModal({
  nota, categorias, onClose, onGuardarTexto, onCambiarTipo, onCambiarHorario, onAgregarSubitem, onToggleSubitem, onEditarSubitem, onBorrarSubitem, onPosponer, onRepetir, onBorrar, onBorrarSerie, onAdjuntoSubido, onAdjuntoBorrado,
}: {
  nota: Nota
  categorias: TipoCategoria[]
  onClose: () => void
  onGuardarTexto: (texto: string) => void
  onCambiarTipo: (tipo: TipoNota) => void
  onCambiarHorario: (horaInicio: string, horaFin: string, modalidad: Modalidad | '') => void
  onAgregarSubitem: (texto: string) => void
  onToggleSubitem: (subId: string) => void
  onEditarSubitem: (subId: string, texto: string) => void
  onBorrarSubitem: (subId: string) => void
  onPosponer: (nuevaFecha: string) => void
  onRepetir: (tipo: RecurrenciaTipo, cantidad: number, diasHabiles: number) => void
  onBorrar: () => void
  onBorrarSerie: () => void
  onAdjuntoSubido: (a: Adjunto) => void
  onAdjuntoBorrado: (id: string) => void
}) {
  const [texto, setTexto] = useState(nota.texto)
  const [horaInicio, setHoraInicio] = useState(nota.hora_inicio?.slice(0, 5) ?? '')
  const [horaFin, setHoraFin] = useState(nota.hora_fin?.slice(0, 5) ?? '')
  const [modalidad, setModalidad] = useState<Modalidad | ''>(nota.modalidad ?? '')
  const [repitiendo, setRepitiendo] = useState(false)
  const [repTipo, setRepTipo] = useState<RecurrenciaTipo>('mensual')
  const [repCantidad, setRepCantidad] = useState(3)
  const [repDiasHabiles, setRepDiasHabiles] = useState(5)
  const [subiendo, setSubiendo] = useState(false)
  const [err, setErr] = useState('')
  const [posponiendo, setPosponiendo] = useState(false)
  const [nuevoSubitem, setNuevoSubitem] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const d = new Date(nota.fecha + 'T00:00:00')
  const avance = avanceDe(nota)

  function posponerDias(dias: number) {
    const nueva = new Date(nota.fecha + 'T00:00:00')
    nueva.setDate(nueva.getDate() + dias)
    onPosponer(toIso(nueva))
    setPosponiendo(false)
  }

  async function subirArchivo(file: File) {
    setSubiendo(true); setErr('')
    try {
      const fd = new FormData()
      fd.append('nota_id', nota.id)
      fd.append('file', file)
      const res = await fetch('/api/comercial/calendario/adjuntos', { method: 'POST', body: fd })
      if (!res.ok) { setErr((await res.json().catch(() => null))?.error ?? 'Error al subir'); return }
      onAdjuntoSubido(await res.json())
    } finally {
      setSubiendo(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function borrarAdjunto(id: string) {
    onAdjuntoBorrado(id)
    await fetch(`/api/comercial/calendario/adjuntos/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}
    >
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 12, padding: 24, maxWidth: 480, width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#2a8a9e' }}>
            {DIAS_LARGO[d.getDay()]} {d.getDate()} de {MESES[d.getMonth()]} {d.getFullYear()}
          </span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#8e91b0' }}>×</button>
        </div>

        <textarea
          value={texto}
          onChange={e => setTexto(e.target.value)}
          onBlur={() => { if (texto.trim() && texto !== nota.texto) onGuardarTexto(texto.trim()) }}
          rows={5}
          maxLength={500}
          style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--rule)', resize: 'vertical', marginBottom: 12, fontFamily: 'inherit' }}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em' }}>Tipo</span>
          <select
            value={nota.tipo ?? 'general'}
            onChange={e => onCambiarTipo(e.target.value as TipoNota)}
            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)', color: categorias.find(c => c.id === nota.tipo)?.color ?? categorias[0]?.color, fontWeight: 600 }}
          >
            {categorias.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em' }}>Horario</span>
          <input
            type="time"
            value={horaInicio}
            onChange={e => { setHoraInicio(e.target.value); onCambiarHorario(e.target.value, horaFin, modalidad) }}
            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)' }}
          />
          <span style={{ fontSize: 11, color: '#8e91b0' }}>a</span>
          <input
            type="time"
            value={horaFin}
            onChange={e => { setHoraFin(e.target.value); onCambiarHorario(horaInicio, e.target.value, modalidad) }}
            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)' }}
          />
          <select
            value={modalidad}
            onChange={e => { const v = e.target.value as Modalidad | ''; setModalidad(v); onCambiarHorario(horaInicio, horaFin, v) }}
            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--rule)' }}
          >
            <option value="">Sin modalidad</option>
            <option value="presencial">📍 Presencial</option>
            <option value="virtual">💻 Virtual</option>
          </select>
        </div>

        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em' }}>
              Sub-items
            </span>
            {avance !== null && (
              <span style={{ fontSize: 11, fontWeight: 700, color: avance === 100 ? '#5C8700' : '#2a8a9e' }}>{avance}% completado</span>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
            {(nota.items ?? []).map(sub => (
              <div key={sub.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                <input type="checkbox" checked={sub.hecho} onChange={() => onToggleSubitem(sub.id)} style={{ marginTop: 3, cursor: 'pointer' }} />
                <input
                  defaultValue={sub.texto}
                  maxLength={200}
                  onBlur={e => {
                    const t = e.target.value.trim()
                    if (t && t !== sub.texto) onEditarSubitem(sub.id, t)
                    else e.target.value = sub.texto
                  }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  style={{
                    flex: 1, fontSize: 12.5, fontFamily: 'inherit', background: 'transparent', border: 'none', outline: 'none', padding: 0,
                    textDecoration: sub.hecho ? 'line-through' : 'none',
                    color: sub.hecho ? '#b0b2c4' : 'var(--fg)',
                  }}
                />
                <button onClick={() => onBorrarSubitem(sub.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#b0b2c4', padding: 0, lineHeight: 1 }}>×</button>
              </div>
            ))}
            {(nota.items ?? []).length === 0 && (
              <span style={{ fontSize: 12, color: '#8e91b0' }}>Sin sub-items.</span>
            )}
          </div>
          <input
            value={nuevoSubitem}
            onChange={e => setNuevoSubitem(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && nuevoSubitem.trim()) { onAgregarSubitem(nuevoSubitem.trim()); setNuevoSubitem('') }
            }}
            placeholder="+ agregar sub-item…"
            maxLength={200}
            style={{ fontSize: 12, padding: '5px 8px', borderRadius: 4, border: '1px dashed var(--rule)', width: '100%', boxSizing: 'border-box' }}
          />
        </div>

        <div style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>
          Archivos adjuntos
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
          {(nota.comercial_calendario_adjuntos ?? []).map(a => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, background: '#f4f6fb', padding: '6px 10px', borderRadius: 6 }}>
              <a href={`/api/comercial/calendario/adjuntos/${a.id}`} target="_blank" style={{ color: 'var(--fg)', textDecoration: 'none', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                📎 {a.file_name} <span style={{ color: '#8e91b0' }}>({fmtSize(a.file_size)})</span>
              </a>
              <button onClick={() => borrarAdjunto(a.id)} style={{ background: 'none', border: 'none', color: '#c0392b', cursor: 'pointer', fontSize: 13, marginLeft: 8 }}>×</button>
            </div>
          ))}
          {(nota.comercial_calendario_adjuntos ?? []).length === 0 && (
            <span style={{ fontSize: 12, color: '#8e91b0' }}>Sin archivos adjuntos.</span>
          )}
        </div>

        <input
          ref={fileRef}
          type="file"
          onChange={e => { const f = e.target.files?.[0]; if (f) subirArchivo(f) }}
          style={{ display: 'none' }}
          accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt"
        />
        <button
          disabled={subiendo}
          onClick={() => fileRef.current?.click()}
          className="btn"
          style={{ fontSize: 12, padding: '6px 14px', marginBottom: err ? 6 : 16 }}
        >
          {subiendo ? 'Subiendo…' : '+ Adjuntar archivo'}
        </button>
        {err && <div style={{ fontSize: 11, color: '#c0392b', marginBottom: 16 }}>{err}</div>}

        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: repitiendo ? 8 : 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em' }}>
              Hacer recurrente
            </span>
            <button onClick={() => setRepitiendo(v => !v)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>
              {repitiendo ? 'Cancelar' : '🔁 Repetir'}
            </button>
          </div>
          {repitiendo && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <select
                value={repTipo}
                onChange={e => setRepTipo(e.target.value as RecurrenciaTipo)}
                style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}
              >
                {(Object.keys(RECURRENCIA_LABELS) as RecurrenciaTipo[]).map(t => (
                  <option key={t} value={t}>{RECURRENCIA_LABELS[t]}</option>
                ))}
              </select>
              {repTipo === 'dias_habiles' && (
                <>
                  <span style={{ fontSize: 11, color: '#8e91b0' }}>cada</span>
                  <input
                    type="number" min={1} max={60} value={repDiasHabiles}
                    onChange={e => setRepDiasHabiles(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                    style={{ width: 40, fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}
                  />
                  <span style={{ fontSize: 11, color: '#8e91b0' }}>días hábiles</span>
                </>
              )}
              <input
                type="number" min={1} max={24} value={repCantidad}
                onChange={e => setRepCantidad(Math.min(24, Math.max(1, Number(e.target.value) || 1)))}
                style={{ width: 40, fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}
              />
              <span style={{ fontSize: 11, color: '#8e91b0' }}>veces</span>
              <button
                onClick={() => { onRepetir(repTipo, repCantidad, repDiasHabiles); setRepitiendo(false) }}
                style={{ fontSize: 11, padding: '4px 10px', borderRadius: 4, border: 'none', background: '#2a8a9e', color: 'white', cursor: 'pointer' }}
              >
                Aplicar
              </button>
            </div>
          )}
        </div>

        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: posponiendo ? 8 : 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#8e91b0', textTransform: 'uppercase', letterSpacing: '.04em' }}>
              Cambiar fecha
            </span>
            <button onClick={() => setPosponiendo(v => !v)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>
              {posponiendo ? 'Cancelar' : '⏰ Cambiar fecha'}
            </button>
          </div>
          {posponiendo && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <button onClick={() => posponerDias(1)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>+1 día</button>
              <button onClick={() => posponerDias(3)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>+3 días</button>
              <button onClick={() => posponerDias(7)} className="btn" style={{ fontSize: 11, padding: '4px 10px' }}>+1 semana</button>
              <input
                type="date"
                defaultValue={nota.fecha}
                onChange={e => { if (e.target.value) { onPosponer(e.target.value); setPosponiendo(false) } }}
                style={{ fontSize: 11, padding: '4px 6px', borderRadius: 4, border: '1px solid var(--rule)' }}
              />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 14 }}>
            <button onClick={onBorrar} style={{ fontSize: 12, color: '#c0392b', background: 'none', border: 'none', cursor: 'pointer' }}>
              Eliminar nota
            </button>
            <button onClick={onBorrarSerie} style={{ fontSize: 12, color: '#c0392b', background: 'none', border: 'none', cursor: 'pointer' }}>
              Eliminar serie
            </button>
          </div>
          <button onClick={onClose} className="btn btn-primary" style={{ fontSize: 12, padding: '7px 18px' }}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
