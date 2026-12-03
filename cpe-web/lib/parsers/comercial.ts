import ExcelJS from 'exceljs'

// ---------------------------------------------------------------------------
// Modelo de Comercialización — parser del Excel consolidado (10 hojas):
// Resumen, Precios, Gas, Acuerdos Comerciales (PAE + YPF), Alianza_Petrolera,
// CGC-Tratamiento de agua, CAPEX  ET-LT-PQ, Petrominera - ET-LT-PQ,
// Transporte Oil TDF vta PCKK, Pilgrim (opcional -- caso de negocio en
// evaluación, no siempre presente).
//
// Todas las lecturas son por celda fija (fila/columna), igual que el resto
// de los parsers de este proyecto -- si cambia la estructura del Excel, hay
// que ajustar los números de fila/columna acá.
// ---------------------------------------------------------------------------

export interface Gestion {
  nombre: string
  yacimiento: string
  producto: string
  efecto2026: number | null
  efecto2027: number | null
  total: number
  tabKey: string
}

export interface SerieMensual {
  meses: string[]
  iceBrent: (number | null)[]
  etLtPq: (number | null)[]
  pcKk: (number | null)[]
  chPpc: (number | null)[]
  rclv: (number | null)[]
}

export interface AreaProducto {
  nombre: string
  precios: (number | null)[]
  formula: string
}

export interface AreaPrecio {
  area: string
  productos: AreaProducto[]
}

export interface DiferencialItem {
  periodo: string
  valor: number | string
  esReferencia: boolean
}

export interface PlanGasRow { periodo: string; precio: number; volM3d: number; ingresoK: number }

export interface AhorroGasRow { concepto: string; promPond: number; volumenAnual: string; totalAnualMM: number }

export interface CampaniaGasRow { mes: string; venta: number; compra: number; diferencia: number; estimado: number }

export interface AcuerdoPAE {
  texto: string
  vigenciaDesde: Date | null
  vigenciaHasta: Date | null
  punteoEntrega: string
  m3d: number
  dias: number
  bbl: number
  ajuste: number
  usdTotal: number
  efecto2026: number
  efecto2027: number
}

export interface YpfMesCalculo {
  etiqueta: string
  brentPromedio: number
  volET: number
  volPAE: number
  aporteET: number
  aportePAE: number
  ganancia: number
  // Fila por concepto -- "ypf" es la fórmula cerrada con YPF
  // ((BRENT-2,5)*Export Parity), la misma para ambas áreas ese mes;
  // "mercadoET"/"mercadoPAE" es el precio de mercado (fórmula histórica
  // propia de cada área) usado como referencia de comparación.
  tabla: { concepto: string; ypf: number; mercadoET: number; mercadoPAE: number; esPct: boolean }[]
}

export interface YpfNov {
  referencia: string
  vigenciaDesde: Date | null
  vigenciaHasta: Date | null
  formula: string
  volET: number
  volPAE: number
  gananciaOct: number
  gananciaNov: number
  gananciaConsolidada: number
  precioPromedioOct: number
  precioPromedioNov: number
  meses: YpfMesCalculo[]
}

export interface Pilgrim {
  descripcion: string
  volM3: number
  brentPromedio: number
  precioFinal: number
  bbl: number
  usdCompra: number
  usdVentaEstimada: number
  gananciaNeta: number
  margenPct: number
  // Componentes de la fórmula de precio (Brent-independientes), para poder
  // armar un análisis de sensibilidad: precioFinal = (brent + difEscalante +
  // ajuste) * ddee / iibb
  difEscalante: number
  ajuste: number
  ddee: number
  iibb: number
}

export interface AlianzaMes { etiqueta: string; actas: number; m3: number; ganancia: number }

export interface Transporte {
  brent: number[]
  descuentoMix: number[]
  exportParity: number[]
  neto: number[]
  transporteCosto: number[]
  otrosComerciales: number[]
  tasa: number[]
  netoFinal: number[]
  volumenM3: number
  usdTotal: number[]
  usdPropuestaRoch: number[]
  netoIncremental: number[]
}

export interface CgcMes { etiqueta: string; m3d: number; usd: number }

