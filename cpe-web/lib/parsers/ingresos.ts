import ExcelJS from 'exceljs'

export interface DatosIngresos {
  mes: string
  periodo: string
  dias: number
  ventas_MM: number
  stock_MM: number
  vol_producido_boed: number
  vol_vendido_boed: number
  precio_neto_oil: number
  precio_neto_gas: number
  brent_prom: number
  medanito_prom: number
  oil_pct_prod: number
  gas_pct_prod: number
  oil_pct_vend: number
  gas_pct_vend: number
  areas: {
    ET: AreaOil
    PCKK: AreaOil
    CH: AreaOil
    RCLV: AreaOil
  }
  gas: {
    ET: AreaGas
    RCLV: AreaGas
  }
  mensual_historico?: MesHistorico[]
  ventanas_cotizacion?: VentanaCotizacion[]
  serie_brent_diaria?: PuntoBrent[]
  evolucion_stock?: StockAreaEvolucion[]
  serie_crudos_45d?: PuntoCrudos[]
}

// Evolución de los últimos 45 días (desde la fecha actual) de los 4 crudos
// de referencia -- hoja "Precio estimado", nombres en F3:I3.
export interface PuntoCrudos {
  fecha: string
  iceBrent: number | null
  medanito: number | null
  escalanteFobArg: number | null
  laBrentFuturesStrip: number | null
}

// Evolución de stock ET/PC-KK -- tabla "Stock / Producción / Merma /
// Entrega In Kind / Venta / Saldo estimado al cierre" que vive en la hoja
// del mes en curso (nombre variable, p.ej. "2026-09"), no en "Hoja1".
export interface StockAreaEvolucion {
  area: string
  stock_inicial_m3: number
  produccion_m3: number
  merma_m3: number
  entrega_in_kind_m3: number
  compra_crudo_m3?: number
  venta_m3: number
  saldo_estimado_m3: number
}

export interface PuntoBrent { fecha: string; brent: number }

export interface VentanaCotizacion {
  area: string; regla: string
  fecha_desde: string; fecha_hasta: string
  promedio: number
  nota?: string
  puntos: PuntoBrent[]
}

export interface AreaOil {
  prod_100_m3d: number
  prod_neta_m3d: number
  entregados_m3: number
  vol_bbl: number
  precio_neto: number
  ingreso: number
  stock_m3?: number
  stock_dias?: number
  stock_us?: number
  in_kind_bbl?: number
  in_kind_pct?: number
  in_kind_us?: number
  brent_ref?: number
  brent_1q?: number
  brent_2q?: number
  descuento?: number
  descuento_fijo?: number
  premio?: number
  ddee_pct?: number // Derechos de Exportación -- tal como viene de la hoja (retención, no alícuota)
  iibb_pct?: number // IIBB -- idem, tal como viene de la hoja (retención, no alícuota)
}

export interface AreaGas {
  prod_mcfd: number
  vol_mes_mcf: number
  precio_mcf: number
  ingreso: number
}

export interface MesHistorico {
  mes: string
  total_MM: number
  ET_MM: number
  PCKK_MM: number
  CH_MM: number
  RCLV_MM: number
  gas_MM: number
  precio_ET: number
  precio_PCKK: number
  precio_CH: number
  precio_RCLV: number
}

// ---------------------------------------------------------------------------
// ExcelJS cell value → plain JS value
// ExcelJS cell values can be: number, string, boolean, Date, null,
// { text, hyperlink }, { formula, result }, { richText }, SharedString, etc.
// ---------------------------------------------------------------------------
function cellVal(raw: ExcelJS.CellValue): unknown {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number' || typeof raw === 'string' || typeof raw === 'boolean') return raw
  if (raw instanceof Date) return raw
  // Formula cell — use cached result
  if (typeof raw === 'object' && 'result' in (raw as object)) {
    return cellVal((raw as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue)
  }
  // Rich text / hyperlink — extract plain text
  if (typeof raw === 'object' && 'richText' in (raw as object)) {
    return (raw as ExcelJS.CellRichTextValue).richText.map(r => r.text).join('')
  }
  if (typeof raw === 'object' && 'text' in (raw as object)) {
    return (raw as ExcelJS.CellHyperlinkValue).text
  }
  // Shared string (number in disguise from some xlsx writers) — stringify
  return String(raw)
}

// Convert an ExcelJS worksheet to a 0-indexed any[][] (matching what
// XLSX.utils.sheet_to_json(ws, { header:1, defval: null }) returned).
// ExcelJS row.values is 1-based (vals[1]=colA, vals[2]=colB, …).
// We shift so that r[0]=colA, r[1]=colB, … to match the original xlsx output.
function worksheetToGrid(ws: ExcelJS.Worksheet): any[][] {
  const grid: any[][] = []
  ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const vals = row.values as ExcelJS.CellValue[]
    // vals.length is lastUsedColIndex + 1 (1-based), so lastCol = vals.length - 1
    const lastCol = vals.length - 1
    const r: any[] = []
    // c runs 1..lastCol (ExcelJS 1-based); push at index c-1 (0-based)
    for (let c = 1; c <= lastCol; c++) {
      r.push(cellVal(vals[c] ?? null))
    }
    // Fill any row gaps in the grid
    while (grid.length < rowNumber - 1) grid.push([])
    grid[rowNumber - 1] = r
  })
  return grid
}

