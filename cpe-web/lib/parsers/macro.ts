import ExcelJS from 'exceljs'

export interface DatosMacro {
  source: 'hh' | 'brent'
  points: Array<{ label: string; price: number }>
  periodo: string
}

const MES_EN: Record<string, string> = {
  JAN:'Ene', FEB:'Feb', MAR:'Mar', APR:'Abr', MAY:'May', JUN:'Jun',
  JUL:'Jul', AUG:'Ago', SEP:'Sep', OCT:'Oct', NOV:'Nov', DEC:'Dic',
  JANUARY:'Ene', FEBRUARY:'Feb', MARCH:'Mar', APRIL:'Abr',
  JUNE:'Jun', JULY:'Jul', AUGUST:'Ago',
  SEPTEMBER:'Sep', OCTOBER:'Oct', NOVEMBER:'Nov', DECEMBER:'Dic',
}
const MES_ES: Record<string, string> = {
  ENE:'Ene', FEB:'Feb', MAR:'Mar', ABR:'Abr', MAY:'May', JUN:'Jun',
  JUL:'Jul', AGO:'Ago', SEP:'Sep', OCT:'Oct', NOV:'Nov', DIC:'Dic',
}

export function toLabel(raw: unknown): string | null {
  const s = String(raw ?? '').trim().toUpperCase()
    .replace(/\s+NG\s*$/, '').replace(/\s*\([^)]*\)/, '').trim()
  if (!s) return null
  const c = s.match(/^([A-Z]{3})(\d{2})$/)
  if (c) { const a = MES_EN[c[1]] ?? MES_ES[c[1]]; return a ? `${a}-${c[2]}` : null }
  const l = s.match(/^([A-Z]+)\s+(\d{4})$/)
  if (l) { const a = MES_EN[l[1]] ?? MES_ES[l[1]]; return a ? `${a}-${l[2].slice(-2)}` : null }
  // ICE Brent format: "AUG 26" (3-letter month + space + 2-digit year)
  const s2 = s.match(/^([A-Z]{3})\s+(\d{2})$/)
  if (s2) { const a = MES_EN[s2[1]] ?? MES_ES[s2[1]]; return a ? `${a}-${s2[2]}` : null }
  const f = s.match(/^([A-Z]{3})-(\d{2})$/)
  if (f) { const a = MES_EN[f[1]] ?? MES_ES[f[1]]; return a ? `${a}-${f[2]}` : null }
  return null
}

function splitLine(line: string): string[] {
  return line.includes('\t')
    ? line.split('\t').map(c => c.trim())
    : line.split(/\s{2,}/).map(c => c.trim()).filter(Boolean)
}

// Contract codes like NGN26, NGQ26, BRN26, CON26, etc.
function isContractCode(s: string): boolean {
  return /^[A-Z]{2,5}[A-Z]\d{2}$/.test(s.trim().toUpperCase())
}

// ── CME / ICE multi-line format ───────────────────────────────────────────────
// When copying from either website each cell can land on its own line --
// OR (pegado desde una tabla HTML con el navegador) el botón "Opt" queda en
// su propia línea pero el resto de la fila (Last, Change, Prior Settle,
// Open, High, Low, Volume) llega JUNTO en una sola línea separada por
// tabs, ya que esas celdas no tienen marcado propio como el botón de Opt.
//
// CME Henry Hub, una celda por línea:
//   JUL 2026        [+0] month label
//   NGN26           [+1] contract code  ← detection trigger
//   Opt             [+2] options link
//   3.166           [+3] Last
//   -0.013 (-0.41%) [+4] Change
//   3.179           [+5] Prior Settle   ← HH target
//
// CME Henry Hub, fila pegada junta (lo más común al copiar desde Chrome):
//   JAN 2027                                            [+0] month label
//   NGF27                                                [+1] contract code
//   [opt](https://www.cmegroup.com/...)                  [+2] options link
//   3.909\t+0.057 (+1.48%)\t3.852\t3.880\t4.032\t3.866\t114,396   [+3] Last/Change/Prior Settle/Open/High/Low/Vol
//
// ICE Brent structure (una celda por línea, sin botón de Opt):
//   AUG 26          [+0] month label  (also matches "Aug26" or "AUG 2026")
//   BRNQ26          [+1] contract code ← detection trigger
//   66.29           [+2] Last          ← Brent target (no Opt link)
//   -0.76           [+3] Change
//   …
//
// Detection: month label on its own line + next line is a contract code.
const HH_ROW_COL = { last: 0, change: 1, priorSettle: 2, open: 3, high: 4, low: 5, volume: 6 }