export interface Capex {
  mantenimiento: number
  transporteM3: number
  usdM3: number
  transporteUsd: number
  totalMensual: number
  totalAnual: number
}

export interface PetromineraMes { etiqueta: string; fee: number; m3: number; usdM3: number; transporteUsd: number; total: number }

export interface DatosComercial {
  periodo: string
  gestiones: Gestion[]
  impacto2026: number
  impacto2027: number
  impactoTotal: number
  notaRevision1: string
  notaRevision2: string
  serieBrent: SerieMensual
  areas: AreaPrecio[]
  diferencialET: DiferencialItem[]
  planGas: PlanGasRow[]
  planGasPromedioAnual: number
  ahorroGas: AhorroGasRow[]
  rclvGasenerPrecio: number
  rclvGasenerVol: string
  campaniaGas: CampaniaGasRow[]
  acuerdoPae: AcuerdoPAE
  ypf: YpfNov
  pilgrim: Pilgrim | null
  alianza: { actasTotal: number; m3Total: number; gananciaTotal: number; porMes: AlianzaMes[] }
  cgc: { ingreso2026: number; ingreso2027: number; porMes: CgcMes[] }
  capex: Capex
  petrominera: { totalAnual: number; porMes: PetromineraMes[] }
  transporte: Transporte
}

const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']

function mesLabel(d: unknown): string {
  if (d instanceof Date) return `${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`
  return String(d ?? '')
}

function num(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v)
}

// Textos libres del Excel a veces traen doble espacio o typos sueltos (ej.
// "anua" en vez de "anual") -- limpieza cosmética solo para mostrar, no
// altera el dato original en ningún otro lado.
function limpiarTexto(s: string): string {
  return s
    .replace(/\banua\b/gi, 'anual')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function cellOf(ws: ExcelJS.Worksheet, row: number, col: number): unknown {
  const raw = ws.getCell(row, col).value
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'object' && 'result' in (raw as object)) return (raw as ExcelJS.CellFormulaValue).result
  if (typeof raw === 'object' && 'richText' in (raw as object)) {
    return (raw as ExcelJS.CellRichTextValue).richText.map(r => r.text).join('')
  }
  if (typeof raw === 'object' && 'text' in (raw as object)) return (raw as ExcelJS.CellHyperlinkValue).text
  return raw
}

function classifyProducto(nombre: string): { producto: string; tabKey: string } {
  const nl = nombre.toLowerCase()
  if (nl.includes('agua') || nl.includes('cgc')) return { producto: 'Agua', tabKey: 'otros-ingresos' }
  if (nl.includes('capex')) return { producto: 'Servicios', tabKey: 'otros-ingresos' }
  if (nl.includes('petrominera')) return { producto: 'Servicios', tabKey: 'otros-ingresos' }
  if (nl.includes('alianza')) return { producto: 'Petróleo', tabKey: 'otros-ingresos' }
  if (nl.includes('pae')) return { producto: 'Petróleo', tabKey: 'acuerdo-pae' }
  if (nl.includes('ypf')) return { producto: 'Petróleo', tabKey: 'acuerdo-pae' }
  if (nl.includes('pilgrim')) return { producto: 'Petróleo', tabKey: 'pilgrim' }
  if (nl.includes('transporte') && nl.includes('tdf')) return { producto: 'Petróleo', tabKey: 'transporte-tdf' }
  return { producto: 'Petróleo', tabKey: 'resumen' }
}