// ---------------------------------------------------------------------------

function parsearSalesVolume(
  wb: ExcelJS.Workbook,
  currentPrices: { ET: number; PCKK: number; CH: number; RCLV: number }
): MesHistorico[] {
  const ws = wb.getWorksheet('sales & Volume')
  if (!ws) return []
  const data = worksheetToGrid(ws)

  // Months in col B may be text strings, JS Date objects (cellDates:true), or numeric serials.
  // Parse all three forms to a canonical "Ene-26" format used as map keys.
  function parseMesLabel(v: any): string | null {
    const meses = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
    if (v instanceof Date) {
      return `${meses[v.getUTCMonth()]}-${String(v.getUTCFullYear()).slice(2)}`
    }
    if (typeof v === 'number' && v > 40000 && v < 55000) {
      const d = new Date(Math.round((v - 25569) * 86400 * 1000))
      return `${meses[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`
    }
    if (typeof v !== 'string') return null
    const mMap: Record<string, string> = {
      ene:'Ene', jan:'Ene', enero:'Ene', january:'Ene',
      feb:'Feb', febrero:'Feb', february:'Feb',
      mar:'Mar', marzo:'Mar', march:'Mar',
      abr:'Abr', apr:'Abr', abril:'Abr', april:'Abr',
      may:'May', mayo:'May',
      jun:'Jun', junio:'Jun', june:'Jun',
      jul:'Jul', julio:'Jul', july:'Jul',
      ago:'Ago', aug:'Ago', agosto:'Ago', august:'Ago',
      sep:'Sep', sept:'Sep', septiembre:'Sep', september:'Sep',
      oct:'Oct', octubre:'Oct', october:'Oct',
      nov:'Nov', noviembre:'Nov', november:'Nov',
      dic:'Dic', dec:'Dic', diciembre:'Dic', december:'Dic',
    }
    const m = v.toLowerCase().trim().match(/^([a-záéíóú]+)[-.\s]?(\d{2,4})/)
    if (!m) return null
    const abbr = mMap[m[1]]
    if (!abbr) return null
    const yr = m[2].length === 4 ? m[2].slice(2) : m[2]
    return `${abbr}-${yr}`
  }

  // Price section: D40:H54 in Excel (data[39]–data[53])
  // Col B (1) = Spanish month label (current year), col A (0) = English prior-year label
  // Col D(3)=PCKK, E(4)=ETLPPQ, F(5)=RCLV, G(6)=CH, H(7)=PPCO
  const priceByLabel: Record<string, any[]> = {}
  for (let i = 39; i <= 53; i++) {
    const row = data[i]
    if (!row) continue
    const label = parseMesLabel(row[1]) ?? parseMesLabel(row[0])
    if (label) priceByLabel[label] = row
  }

  const result: MesHistorico[] = []
  const seen = new Set<string>()

  // Revenue section: Excel rows 8–22 (data[7]–data[21])
  // Col B (1) = Spanish month label
  // Col D(3)=PCKK, E(4)=ETLPPQ, F(5)=RCLV, G(6)=CH, H(7)=PPCO, J(9)=GasET, K(10)=GasRCLV
  for (let i = 7; i <= 21; i++) {
    const row = data[i]
    if (!row) continue
    const label = parseMesLabel(row[1])
    if (!label || seen.has(label)) continue

    const PCKK_MM = num(row[3]) / 1_000_000
    const ET_MM   = num(row[4]) / 1_000_000
    const RCLV_MM = num(row[5]) / 1_000_000
    const CH_MM   = (num(row[6]) + num(row[7])) / 1_000_000
    const gas_MM  = (num(row[9]) + num(row[10])) / 1_000_000
    const total_MM = PCKK_MM + ET_MM + RCLV_MM + CH_MM + gas_MM
    if (total_MM <= 0) continue

    // Match price row by same month label
    const priceRow = priceByLabel[label]
    let precio_PCKK = num(priceRow?.[3])  // D = PCKK
    let precio_ET   = num(priceRow?.[4])  // E = ETLPPQ
    let precio_RCLV = num(priceRow?.[5])  // F = RCLV
    let precio_CH   = num(priceRow?.[6])  // G = CH

    // Current month has no price row yet — use prices from the detail sheet
    if (precio_ET === 0) {
      precio_ET   = currentPrices.ET
      precio_PCKK = currentPrices.PCKK
      precio_CH   = currentPrices.CH
      precio_RCLV = currentPrices.RCLV
    }

    seen.add(label)
    result.push({
      mes: label,
      total_MM,
      ET_MM,
      PCKK_MM,
      CH_MM,
      RCLV_MM,
      gas_MM,
      precio_ET,
      precio_PCKK,
      precio_CH,
      precio_RCLV,
    })
  }

  return result
}