function esLineaDeOpt(line: string): boolean {
  return /^\[?opt\]?/i.test(line) || line.startsWith('[') || /^https?:\/\//i.test(line)
}

function parseCMEMultiLine(
  lines: string[],
  source: 'hh' | 'brent',
): Array<{ label: string; price: number }> {
  const points: Array<{ label: string; price: number }> = []

  for (let i = 0; i < lines.length - 2; i++) {
    const label = toLabel(lines[i])
    if (!label) continue
    if (!isContractCode(lines[i + 1] ?? '')) continue

    // Primero: ¿hay una línea con toda la fila pegada junta (con tabs)?
    // Se busca en las 2-3 líneas siguientes al código de contrato, salteando
    // la línea del botón "Opt" (que puede traer dígitos en la URL).
    let price = 0
    for (let k = i + 2; k < Math.min(i + 5, lines.length); k++) {
      const line = lines[k] ?? ''
      if (!line || esLineaDeOpt(line) || isContractCode(line)) continue
      if (!line.includes('\t')) break // es formato "una celda por línea" -- cortar y usar el fallback de abajo
      const cols = line.split('\t').map(c => c.trim())
      const idx = source === 'hh' ? HH_ROW_COL.priorSettle : HH_ROW_COL.last
      const raw = String(cols[idx] ?? '').replace(/,/g, '.')
      const v = parseFloat(raw)
      if (!isNaN(v) && v > 0) price = v
      break
    }

    // Fallback: formato "una celda por línea" (offset fijo desde el label)
    if (price === 0) {
      const candidates = source === 'hh' ? [5, 3] : [2, 3]
      for (const offset of candidates) {
        const raw = String(lines[i + offset] ?? '').replace(/,/g, '.')
        const v = parseFloat(raw)
        if (!isNaN(v) && v > 0) { price = v; break }
      }
    }
    if (price > 0) points.push({ label, price })
  }
  return points
}

function detectPriceCol(cols: string[], source: 'hh' | 'brent'): number {
  const u = cols.map(c => c.toUpperCase())
  if (source === 'hh') {
    const i = u.findIndex(c => c.includes('PRIOR') || (c.includes('SETTLE') && !c.includes('OPEN')))
    if (i >= 0) return i
  } else {
    const i = u.findIndex(c => c === 'LAST' || c.startsWith('LAST '))
    if (i >= 0) return i
  }
  return -1
}

// ── Tab/space-separated format (one row per line) ─────────────────────────────
function parseTSV(
  lines: string[],
  source: 'hh' | 'brent',
): Array<{ label: string; price: number }> {
  const points: Array<{ label: string; price: number }> = []
  let priceColIdx = -1
  let dataStart = 0

  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const cols = splitLine(lines[i])
    const found = detectPriceCol(cols, source)
    if (found >= 0) { priceColIdx = found; dataStart = i + 1; break }
    if (toLabel(cols[0]) && cols.length > 1) {
      dataStart = i
      priceColIdx = source === 'brent' ? 1 : (cols.length >= 8 ? 7 : 1)
      break
    }
  }
  if (priceColIdx < 0) priceColIdx = 1

  for (let i = dataStart; i < lines.length; i++) {
    const cols = splitLine(lines[i])
    if (cols.length < 2) continue
    const label = toLabel(cols[0])
    if (!label) continue
    const raw = String(cols[priceColIdx] ?? '').replace(/,/g, '.')
    const price = parseFloat(raw)
    if (isNaN(price) || price <= 0) continue
    points.push({ label, price })
  }
  return points
}