export async function parsearComercialExcel(file: File): Promise<DatosComercial> {
  const buffer = await file.arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as any)

  const wsResumen = wb.getWorksheet('Resumen')
  const wsPrecios = wb.getWorksheet('Precios')
  const wsGas = wb.getWorksheet('Gas')
  const wsAcuerdos = wb.getWorksheet('Acuerdos Comerciales') ?? wb.getWorksheet('Acuerdo PAE PCKK')
  const wsAlianza = wb.getWorksheet('Alianza_Petrolera') ?? wb.getWorksheet('Alianza_Petrolera  ET-LT-PQ')
  const wsCgc = wb.getWorksheet('CGC-Tratamiento de agua')
  const wsCapex = wb.getWorksheet('CAPEX  ET-LT-PQ')
  const wsPetrominera = wb.getWorksheet('Petrominera - ET-LT-PQ')
  const wsTdf = wb.getWorksheet('Transporte Oil TDF vta PCKK')
  const wsPilgrim = wb.getWorksheet('Pilgrim')

  if (!wsResumen || !wsPrecios || !wsGas || !wsAcuerdos || !wsAlianza || !wsCgc || !wsCapex || !wsPetrominera || !wsTdf) {
    throw new Error('El archivo no tiene el formato esperado. Verificá que sea el Modelo de Comercialización (hojas: Resumen, Precios, Gas, Acuerdos Comerciales, Alianza_Petrolera, CGC-Tratamiento de agua, CAPEX ET-LT-PQ, Petrominera - ET-LT-PQ, Transporte Oil TDF vta PCKK, y opcionalmente Pilgrim).')
  }

  // ---------------- RESUMEN ----------------
  const gestiones: Gestion[] = []
  for (let r = 4; r <= 12; r++) {
    const nombre = limpiarTexto(str(cellOf(wsResumen, r, 1)))
    if (!nombre) continue
    const yac = str(cellOf(wsResumen, r, 3)) || '—'
    const e26 = numOrNull(cellOf(wsResumen, r, 4))
    const e27 = numOrNull(cellOf(wsResumen, r, 5))
    const tot = num(cellOf(wsResumen, r, 6))
    const { producto, tabKey } = classifyProducto(nombre)
    gestiones.push({ nombre, yacimiento: yac, producto, efecto2026: e26, efecto2027: e27, total: tot, tabKey })
  }
  const impacto2026 = num(cellOf(wsResumen, 17, 4))
  const impacto2027 = num(cellOf(wsResumen, 17, 5))
  const impactoTotal = num(cellOf(wsResumen, 17, 6))
  const notaRevision1 = str(cellOf(wsResumen, 20, 1))
  const notaRevision2 = str(cellOf(wsResumen, 21, 1))

  // ---------------- PRECIOS: Brent mensual (filas 3-14, ene-dic) ----------------
  // El Excel trae las 12 filas de mes siempre precargadas (col A), aunque
  // todavía no tengan precio cargado -- se leen todas y numOrNull() deja
  // null lo que falte, así un mes nuevo (p.ej. noviembre) aparece solo con
  // completar su fila, sin tocar código.
  const meses: string[] = []
  const iceBrent: (number | null)[] = []
  const etLtPq: (number | null)[] = []
  const pcKk: (number | null)[] = []
  const chPpc: (number | null)[] = []
  const rclv: (number | null)[] = []
  for (let r = 3; r <= 14; r++) {
    const mesCell = cellOf(wsPrecios, r, 1)
    if (!(mesCell instanceof Date)) continue
    meses.push(mesLabel(mesCell))
    iceBrent.push(numOrNull(cellOf(wsPrecios, r, 2)))
    etLtPq.push(numOrNull(cellOf(wsPrecios, r, 3)))
    pcKk.push(numOrNull(cellOf(wsPrecios, r, 4)))
    chPpc.push(numOrNull(cellOf(wsPrecios, r, 5)))
    rclv.push(numOrNull(cellOf(wsPrecios, r, 6)))
  }
  // RCLV finalizó operaciones en agosto 2026 -- cortar ahí aunque la planilla
  // arrastre un valor residual en los meses siguientes.
  for (let i = 8; i < rclv.length; i++) rclv[i] = null

  // ---------------- PRECIOS: por área y producto (filas 21-28) ----------------
  // La cantidad de columnas de mes se cuenta en su propio encabezado (fila
  // 20, desde la col C) en vez de un tope fijo -- puede traer menos meses
  // cargados que el bloque Brent de arriba si todavía no se agregó la
  // columna del mes nuevo ahí. La columna "Fórmula vigente" siempre queda
  // 2 columnas después del último mes (hay una columna en blanco de por medio).
  let ultimaColMes = 2
  while (cellOf(wsPrecios, 20, ultimaColMes + 1) !== null) ultimaColMes++
  const colFormula = ultimaColMes + 2
  type AreaRowRaw = { area: string; producto: string; precios: (number | null)[]; formula: string }
  const areaRowsRaw: AreaRowRaw[] = []
  for (let r = 21; r <= 28; r++) {
    const area = str(cellOf(wsPrecios, r, 1))
    if (!area) continue
    const producto = str(cellOf(wsPrecios, r, 2))
    const precios: (number | null)[] = []
    for (let c = 3; c <= ultimaColMes; c++) precios.push(numOrNull(cellOf(wsPrecios, r, c)))
    const formula = str(cellOf(wsPrecios, r, colFormula))
    areaRowsRaw.push({ area, producto, precios, formula })
  }

  // Completar Ago/Sep/Oct de gas ET/LT-PQ con la hoja "Gas" (columnas M/N)
  const campConPlan = [7, 8, 9].map(r => numOrNull(cellOf(wsGas, r, 13)))
  const campSinPlan = [7, 8, 9].map(r => numOrNull(cellOf(wsGas, r, 14)))
  for (const row of areaRowsRaw) {
    if (row.area === 'ET/LT-PQ' && row.producto === 'Gas — Plan Gas') {
      row.precios[7] = campConPlan[0]; row.precios[8] = campConPlan[1]; row.precios[9] = campConPlan[2]
    }
    if (row.area === 'ET/LT-PQ' && row.producto === 'Gas — Sin Cammesa') {
      row.precios[7] = campSinPlan[0]; row.precios[8] = campSinPlan[1]; row.precios[9] = campSinPlan[2]
    }
  }

  const areasMap = new Map<string, AreaProducto[]>()
  for (const row of areaRowsRaw) {
    let precios = row.precios
    if (row.area === 'RCLV') precios = [...precios.slice(0, 8), ...Array(precios.length - 8).fill(null)]
    const list = areasMap.get(row.area) ?? []
    list.push({ nombre: row.producto, precios, formula: row.formula })
    areasMap.set(row.area, list)
  }
  const areas: AreaPrecio[] = Array.from(areasMap.entries()).map(([area, productos]) => ({ area, productos }))

  // ---------------- PRECIOS: Diferencial ET timeline (filas 47-55) ----------------
  const diferencialET: DiferencialItem[] = []
  for (let r = 47; r <= 55; r++) {
    const periodoCell = cellOf(wsPrecios, r, 1)
    if (periodoCell === null) continue
    const periodo = periodoCell instanceof Date ? mesLabel(periodoCell) : str(periodoCell)
    const valorCell = cellOf(wsPrecios, r, 2)
    const esReferencia = typeof valorCell === 'string'
    diferencialET.push({ periodo, valor: esReferencia ? String(valorCell) : num(valorCell), esReferencia })
  }

  // ---------------- GAS: Plan Gas (filas 26-30) ----------------
  const planGas: PlanGasRow[] = [26, 27, 28].map(r => ({
    periodo: str(cellOf(wsGas, r, 1)),
    precio: num(cellOf(wsGas, r, 2)),
    volM3d: num(cellOf(wsGas, r, 3)),
    ingresoK: num(cellOf(wsGas, r, 4)),
  }))
  const planGasPromedioAnual = num(cellOf(wsGas, 30, 2))

  // ---------------- GAS: Ahorro Gas (filas 38-40, RCLV fila 42) ----------------
  const ahorroGas: AhorroGasRow[] = [38, 39, 40].map(r => ({
    concepto: str(cellOf(wsGas, r, 1)),
    promPond: num(cellOf(wsGas, r, 2)),
    volumenAnual: str(cellOf(wsGas, r, 3)),
    totalAnualMM: num(cellOf(wsGas, r, 4)),
  }))
  const rclvGasenerPrecio = num(cellOf(wsGas, 42, 2))
  const rclvGasenerVol = str(cellOf(wsGas, 42, 3))

  // ---------------- GAS: Campaña Gas Mensual (filas 4-15) ----------------
  const campaniaGas: CampaniaGasRow[] = []
  for (let r = 4; r <= 15; r++) {
    const mes = cellOf(wsGas, r, 2)
    if (mes === null) continue
    campaniaGas.push({
      mes: str(mes),
      venta: num(cellOf(wsGas, r, 5)),
      compra: num(cellOf(wsGas, r, 6)),
      diferencia: num(cellOf(wsGas, r, 7)),
      estimado: num(cellOf(wsGas, r, 8)),
    })
  }

  // ---------------- ACUERDOS COMERCIALES: renegociación PAE PCKK ----------------
  const paeTextoCrudo = limpiarTexto(str(cellOf(wsAcuerdos, 2, 2)))
  const paeTexto = /pc-kk/i.test(paeTextoCrudo) ? paeTextoCrudo : `${paeTextoCrudo} (PC-KK)`
  const paeVigIni = cellOf(wsAcuerdos, 5, 3)
  const paeVigFin = cellOf(wsAcuerdos, 5, 5)
  const acuerdoPae: AcuerdoPAE = {
    texto: paeTexto,
    vigenciaDesde: paeVigIni instanceof Date ? paeVigIni : null,
    vigenciaHasta: paeVigFin instanceof Date ? paeVigFin : null,
    punteoEntrega: str(cellOf(wsAcuerdos, 8, 3)),
    m3d: num(cellOf(wsAcuerdos, 11, 2)),
    dias: num(cellOf(wsAcuerdos, 11, 3)),
    bbl: num(cellOf(wsAcuerdos, 11, 4)),
    ajuste: num(cellOf(wsAcuerdos, 12, 4)),
    usdTotal: num(cellOf(wsAcuerdos, 13, 4)),
    efecto2026: num(cellOf(wsAcuerdos, 14, 4)),
    efecto2027: num(cellOf(wsAcuerdos, 15, 4)),
  }

  // ---------------- ACUERDOS COMERCIALES: acuerdo de entrega YPF ----------------
  // Cada mes ("Ver cálculo de YPF precio <mes>") es un bloque independiente
  // con su propio Brent y volúmenes -- no son dos columnas de un mismo
  // bloque. Columna D/G ("ypf"): fórmula cerrada con YPF (BRENT-2,5)*Export
  // Parity, igual para ambas áreas ese mes. Columna E ("mercado ET") / H
  // ("mercado PAE"): precio de mercado (fórmula histórica propia de cada
  // área) usado como referencia de comparación ese mes.
  const ypfVigIni = cellOf(wsAcuerdos, 20, 3)
  const ypfVigFin = cellOf(wsAcuerdos, 20, 5)
  const conceptosYpf = ['BRENT Promedio', 'Dif Escalante promedio', 'Ajuste', 'Precio Neto', 'DDEE', 'IIBB', 'Precio Final']
  const wsA = wsAcuerdos

  function leerMesCalculo(etiqueta: string, filaEncabezado: number, filaAporte: number): YpfMesCalculo {
    const filasConcepto = Array.from({ length: 7 }, (_, i) => filaEncabezado + 2 + i)
    const tabla = conceptosYpf.map((concepto, i) => ({
      concepto,
      ypf: num(cellOf(wsA, filasConcepto[i], 4)),
      mercadoET: num(cellOf(wsA, filasConcepto[i], 5)),
      mercadoPAE: num(cellOf(wsA, filasConcepto[i], 8)),
      esPct: concepto === 'DDEE' || concepto === 'IIBB',
    }))
    return {
      etiqueta,
      brentPromedio: num(cellOf(wsA, filaEncabezado + 2, 4)),
      volET: num(cellOf(wsA, filaEncabezado, 4)),
      volPAE: num(cellOf(wsA, filaEncabezado, 7)),
      aporteET: num(cellOf(wsA, filaAporte, 5)),
      aportePAE: num(cellOf(wsA, filaAporte, 7)),
      ganancia: num(cellOf(wsA, filaAporte, 9)),
      tabla,
    }
  }

  const ypfMeses: YpfMesCalculo[] = [
    leerMesCalculo('Octubre 2026', 28, 39),
    leerMesCalculo('Noviembre 2026', 47, 58),
  ]

  const ypf: YpfNov = {
    referencia: str(cellOf(wsAcuerdos, 19, 2)),
    vigenciaDesde: ypfVigIni instanceof Date ? ypfVigIni : null,
    vigenciaHasta: ypfVigFin instanceof Date ? ypfVigFin : null,
    formula: str(cellOf(wsAcuerdos, 21, 3)),
    volET: num(cellOf(wsAcuerdos, 28, 4)),
    volPAE: num(cellOf(wsAcuerdos, 28, 7)),
    gananciaOct: num(cellOf(wsAcuerdos, 23, 5)),
    gananciaNov: num(cellOf(wsAcuerdos, 24, 5)),
    gananciaConsolidada: num(cellOf(wsAcuerdos, 25, 5)),
    precioPromedioOct: num(cellOf(wsAcuerdos, 23, 6)),
    precioPromedioNov: num(cellOf(wsAcuerdos, 24, 6)),
    meses: ypfMeses,
  }

  // ---------------- PILGRIM (caso de negocio en evaluación, opcional) ----------------
  let pilgrim: Pilgrim | null = null
  if (wsPilgrim) {
    const descripcion = [2, 3, 4]
      .map(r => str(cellOf(wsPilgrim, r, 1)))
      .filter(Boolean)
      .join(' ')
    pilgrim = {
      descripcion,
      volM3: num(cellOf(wsPilgrim, 6, 4)),
      brentPromedio: num(cellOf(wsPilgrim, 8, 5)),
      precioFinal: num(cellOf(wsPilgrim, 14, 5)),
      bbl: num(cellOf(wsPilgrim, 17, 4)),
      usdCompra: num(cellOf(wsPilgrim, 20, 4)),
      usdVentaEstimada: num(cellOf(wsPilgrim, 20, 5)),
      gananciaNeta: num(cellOf(wsPilgrim, 21, 5)),
      margenPct: num(cellOf(wsPilgrim, 21, 6)),
      difEscalante: num(cellOf(wsPilgrim, 9, 5)),
      ajuste: num(cellOf(wsPilgrim, 10, 5)),
      ddee: num(cellOf(wsPilgrim, 12, 5)),
      iibb: num(cellOf(wsPilgrim, 13, 5)),
    }
  }

  // ---------------- ALIANZA PETROLERA (agrupado por mes) ----------------
  const actasTotal = num(cellOf(wsAlianza, 2, 2))
  const gananciaAlianzaTotal = num(cellOf(wsAlianza, 4, 2))
  const monthly = new Map<string, { actas: number; m3: number; ganancia: number; orden: number }>()
  for (let r = 8; r <= 32; r++) {
    const fecha = cellOf(wsAlianza, r, 1)
    if (!(fecha instanceof Date)) continue
    const key = `${fecha.getUTCFullYear()}-${fecha.getUTCMonth()}`
    const m3 = num(cellOf(wsAlianza, r, 4))
    const gan = num(cellOf(wsAlianza, r, 5))
    const prev = monthly.get(key) ?? { actas: 0, m3: 0, ganancia: 0, orden: fecha.getUTCFullYear() * 12 + fecha.getUTCMonth() }
    prev.actas += 1
    prev.m3 += m3
    prev.ganancia += gan
    monthly.set(key, prev)
  }
  const alianzaPorMes: AlianzaMes[] = Array.from(monthly.entries())
    .sort((a, b) => a[1].orden - b[1].orden)
    .map(([key, v]) => {
      const [y, m] = key.split('-').map(Number)
      return { etiqueta: `${MESES[m]}-${String(y).slice(2)}`, actas: v.actas, m3: v.m3, ganancia: v.ganancia }
    })
  const m3TotalAlianza = alianzaPorMes.reduce((s, v) => s + v.m3, 0)

  // ---------------- CGC (arranca octubre 2026) ----------------
  const cgcPorMes: CgcMes[] = []
  for (const r of [15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
    const fecha = cellOf(wsCgc, r, 2)
    if (!(fecha instanceof Date)) continue
    const m3d = numOrNull(cellOf(wsCgc, r, 3))
    const usd = numOrNull(cellOf(wsCgc, r, 5))
    cgcPorMes.push({ etiqueta: mesLabel(fecha), m3d: m3d ?? 0, usd: usd ?? 0 })
  }
  const ingreso2026Cgc = num(cellOf(wsCgc, 19, 5))
  const ingreso2027Cgc = num(cellOf(wsCgc, 34, 5))

  // ---------------- CAPEX (constante todo el año) ----------------
  const capex: Capex = {
    mantenimiento: num(cellOf(wsCapex, 6, 2)),
    transporteM3: num(cellOf(wsCapex, 6, 3)),
    usdM3: num(cellOf(wsCapex, 6, 4)),
    transporteUsd: num(cellOf(wsCapex, 6, 5)),
    totalMensual: num(cellOf(wsCapex, 6, 7)),
    totalAnual: num(cellOf(wsCapex, 19, 7)),
  }

  // ---------------- PETROMINERA (varía mes a mes) ----------------
  const petromineraPorMes: PetromineraMes[] = []
  for (let r = 5; r <= 16; r++) {
    const fecha = cellOf(wsPetrominera, r, 1)
    if (!(fecha instanceof Date)) continue
    petromineraPorMes.push({
      etiqueta: mesLabel(fecha),
      fee: num(cellOf(wsPetrominera, r, 2)),
      m3: num(cellOf(wsPetrominera, r, 3)),
      usdM3: num(cellOf(wsPetrominera, r, 4)),
      transporteUsd: num(cellOf(wsPetrominera, r, 5)),
      total: num(cellOf(wsPetrominera, r, 7)),
    })
  }
  const petromineraTotalAnual = num(cellOf(wsPetrominera, 18, 7))

  // ---------------- TRANSPORTE TDF -> PCKK ----------------
  const colsTdf = [3, 4, 5]
  const transporte: Transporte = {
    brent: colsTdf.map(c => num(cellOf(wsTdf, 9, c))),
    descuentoMix: colsTdf.map(c => num(cellOf(wsTdf, 10, c))),
    exportParity: colsTdf.map(c => num(cellOf(wsTdf, 11, c))),
    neto: colsTdf.map(c => num(cellOf(wsTdf, 13, c))),
    transporteCosto: colsTdf.map(c => num(cellOf(wsTdf, 15, c))),
    otrosComerciales: colsTdf.map(c => num(cellOf(wsTdf, 16, c))),
    tasa: colsTdf.map(c => num(cellOf(wsTdf, 17, c))),
    netoFinal: colsTdf.map(c => num(cellOf(wsTdf, 19, c))),
    volumenM3: num(cellOf(wsTdf, 21, 3)),
    usdTotal: colsTdf.map(c => num(cellOf(wsTdf, 23, c))),
    usdPropuestaRoch: colsTdf.map(c => num(cellOf(wsTdf, 25, c))),
    netoIncremental: colsTdf.map(c => num(cellOf(wsTdf, 27, c))),
  }

  if (meses.length === 0) {
    throw new Error('No se pudo leer la hoja "Precios" -- verificá que las fechas mensuales estén en la columna A desde la fila 3.')
  }

  return {
    periodo: new Date().toISOString().slice(0, 7),
    gestiones,
    impacto2026,
    impacto2027,
    impactoTotal,
    notaRevision1,
    notaRevision2,
    serieBrent: { meses, iceBrent, etLtPq, pcKk, chPpc, rclv },
    areas,
    diferencialET,
    planGas,
    planGasPromedioAnual,
    ahorroGas,
    rclvGasenerPrecio,
    rclvGasenerVol,
    campaniaGas,
    acuerdoPae,
    ypf,
    pilgrim,
    alianza: { actasTotal, m3Total: m3TotalAlianza, gananciaTotal: gananciaAlianzaTotal, porMes: alianzaPorMes },
    cgc: { ingreso2026: ingreso2026Cgc, ingreso2027: ingreso2027Cgc, porMes: cgcPorMes },
    capex,
    petrominera: { totalAnual: petromineraTotalAnual, porMes: petromineraPorMes },
    transporte,
  }
}