export async function parsearIngresosExcel(file: File): Promise<DatosIngresos> {
  const buffer = await file.arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as any)

  const resumen  = leerHoja(wb, 'Resumen')
  const detalle  = leerHojaConFecha(wb)

  if (!resumen || !detalle) {
    throw new Error('El archivo no tiene el formato esperado. Verificá que sea un Revenue estimado.')
  }

  const periodoRaw = encontrarPeriodo(wb, resumen)
  if (!periodoRaw) throw new Error('No se pudo determinar el período del archivo. Verificá que contenga una hoja con formato YYYY-MM o una celda de fecha en Resumen.')
  const periodo = periodoRaw
  const mes = formatearMes(periodo)

  const ventas_MM  = buscarValor(resumen, 'VENTAS ESTIMADAS', 1) ?? 0
  const vol_prod   = buscarValor(resumen, 'Volumen Producido', 1) ?? 0
  const vol_venta  = buscarValor(resumen, 'Volumen Ventas', 1)    ?? 0
  const precio_oil = buscarValor(resumen, 'Oil', 3)               ?? 0
  const precio_gas = buscarValor(resumen, 'Gas', 3)               ?? 0
  const diasRaw    = Number(buscarCelda(detalle, 0, 3))
  const dias       = diasRaw > 0 && diasRaw <= 31 ? diasRaw : (() => { throw new Error(`Días del período inválido (${diasRaw}). Verificá la celda de días en la hoja de detalle.`) })()

  const brent_ref = buscarValor(detalle, 'mes', 1)      ?? 0
  const medanito  = buscarValor(detalle, 'MEDANITO', 1) ?? 0
  const brent_1q  = buscarValor(detalle, '1Quincena', 1) ?? 0
  const brent_2q  = buscarValor(detalle, '2Quincena', 1) ?? 0

  const prod100    = buscarFila(detalle, '100% m3/d')
  const prodNeta   = buscarFila(detalle, 'Neto')
  const entregados = buscarFila(detalle, 'm3 entregados')
  const bbls       = buscarFila(detalle, 'Volumen en bbl')
  const totalUs    = buscarFila(detalle, 'Total us$')
  const precioN    = buscarFila(detalle, 'Precio Neto')
  const stockM3    = buscarFila(detalle, 'STOCK Estimado en m3')
  const stockUs    = buscarFila(detalle, /^us\$/)
  const stockDias  = buscarFila(detalle, 'Stock en días')

  const inkindBbl = buscarFila(detalle, 'In kind en bbl mes')
  const inkindPct = buscarFila(detalle, 'In kind / producción')
  const inkindUs  = buscarFila(detalle, 'In kind valorizado')

  // DDEE / IIBB tal como vienen en la hoja (ET y PC-KK únicamente -- CH y
  // RCLV no tienen esta apertura) -- se muestran tal cual, sin reinterpretar.
  const ddeeRow = buscarFila(detalle, 'DDEE')
  const iibbRow = buscarFila(detalle, 'IIBB')

  const gasProd = buscarFila(detalle, /Neto.*Gas|Gas.*Neto/, true)
  const gasPrec = buscarFila(detalle, /us.*mcf|mcf.*us/, true)

  const stock_total = num(stockUs?.[2]) + num(stockUs?.[3])

  const currentPrices = {
    ET:   precioN?.[2] ?? 0,
    PCKK: precioN?.[3] ?? 0,
    CH:   precioN?.[4] ?? 0,
    RCLV: precioN?.[5] ?? 0,
  }

  // ── Derive KPIs from area data when Resumen labels don't match ───────────
  const M3_TO_BBL = 6.2898

  // Oil production m³/d → BOE/d
  const oilProdM3d = (
    num(prodNeta?.[2]) + num(prodNeta?.[3]) +
    num(prodNeta?.[4]) + num(prodNeta?.[5])
  )
  const oilProdBOEd = oilProdM3d * M3_TO_BBL

  // Total production BOE/d: oil ÷ oil% (gas included via composition)
  const oilPct = (buscarValor(resumen, 'Oil', -1) ?? 0)
  const gasPct = (buscarValor(resumen, 'Gas', -1) ?? 0)
  const volProdDerived = oilPct > 0
    ? Math.round(oilProdBOEd / oilPct)
    : Math.round(oilProdBOEd)

  // Oil bbls entregados → BOE/d sold
  const oilBblsVendidos = (
    num(bbls?.[2]) + num(bbls?.[3]) +
    num(bbls?.[4]) + num(bbls?.[5])
  )
  const oilVendBOEd = dias > 0 ? oilBblsVendidos / dias : 0
  const oilPctVend = (buscarValor(resumen, 'Oil', 1) ?? 0)
  const volVentaDerived = oilPctVend > 0
    ? Math.round(oilVendBOEd / oilPctVend)
    : Math.round(oilVendBOEd)

  // ventas_MM from sum of area ingresos
  const ventasDerived = (
    num(totalUs?.[2]) + num(totalUs?.[3]) +
    num(totalUs?.[4]) + num(totalUs?.[5]) +
    num(totalUs?.[6]) + num(totalUs?.[7])
  ) / 1_000_000

  const ventas_MM_final     = ventas_MM  > 0 ? ventas_MM  : ventasDerived
  const vol_producido_final = vol_prod   > 0 ? vol_prod   : volProdDerived
  // El in kind de PC-KK (bbl entregados en especie, no vendidos por caja) no
  // estaba contado en "Volumen Ventas" -- igual que pasaba con su valorización
  // en us$ (ver htmlReport.ts), se suma acá convertido a BOE/d.
  const inKindBoeD          = Math.abs(num(inkindBbl?.[3])) / dias
  const vol_vendido_final   = (vol_venta  > 0 ? vol_venta  : volVentaDerived) + inKindBoeD

  // Gas prices from Resumen H13 (ET/ETLPPQ) and I13 (RCLV) — direct cell address
  const resumenWs = wb.getWorksheet('Resumen')
  const precioGasResumenET   = resumenWs ? (Number(cellVal(resumenWs.getCell('H13').value)) || 0) : 0
  const precioGasResumenRCLV = resumenWs ? (Number(cellVal(resumenWs.getCell('I13').value)) || 0) : 0

  // Gas area prices — derive from ingreso ÷ volume when direct read is 0
  const gasETProdRaw   = num(gasProd?.[6] ?? prodNeta?.[6])
  const gasRCLVProdRaw = num(gasProd?.[7] ?? prodNeta?.[7])
  const gasETIngreso   = num(totalUs?.[6])
  const gasRCLVIngreso = num(totalUs?.[7])

  const rawETPrec   = precioGasResumenET   || gasPrec?.[6] || precioN?.[6] || 0
  const rawRCLVPrec = precioGasResumenRCLV || gasPrec?.[7] || precioN?.[7] || 0

  const gasETPrec_final = rawETPrec > 0
    ? rawETPrec
    : (gasETProdRaw > 0 && dias > 0 ? gasETIngreso / (gasETProdRaw * dias) : 0)
  const gasRCLVPrec_final = rawRCLVPrec > 0
    ? rawRCLVPrec
    : (gasRCLVProdRaw > 0 && dias > 0 ? gasRCLVIngreso / (gasRCLVProdRaw * dias) : 0)

  // Ingreso-weighted average for the header KPI
  const gasIngTotal = gasETIngreso + gasRCLVIngreso
  const precioGasDerived = gasIngTotal > 0
    ? (gasETIngreso * gasETPrec_final + gasRCLVIngreso * gasRCLVPrec_final) / gasIngTotal
    : (gasETPrec_final + gasRCLVPrec_final) / 2
  const precio_gas_final = precio_gas > 0 ? precio_gas : precioGasDerived

  const oil_pct_prod = oilPct  * 100
  const gas_pct_prod = gasPct  * 100
  const oil_pct_vend = oilPctVend * 100
  const gas_pct_vend = (buscarValor(resumen, 'Gas', 1) ?? 0) * 100

  return {
    mes,
    periodo,
    dias,
    ventas_MM:          ventas_MM_final,
    stock_MM:           stock_total / 1_000_000,
    vol_producido_boed: vol_producido_final,
    vol_vendido_boed:   vol_vendido_final,
    precio_neto_oil:    precio_oil,
    precio_neto_gas:    precio_gas_final,
    brent_prom:         brent_ref,
    medanito_prom:      medanito,
    oil_pct_prod,
    gas_pct_prod,
    oil_pct_vend,
    gas_pct_vend,

    areas: {
      ET: {
        prod_100_m3d:  num(prod100?.[2]),
        prod_neta_m3d: num(prodNeta?.[2]),
        entregados_m3: num(entregados?.[2]),
        vol_bbl:       num(bbls?.[2]),
        precio_neto:   num(precioN?.[2]),
        ingreso:       num(totalUs?.[2]),
        brent_ref,
        stock_m3:      num(stockM3?.[2]),
        stock_dias:    num(stockDias?.[2]),
        stock_us:      num(stockUs?.[2]),
        descuento:     buscarValor(detalle, 'Descuento', 2) ?? 0,
        premio:        buscarValor(detalle, 'Premios', 2) ?? 0,
        ddee_pct:      ddeeRow?.[2] != null ? num(ddeeRow[2]) : undefined,
        iibb_pct:      iibbRow?.[2] != null ? num(iibbRow[2]) : undefined,
      },
      PCKK: {
        prod_100_m3d:  num(prod100?.[3]),
        prod_neta_m3d: num(prodNeta?.[3]),
        entregados_m3: num(entregados?.[3]),
        vol_bbl:       num(bbls?.[3]),
        precio_neto:   num(precioN?.[3]),
        ingreso:       num(totalUs?.[3]),
        brent_ref,
        brent_1q,
        brent_2q,
        stock_m3:      num(stockM3?.[3]),
        stock_dias:    num(stockDias?.[3]),
        stock_us:      num(stockUs?.[3]),
        in_kind_bbl:   inkindBbl?.[3]  != null ? num(inkindBbl?.[3])  : undefined,
        in_kind_pct:   inkindPct?.[3]  != null ? num(inkindPct?.[3])  : undefined,
        in_kind_us:    inkindUs?.[3]   != null ? num(inkindUs?.[3])   : undefined,
        descuento:      buscarValor(detalle, 'Descuento', 3) ?? 0,
        descuento_fijo: buscarValor(detalle, 'Cañadon Seco', 3) ?? buscarValor(detalle, 'Cañadón Seco', 3) ?? 0,
        ddee_pct:       ddeeRow?.[3] != null ? num(ddeeRow[3]) : undefined,
        iibb_pct:       iibbRow?.[3] != null ? num(iibbRow[3]) : undefined,
      },
      CH: {
        prod_100_m3d:  num(prod100?.[4]),
        prod_neta_m3d: num(prodNeta?.[4]),
        entregados_m3: num(entregados?.[4]),
        vol_bbl:       num(bbls?.[4]),
        precio_neto:   num(precioN?.[4]),
        ingreso:       num(totalUs?.[4]),
        brent_ref:     medanito,
      },
      RCLV: {
        prod_100_m3d:  num(prod100?.[5]),
        prod_neta_m3d: num(prodNeta?.[5]),
        entregados_m3: num(entregados?.[5]),
        vol_bbl:       num(bbls?.[5]),
        precio_neto:   num(precioN?.[5]),
        ingreso:       num(totalUs?.[5]),
        brent_ref,
      },
    },

    gas: {
      ET: {
        prod_mcfd:   gasETProdRaw,
        vol_mes_mcf: gasETProdRaw * dias,
        precio_mcf:  gasETPrec_final,
        ingreso:     gasETIngreso,
      },
      RCLV: {
        prod_mcfd:   gasRCLVProdRaw,
        vol_mes_mcf: gasRCLVProdRaw * dias,
        precio_mcf:  gasRCLVPrec_final,
        ingreso:     num(totalUs?.[7]),
      },
    },

    mensual_historico: (() => {
      const historico = parsearSalesVolume(wb, currentPrices)
      // Append the current month if not already present in historico
      // (Excel historical section often omits the current period)
      const MES_ABR = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
      const [py, pm] = periodo.split('-')
      const mesAbrev = `${MES_ABR[parseInt(pm) - 1]}-${py.slice(2)}`
      if (historico.length > 0 && !historico.some(h => h.mes === mesAbrev)) {
        const ET_MM_c   = num(totalUs?.[2]) / 1_000_000
        const PCKK_MM_c = num(totalUs?.[3]) / 1_000_000
        const CH_MM_c   = num(totalUs?.[4]) / 1_000_000
        const RCLV_MM_c = num(totalUs?.[5]) / 1_000_000
        const gas_MM_c  = (gasETIngreso + num(totalUs?.[7])) / 1_000_000
        const total_c   = ET_MM_c + PCKK_MM_c + CH_MM_c + RCLV_MM_c + gas_MM_c
        if (total_c > 0) {
          historico.push({
            mes:         mesAbrev,
            total_MM:    total_c,
            ET_MM:       ET_MM_c,
            PCKK_MM:     PCKK_MM_c,
            CH_MM:       CH_MM_c,
            RCLV_MM:     RCLV_MM_c,
            gas_MM:      gas_MM_c,
            precio_ET:   num(precioN?.[2]),
            precio_PCKK: num(precioN?.[3]),
            precio_CH:   num(precioN?.[4]),
            precio_RCLV: num(precioN?.[5]),
          })
        }
      }
      return historico
    })(),

    ...(() => {
      const { ventanas, serie } = parsearVentanasCotizacion(wb, periodo)
      return ventanas.length > 0 ? { ventanas_cotizacion: ventanas, serie_brent_diaria: serie } : {}
    })(),

    ...(() => {
      const evolucion = parsearEvolucionStock(wb)
      return evolucion.length > 0 ? { evolucion_stock: evolucion } : {}
    })(),

    ...(() => {
      const serie = parsearSerieCrudos45d(wb)
      return serie.length > 0 ? { serie_crudos_45d: serie } : {}
    })(),
  }
}