// ── Public: parse pasted text ─────────────────────────────────────────────────
export function parsearTextoMacro(text: string, source: 'hh' | 'brent'): DatosMacro {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (!lines.length) throw new Error('No hay texto para procesar')

  // 1. Try CME/ICE multi-line (one cell per line) format
  const ml = parseCMEMultiLine(lines, source)
  if (ml.length > 0) return { source, points: ml, periodo: ml[0].label }

  // 2. Try TSV / space-separated (standard table copy)
  const tsv = parseTSV(lines, source)
  if (tsv.length > 0) return { source, points: tsv, periodo: tsv[0].label }

  const hint = source === 'hh'
    ? 'Copiá desde la tabla de quotes de CME, incluyendo las filas con los meses (JUL 2026, etc.).'
    : 'Copiá desde la tabla de ICE. Asegurate de incluir las filas con el mes (Aug26, etc.).'
  throw new Error(`No se encontraron precios. ${hint}`)
}

// ---------------------------------------------------------------------------
// ExcelJS cell value → plain string (for column headers)
// ---------------------------------------------------------------------------
function cellStr(raw: ExcelJS.CellValue): string {
  if (raw === null || raw === undefined) return ''
  if (typeof raw === 'number' || typeof raw === 'string' || typeof raw === 'boolean') return String(raw)
  if (raw instanceof Date) return raw.toISOString()
  if (typeof raw === 'object' && 'result' in (raw as object)) {
    return cellStr((raw as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue)
  }
  if (typeof raw === 'object' && 'richText' in (raw as object)) {
    return (raw as ExcelJS.CellRichTextValue).richText.map(r => r.text).join('')
  }
  if (typeof raw === 'object' && 'text' in (raw as object)) {
    return (raw as ExcelJS.CellHyperlinkValue).text
  }
  return String(raw)
}

// ── Public: parse Excel file (alternative) ───────────────────────────────────
export async function parsearExcelMacro(buffer: ArrayBuffer, source: 'hh' | 'brent'): Promise<DatosMacro> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as any)

  if (!wb.worksheets.length) throw new Error('Archivo Excel vacío')
  const ws = wb.worksheets[0]

  // Build a simple 0-indexed rows array (each row is an array of cell values as strings)
  const rows: string[][] = []
  ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const r: string[] = []
    const vals = row.values as ExcelJS.CellValue[]
    const lastCol = vals.length - 1
    for (let c = 1; c <= lastCol; c++) {
      r.push(cellStr(vals[c] ?? null))
    }
    while (rows.length < rowNumber - 1) rows.push([])
    rows[rowNumber - 1] = r
  })

  let dataStart = 0
  let priceColIdx = 1

  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const row = rows[i]
    if (!row?.length) continue
    const found = detectPriceCol(row, source)
    if (found >= 0) { priceColIdx = found; dataStart = i + 1; break }
    if (toLabel(row[0])) { dataStart = i; break }
  }

  const points: Array<{ label: string; price: number }> = []
  for (let i = dataStart; i < rows.length; i++) {
    const row = rows[i]
    if (!row?.length) continue
    const label = toLabel(row[0])
    if (!label) continue
    const raw = String(row[priceColIdx] ?? '').replace(/,/g, '.')
    const price = parseFloat(raw)
    if (isNaN(price) || price <= 0) continue
    points.push({ label, price })
  }

  if (!points.length) throw new Error('No se encontraron precios en el archivo.')
  return { source, points, periodo: points[0].label }
}
