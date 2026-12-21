import ExcelJS from 'exceljs'

// Maestro de "Indicador de impuestos" de SAP (código de 2-3 letras que
// combina IVA + percepción IIBB CABA + percepción IIBB provincial en una
// sola condición fiscal). Se exporta de la pantalla "Indicador impuestos"
// de SAP (ver captura: columnas Código / Significado / In.validez / Tipo
// impositivo).
export interface IndicadorImpuesto {
  codigo: string
  significado: string
  ivaPct: number
  cabaPct: number | null
  provincialPct: number | null
  vigenciaDesde: string | null // ISO
}

function aNumero(v: string): number {
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

// "Tipo impositivo" viene como "21.000%(MWS) / 4.000%(ZB1) / 1.500%(ZB7)"
// -- MWS es la condición de IVA, ZB1 la percepción IIBB CABA, ZB7 la
// percepción IIBB provincial (hoy sólo vista para Chubut, pero el código de
// condición es el mismo para cualquier provincia).
function parsearTipoImpositivo(v: string): { iva: number | null; caba: number | null; provincial: number | null } {
  let iva: number | null = null
  let caba: number | null = null
  let provincial: number | null = null
  const re = /([\d.,]+)\s*%\s*\(([A-Z0-9]+)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(v))) {
    const pct = aNumero(m[1])
    const cond = m[2].toUpperCase()
    if (cond === 'MWS') iva = pct
    else if (cond === 'ZB1') caba = pct
    else if (cond === 'ZB7') provincial = pct
  }
  return { iva, caba, provincial }
}

// Cuando no hay "Tipo impositivo" (filas viejas/sin vigencia cargada en
// SAP), se infiere de la descripción en "Significado", p. ej.
// "V - IVA 21%- IIBB CABA 0,1% - IIBB Chubut 2,5%" o "V - Exento de IVA".
function parsearSignificado(v: string): { iva: number | null; caba: number | null; provincial: number | null } {
  if (/exento/i.test(v)) return { iva: 0, caba: null, provincial: null }

  const ivaM = /IVA\s*([\d.,]+)\s*%/i.exec(v)
  const cabaM = /CABA\s*([\d.,]+)\s*%/i.exec(v)
  const provM = /CHUBUT\s*([\d.,]+)\s*%/i.exec(v)

  return {
    iva: ivaM ? aNumero(ivaM[1]) : null,
    caba: cabaM ? aNumero(cabaM[1]) : null,
    provincial: provM ? aNumero(provM[1]) : null,
  }
}

function fechaAIso(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim()
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s)
  if (!m) return null
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

export async function parsearIndicadoresExcel(buffer: ArrayBuffer): Promise<IndicadorImpuesto[]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)

  const ws = wb.worksheets[0]
  if (!ws) throw new Error('El Excel no tiene ninguna hoja.')

  const headerRow = ws.getRow(1).values as ExcelJS.CellValue[]
  const headers = headerRow.map(v => String(v ?? '').trim())
  const colDe = (patrones: RegExp[]): number => {
    for (const re of patrones) {
      const i = headers.findIndex(h => re.test(h))
      if (i >= 0) return i
    }
    return -1
  }

  const colCodigo = colDe([/^C[oó]digo$/i])
  const colSignificado = colDe([/Significado/i])
  const colVigencia = colDe([/In\.?\s*valid/i, /vigencia/i])
  const colTipoImpositivo = colDe([/Tipo\s*impositivo/i])
  if (colCodigo < 0 || colSignificado < 0) {
    throw new Error('No se encontraron las columnas "Código" y "Significado" en el Excel.')
  }

  const indicadores: IndicadorImpuesto[] = []
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= 1) return // encabezado
    const codigo = String(row.getCell(colCodigo).value ?? '').trim()
    const significado = String(row.getCell(colSignificado).value ?? '').trim()
    if (!codigo) return

    const tipoImpositivo = colTipoImpositivo >= 0 ? String(row.getCell(colTipoImpositivo).value ?? '').trim() : ''
    const vigenciaDesde = colVigencia >= 0 ? fechaAIso(row.getCell(colVigencia).value) : null

    const desdeTipo = tipoImpositivo ? parsearTipoImpositivo(tipoImpositivo) : { iva: null, caba: null, provincial: null }
    const desdeSignificado = parsearSignificado(significado)

    const iva = desdeTipo.iva ?? desdeSignificado.iva ?? 0
    const caba = desdeTipo.caba ?? desdeSignificado.caba
    const provincial = desdeTipo.provincial ?? desdeSignificado.provincial

    indicadores.push({ codigo, significado, ivaPct: iva, cabaPct: caba, provincialPct: provincial, vigenciaDesde })
  })

  if (indicadores.length === 0) {
    throw new Error('No se encontraron filas con código en el Excel.')
  }
  return indicadores
}