// Vive en la hoja del mes en curso, cuyo nombre cambia todos los meses
// (p.ej. "2026-09") -- se busca por contenido en TODAS las hojas en vez de
// por nombre fijo. Bloque: fila de encabezado (áreas en col B/C), después
function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Stock / Producción / Merma / Entrega In Kind / (Compra de Crudo, opcional
// -- agregada dic-2026) / Venta / Saldo estimado. Las filas se ubican por
// etiqueta (columna A) subiendo desde "Saldo estimado al cierre" hasta
// "Stock", en vez de asumir una distancia fija entre ambas -- así no se
// rompe si se agrega o quita una fila intermedia (como "Compra de Crudo").
function parsearEvolucionStock(wb: ExcelJS.Workbook): StockAreaEvolucion[] {
  for (const ws of wb.worksheets) {
    const data = worksheetToGrid(ws)
    const saldoRow = data.findIndex(row => String(row?.[0] ?? '').toLowerCase().includes('saldo estimado al cierre'))
    if (saldoRow < 2) continue

    const filaPorEtiqueta: Record<string, number> = {}
    let stockRow = -1
    for (let r = saldoRow - 1; r >= 0 && r >= saldoRow - 20; r--) {
      const etiqueta = sinAcentos(String(data[r]?.[0] ?? '').trim().toLowerCase())
      if (!etiqueta) continue
      filaPorEtiqueta[etiqueta] = r
      if (etiqueta === 'stock') { stockRow = r; break }
    }
    if (stockRow < 0) continue
    const headerRow = stockRow - 1

    const prodRow = filaPorEtiqueta['produccion']
    const mermaRow = filaPorEtiqueta['merma']
    const inKindRow = filaPorEtiqueta['entrega in kind']
    const compraRow = filaPorEtiqueta['compra de crudo']
    const ventaRow = filaPorEtiqueta['venta']
    if (prodRow == null || mermaRow == null || inKindRow == null || ventaRow == null) continue

    const areas: StockAreaEvolucion[] = []
    for (const col of [1, 2] as const) {
      const nombre = String(data[headerRow]?.[col] ?? '').trim()
      if (!nombre) continue
      areas.push({
        area: nombre,
        stock_inicial_m3:    num(data[stockRow]?.[col]),
        produccion_m3:       num(data[prodRow]?.[col]),
        merma_m3:            num(data[mermaRow]?.[col]),
        entrega_in_kind_m3:  num(data[inKindRow]?.[col]),
        compra_crudo_m3:     compraRow != null ? num(data[compraRow]?.[col]) : undefined,
        venta_m3:            num(data[ventaRow]?.[col]),
        saldo_estimado_m3:   num(data[saldoRow]?.[col]),
      })
    }
    if (areas.length > 0) return areas
  }
  return []
}

function leerHoja(wb: ExcelJS.Workbook, nombre: string): any[][] | null {
  const ws = wb.getWorksheet(nombre)
  if (!ws) return null
  return worksheetToGrid(ws)
}

// ─── Ventanas de cotización (hoja "Precio estimado") ─────────────────────
// Cada área fija su Brent de referencia contra una ventana de cotización
// distinta: ET-LT-PQ toma las primeras 7 cotizaciones DESPUÉS del cierre de
// mes (hasta el período de entrega 2026-09; desde 2026-10 pasa a tomar el
// PROMEDIO DE TODO EL MES de entrega), PC-KK toma las 15 cotizaciones
// previas a la entrega (terminando el 15 del mes de entrega) hasta el
// período 2026-10; desde 2026-11 pasa también a tomar el PROMEDIO DE TODO
// EL MES de entrega, igual que ET-LT-PQ. La hoja repite la etiqueta de área
// en TODAS las filas de su ventana (no sólo en la primera) -- se agrupan
// las filas consecutivas con la misma etiqueta en una sola ventana, en vez
// de generar una ventana nueva por cada fila etiquetada. El cambio de regla
// no afecta este agrupamiento (siempre toma lo que la hoja etiquetó ese
// mes): solo cambia el texto descriptivo que se muestra junto al promedio.
function reglaVentanaPorPeriodo(periodo: string): Record<string, string> {
  return {
    'ET-LT-PQ': periodo >= '2026-10' ? 'Promedio del mes de entrega' : '7 primeras cotizaciones tras el cierre de mes',
    'PC-KK': periodo >= '2026-11' ? 'Promedio del mes de entrega' : '15 cotizaciones previas a la entrega',
  }
}

function parsearVentanasCotizacion(wb: ExcelJS.Workbook, periodo: string): { ventanas: VentanaCotizacion[]; serie: PuntoBrent[] } {
  const data = leerHoja(wb, 'Precio estimado')
  if (!data) return { ventanas: [], serie: [] }
  const reglaVentana = reglaVentanaPorPeriodo(periodo)

  // Se conservan también las filas con Brent vacío (ej. la cotización de
  // hoy, todavía "PENDIENTE") -- si se descartan de una, el agrupador nunca
  // se entera de que faltó un día dentro de la ventana, y el promedio queda
  // corto sin ningún aviso al pie del gráfico.
  //
  // Una misma fila puede tener etiqueta en LAS DOS columnas a la vez (p.ej.
  // en la primera quincena de octubre, C trae "PC-KK" -- su 2ª quincena -- y
  // D trae "ET-LT-PQ" -- ya dentro de su mes de entrega completo -- el mismo
  // día). Si se tratara como una sola etiqueta por fila (la de C ganándole a
  // la de D), esos días quedaban contados sólo para PC-KK y la ventana de
  // ET-LT-PQ perdía la primera mitad de su propio mes. Por eso `areas` es
  // una lista, no un valor único: cada columna con contenido se procesa
  // para su propia área, sin que una le gane a la otra.
  type Fila = { areas: string[]; fecha: Date; brent: number | null }
  const filas: Fila[] = []
  for (const row of data) {
    const fecha = row[4] // columna E
    if (!(fecha instanceof Date)) continue
    const brentRaw = row[5] // columna F
    const areaC = typeof row[2] === 'string' ? row[2].trim() : ''
    const areaD = typeof row[3] === 'string' ? row[3].trim() : ''
    filas.push({
      areas: [areaC, areaD].filter(Boolean),
      fecha, brent: typeof brentRaw === 'number' ? brentRaw : null,
    })
  }
  filas.sort((a, b) => a.fecha.getTime() - b.fecha.getTime())

  const ventanas: VentanaCotizacion[] = []
  for (const area of Object.keys(reglaVentana)) {
    // "Promedio del mes de entrega" no depende de que alguien haya tipeado
    // la etiqueta de área en cada fila -- el equipo comercial suele
    // completar C/D recién cuando cierra el mes, así que para esta regla se
    // toma directamente el calendario del período (todas las cotizaciones
    // de ese mes, etiquetadas o no). Antes, sin esto, un mes sin etiquetar
    // todavía mostraba la ventana vieja del mes anterior en vez de vacío o
    // de lo que sí está cargado.
    if (reglaVentana[area] === 'Promedio del mes de entrega') {
      const desde = `${periodo}-01`
      const [anio, mes] = periodo.split('-').map(Number)
      const hasta = new Date(anio, mes, 0).toISOString().slice(0, 10) // último día del mes
      const delMes = filas.filter(f => {
        const fechaStr = f.fecha.toISOString().slice(0, 10)
        return fechaStr >= desde && fechaStr <= hasta
      })
      const puntos = delMes.filter((p): p is Fila & { brent: number } => p.brent != null)
      if (puntos.length > 0) {
        const promedio = puntos.reduce((s, p) => s + p.brent, 0) / puntos.length
        ventanas.push({
          area, regla: reglaVentana[area],
          fecha_desde: puntos[0].fecha.toISOString().slice(0, 10),
          fecha_hasta: puntos[puntos.length - 1].fecha.toISOString().slice(0, 10),
          promedio,
          puntos: puntos.map(p => ({ fecha: p.fecha.toISOString().slice(0, 10), brent: p.brent })),
        })
      }
      continue
    }

    let i = 0
    while (i < filas.length) {
      if (!filas[i].areas.includes(area)) { i++; continue }
      let j = i
      while (j < filas.length && filas[j].areas.includes(area)) j++
      const grupo = filas.slice(i, j)
      const puntos = grupo.filter((p): p is Fila & { brent: number } => p.brent != null)
      const faltantes = grupo.filter(p => p.brent == null)
      if (puntos.length > 0) {
        const promedio = puntos.reduce((s, p) => s + p.brent, 0) / puntos.length
        const nota = faltantes.length > 0
          ? `Promedio con ${puntos.length} cotizaciones -- falta ${faltantes.map(f => f.fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })).join(', ')}`
          : undefined
        ventanas.push({
          area, regla: reglaVentana[area],
          fecha_desde: puntos[0].fecha.toISOString().slice(0, 10),
          fecha_hasta: puntos[puntos.length - 1].fecha.toISOString().slice(0, 10),
          promedio,
          ...(nota ? { nota } : {}),
          puntos: puntos.map(p => ({ fecha: p.fecha.toISOString().slice(0, 10), brent: p.brent })),
        })
      }
      i = j
    }
  }

  const serie = filas
    .filter((f): f is Fila & { brent: number } => f.brent != null)
    .map(f => ({ fecha: f.fecha.toISOString().slice(0, 10), brent: f.brent }))
  return { ventanas, serie }
}

// Evolución de los 4 crudos de referencia (hoja "Precio estimado", cols
// F:I, nombres en la fila 3) para los últimos 45 días desde la fecha
// actual real (no la del período del archivo) -- se recorta siempre a la
// ventana [hoy-45d, hoy], igual que pide el pedido original.
function parsearSerieCrudos45d(wb: ExcelJS.Workbook): PuntoCrudos[] {
  const data = leerHoja(wb, 'Precio estimado')
  if (!data) return []

  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const desde = new Date(hoy)
  desde.setDate(desde.getDate() - 45)

  const puntos: PuntoCrudos[] = []
  for (const row of data) {
    const fecha = row[4] // columna E
    if (!(fecha instanceof Date)) continue
    if (fecha < desde || fecha > hoy) continue
    puntos.push({
      fecha: fecha.toISOString().slice(0, 10),
      iceBrent: typeof row[5] === 'number' ? row[5] : null,
      medanito: typeof row[6] === 'number' ? row[6] : null,
      escalanteFobArg: typeof row[7] === 'number' ? row[7] : null,
      laBrentFuturesStrip: typeof row[8] === 'number' ? row[8] : null,
    })
  }
  puntos.sort((a, b) => a.fecha.localeCompare(b.fecha))
  return puntos
}

function leerHojaConFecha(wb: ExcelJS.Workbook): any[][] | null {
  let found: string | undefined
  wb.eachSheet((ws, _id) => {
    if (!found && /^\d{4}-\d{2}$/.test(ws.name)) found = ws.name
  })
  return found ? leerHoja(wb, found) : null
}

function encontrarPeriodo(wb: ExcelJS.Workbook, resumen: any[][]): string {
  let found: string | undefined
  wb.eachSheet((ws, _id) => {
    if (!found && /^\d{4}-\d{2}$/.test(ws.name)) found = ws.name
  })
  if (found) return found

  for (const row of resumen) {
    for (const cell of row) {
      if (cell instanceof Date) {
        const y = cell.getFullYear()
        const m = String(cell.getMonth() + 1).padStart(2, '0')
        return `${y}-${m}`
      }
    }
  }
  return ''
}

function formatearMes(periodo: string): string {
  if (!periodo) return ''
  const [y, m] = periodo.split('-')
  const meses = ['','Enero','Febrero','Marzo','Abril','Mayo','Junio',
                  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
  return `${meses[parseInt(m)]} ${y}`
}

// Convierte a número de forma segura -- una celda con error de fórmula de
// Excel (#REF!, #N/A, #DIV/0!) llega como string, y Number(esaCelda) da NaN.
// Sin esto, un solo error de fórmula en un mes contamina con NaN toda la
// cadena de sumas (ventas_MM, vol_producido, etc.) sin ningún aviso.
function num(v: any): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

function buscarFila(data: any[][], patron: string | RegExp, exacto = false): any[] | null {
  for (const row of data) {
    const celda = String(row[0] ?? row[1] ?? '')
    const match = patron instanceof RegExp
      ? patron.test(celda)
      : exacto ? celda === patron : celda.toLowerCase().includes(patron.toLowerCase())
    if (match) return row
  }
  return null
}

function buscarValor(data: any[][], patron: string, offset: number): number | null {
  for (const row of data) {
    for (let i = 0; i < row.length; i++) {
      const celda = String(row[i] ?? '')
      if (celda.toLowerCase().includes(patron.toLowerCase())) {
        const val = row[i + offset]
        if (typeof val === 'number') return val
        const n = Number(val)
        if (val != null && !isNaN(n)) return n
      }
    }
  }
  return null
}

function buscarCelda(data: any[][], row: number, col: number): any {
  return data[row]?.[col] ?? null
}
