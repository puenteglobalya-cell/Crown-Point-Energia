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
// When copying from either website each cell lands on its own line.
//
// CME Henry Hub structure:
//   JUL 2026        [+0] month label
//   NGN26           [+1] contract code  ← detection trigger
//   Opt             [+2] options link
//   3.166           [+3] Last
//   -0.013 (-0.41%) [+4] Change
//   3.179           [+5] Prior Settle   ← HH target
//
// ICE Brent structure:
//   AUG 26          [+0] month label  (also matches "Aug26" or "AUG 2026")
//   BRNQ26          [+1] contract code ← detection trigger
//   66.29           [+2] Last          ← Brent target (no Opt link)
//   -0.76           [+3] Change
//   …
//
// Detection: month label on its own line + next line is a contract code.
//
// CME's current copy layout (Dec-2026) puts the quote cells on ONE
// tab-separated line instead of one per line:
//   JAN 2027
//   NGF27
//   opt
//   3.875 <TAB> -0.096 (-2.42%) <TAB> 3.971 <TAB> 3.906 <TAB> … <TAB> 34,295
//   06:07:55 CT
//   14 Dec 2026
// Fixed line offsets then read Last (3.875) or the date ("14 Dec 2026" → 14).
// So we flatten every cell between this contract and the next one, in order,
// and pick by cell position: Last, Change, Prior Settle, Open, High, Low, Vol.
// Untraded months show "-" in Last/Change, which keeps the positions intact.
const PRICE_RE = /^-?\d+(?:[.,]\d+)?$/
const isQuoteCell = (c: string) => c === '-' || PRICE_RE.test(c) || /^UNCH\b/i.test(c)

function parsePrice(cell: string | undefined): number {
  if (!cell || !PRICE_RE.test(cell)) return 0
  const v = parseFloat(cell.replace(',', '.'))
  return isNaN(v) || v <= 0 ? 0 : v
}

function parseCMEMultiLine(
  lines: string[],
  source: 'hh' | 'brent',
): Array<{ label: string; price: number }> {
  const points: Array<{ label: string; price: number }> = []
  const isBlockStart = (k: number) =>
    !!toLabel(lines[k]) && isContractCode(lines[k + 1] ?? '')

  for (let i = 0; i < lines.length - 2; i++) {
    const label = toLabel(lines[i])
    if (!label) continue
    if (!isContractCode(lines[i + 1] ?? '')) continue

    // Collect the cells of this contract (up to the next contract block)
    const cells: string[] = []
    for (let j = i + 2; j < lines.length && j < i + 20 && !isBlockStart(j); j++) {
      for (const c of lines[j].split('\t')) {
        const t = c.trim()
        if (t && !/^opt$/i.test(t)) cells.push(t)
      }
    }
    const start = cells.findIndex(isQuoteCell)
    if (start < 0) continue

    // HH → Prior Settle (3rd cell), falling back to Last.
    // Brent → Last (1st cell), falling back to the next cell (previous behaviour).
    const order = source === 'hh' ? [start + 2, start] : [start, start + 1]
    let price = 0
    for (const k of order) { price = parsePrice(cells[k]); if (price > 0) break }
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
