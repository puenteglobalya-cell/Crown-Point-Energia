import type { DatosComercial, AreaPrecio } from '@/lib/parsers/comercial'

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fmtNum(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return ''
  if (Math.abs(v - Math.round(v)) < 1e-6) {
    return Math.round(v).toLocaleString('es-AR')
  }
  return v.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}

// A diferencia de fmtNum, siempre muestra la misma cantidad de decimales
// (fmtNum oculta los decimales en valores enteros, lo que en una tabla con
// una columna mixta de enteros y no-enteros -- como Brent/Ajuste/Precio
// de la comparación YPF -- se ve inconsistente: "2" al lado de "-2,50").
function fmtFijo(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return ''
  return v.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}

function fmtUsd(v: number | null | undefined, unit: 'K' | 'MM' | '' = 'K', dec = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  if (unit === 'K') return `US$ ${fmtNum(v / 1000, dec)}K`
  if (unit === 'MM') return `US$ ${fmtNum(v / 1e6, 2)}MM`
  return `US$ ${fmtNum(v, dec)}`
}

function fmtDate(d: Date | null): string {
  if (!d) return ''
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  return `${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`
}

// Lista de meses del período -- antes era una constante fija de 10 meses
// (ene-oct 2026), lo que no dejaba agregar un mes nuevo (p.ej. noviembre)
// sin tocar código. Ahora se completa dinámicamente al entrar a
// generarReporteComercialHTML() con los meses reales que trajo el Excel
// (d.serieBrent.meses), así que crece solo cuando el Excel trae más columnas.
let MESES10: string[] = []

type TabEntry = { key: string; label: string; icon: string; html: string; chartJs: string | null }

function buildQuartersTable(precios: (number | null)[]): string {
  const chunks: { vals: number[]; idxs: number[] }[] = []
  for (let i = 0; i < precios.length; i += 3) {
    const slice = precios.slice(i, i + 3)
    const idxs: number[] = []
    const vals: number[] = []
    slice.forEach((v, k) => { if (v !== null) { vals.push(v); idxs.push(i + k) } })
    if (vals.length) chunks.push({ vals, idxs })
  }
  let prevAvg: number | null = null
  let rows = ''
  chunks.forEach((c, qi) => {
    const avg = c.vals.reduce((a, b) => a + b, 0) / c.vals.length
    const mlabels = c.idxs.map(i => MESES10[i]).join(', ')
    const isLast = qi === chunks.length - 1
    const partial = c.vals.length < 3 ? ' (parcial)' : ''
    let deltaCell = '—'
    if (prevAvg !== null) {
      const d = ((avg - prevAvg) / prevAvg) * 100
      deltaCell = `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${fmtNum(d)}%</span>`
    }
    rows += `<tr${isLast ? ' style="background:var(--bg-accent)"' : ''}><td${isLast ? ' class="b"' : ''}>Q${qi + 1} 2026${partial}</td><td class="r${isLast ? ' b' : ''}">${fmtNum(avg)}</td><td class="mu">${mlabels}</td><td class="r">${deltaCell}</td></tr>`
    prevAvg = avg
  })
  return rows
}

const PRODUCTO_COLOR: Record<string, string> = { 'Petróleo': '#1A2B4C', 'Agua': '#4E7EC4', 'Servicios': '#A37F2C' }

const esNuevaActividad = (nombre: string) => /agua|cgc|pilgrim/i.test(nombre)

function buildResumen(d: DatosComercial): { html: string; chartJs: string } {
  const rowsHtml = d.gestiones.map(g => {
    const e27Cell = g.efecto2027 ? fmtUsd(g.efecto2027) : '<span class="mu">—</span>'
    const badgeNueva = esNuevaActividad(g.nombre)
      ? ' <span style="background:var(--bg-success);color:var(--text-success);font-size:9px;padding:1px 6px;border-radius:3px;font-weight:600">NUEVA ACTIVIDAD</span>'
      : ''
    return `<tr data-yac="${esc(g.yacimiento)}" data-prod="${esc(g.producto)}" data-total="${g.total}"><td><a href="#" onclick="goTo('${g.tabKey}');return false" style="color:var(--text-accent);font-weight:500;text-decoration:none">${esc(g.nombre)} <i class="ti ti-arrow-up-right" style="font-size:10px"></i></a>${badgeNueva}</td><td class="mu">${esc(g.yacimiento)}</td><td class="mu">${esc(g.producto)}</td><td class="r">${fmtUsd(g.efecto2026)}</td><td class="r">${e27Cell}</td><td class="r b">${fmtUsd(g.total)}</td></tr>`
  }).join('')

  const ranked = [...d.gestiones].sort((a, b) => b.total - a.total)
  const top = ranked[0]
  const nuevas = d.gestiones.filter(g => esNuevaActividad(g.nombre))
  const narrativa = `Este año el área Comercial llevó adelante <strong>${d.gestiones.length} gestiones</strong>: renegoció contratos, cerró nuevos acuerdos de venta y buscó ahorros en la operación.<br><br>` +
    `En conjunto, representan un beneficio de <strong>${fmtUsd(d.impactoTotal, 'MM')}</strong> para la compañía — <strong>${fmtUsd(d.impacto2026, 'MM')}</strong> ya ganados este año y <strong>${fmtUsd(d.impacto2027, 'MM')}</strong> más que se esperan el año que viene.<br><br>` +
    `La gestión que más valor generó fue <strong>"${esc(top?.nombre ?? '')}"</strong>, con un beneficio de ${fmtUsd(top?.total ?? 0, 'K', 1)}.` +
    (nuevas.length ? `<br><br>De estas, ${nuevas.map(g => `<strong>"${esc(g.nombre)}"</strong>`).join(' y ')} ${nuevas.length > 1 ? 'son negocios nuevos' : 'es un negocio nuevo'} para la compañía, no renegociaciones de contratos existentes.` : '')

  const html = `
<p class="intro intro-narrativa">${narrativa}</p>
<div class="grid4" style="margin-bottom:16px">
  <div class="card-l"><div class="lbl">Impacto 2026</div><div class="big" style="font-size:26px">${fmtUsd(d.impacto2026, 'MM')}</div></div>
  <div class="card-l"><div class="lbl">Impacto 2027 (proyectado)</div><div class="big" style="font-size:26px">${fmtUsd(d.impacto2027, 'MM')}</div></div>
  <div class="card"><div class="lbl">Iniciativas</div><div class="big" style="font-size:26px">${d.gestiones.length}</div></div>
  <div style="background:linear-gradient(135deg,#0F1E38,#1A2B4C);border-radius:12px;padding:14px 16px;color:white"><div class="lbl" style="color:rgba(255,255,255,.6)">Total consolidado</div><div class="big" style="font-size:26px;color:white">${fmtUsd(d.impactoTotal, 'MM')}</div></div>
</div>
<div class="st">Impacto por iniciativa — de mayor a menor</div>
<div class="card" style="padding:16px;margin-bottom:12px">
  <div style="position:relative;height:${Math.max(220, ranked.length * 38)}px"><canvas id="chart-resumen-rank"></canvas></div>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">Clic en una barra para ver el detalle de esa iniciativa.</div>
</div>
<div class="st">Detalle por iniciativa</div>
<div class="card" style="padding:16px;margin-bottom:12px;overflow-x:auto">
  <table id="tbl-gestiones"><tr>
    <th>Gestión <span class="mu" style="font-weight:400;text-transform:none;letter-spacing:0">(clic en el nombre para ver detalle)</span></th>
    <th style="cursor:pointer" onclick="sortGestiones('yac')">Yacimiento <i class="ti ti-arrows-sort" style="font-size:11px"></i></th>
    <th style="cursor:pointer" onclick="sortGestiones('prod')">Producto <i class="ti ti-arrows-sort" style="font-size:11px"></i></th>
    <th class="r">Efecto 2026</th><th class="r">Efecto 2027</th>
    <th class="r" style="cursor:pointer" onclick="sortGestiones('total')">Total <i class="ti ti-arrows-sort" style="font-size:11px"></i></th>
  </tr>
  <tbody id="tbl-gestiones-body">
  ${rowsHtml}
  </tbody>
  <tr style="background:var(--navy);color:white"><td class="b" style="color:white">TOTAL</td><td colspan="2"></td><td class="r b" style="color:white">${fmtUsd(d.impacto2026, 'MM')}</td><td class="r b" style="color:white">${fmtUsd(d.impacto2027, 'MM')}</td><td class="r b" style="color:white">${fmtUsd(d.impactoTotal, 'MM')}</td></tr>
  </table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">Clic en "Yacimiento", "Producto" o "Total" para ordenar la tabla.</div>
</div>
${(d.notaRevision1 || d.notaRevision2) ? `<div class="card" style="padding:14px;font-size:12px;color:var(--text-secondary);line-height:1.6">
  <strong style="color:var(--text-primary)">${esc(d.notaRevision1)}</strong><br>${esc(d.notaRevision2)}
</div>` : ''}`

  const chartJs = `
new Chart(document.getElementById('chart-resumen-rank'),{
  type:'bar',
  data:{labels:${JSON.stringify(ranked.map(g => g.nombre))},datasets:[{
    data:${JSON.stringify(ranked.map(g => g.total))},
    backgroundColor:${JSON.stringify(ranked.map(g => PRODUCTO_COLOR[g.producto] ?? '#1A2B4C'))},
    borderRadius:4,
  }]},
  options:{
    indexAxis:'y',
    responsive:true,maintainAspectRatio:false,
    plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>'US$ '+Math.round(c.raw).toLocaleString('es-AR')}}},
    scales:{x:{ticks:{callback:v=>'$'+(v/1000)+'K',font:{size:13}}},y:{ticks:{font:{size:14}}}},
    onClick:(evt,els)=>{ if(els.length){ const i=els[0].index; goTo(${JSON.stringify(ranked.map(g => g.tabKey))}[i]); } },
    onHover:(evt,els)=>{ evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; }
  }
});`
  return { html, chartJs }
}

function buildBrent(d: DatosComercial): { html: string; chartJs: string } {
  const s = d.serieBrent
  const rowsFor = (serie: (number | null)[], color: string, label: string) =>
    `<tr><td style="color:${color};font-weight:800">${label}</td>${serie.map(v => `<td class="r" style="font-weight:600">${v !== null ? fmtNum(v) : '—'}</td>`).join('')}</tr>`
  const header = s.meses.map(m => `<th class="r">${m}</th>`).join('')
  const rango = s.meses.length ? `${s.meses[0]} – ${s.meses[s.meses.length - 1]}` : ''
  const html = `
<p class="intro">Evolución mensual de precios de referencia y precio neto por área, ${rango}.</p>
<div class="card" style="padding:16px;margin-bottom:12px">
  <div style="position:relative;height:260px"><canvas id="chart-brentfull"></canvas></div>
</div>
<div class="card" style="padding:16px;margin-bottom:12px;overflow-x:auto">
  <table><tr><th></th>${header}</tr>
  ${rowsFor(s.iceBrent, '#B33B2E', 'ICE Brent')}
  ${rowsFor(s.etLtPq, '#2C7A5B', 'ET/LT-PQ')}
  ${rowsFor(s.pcKk, '#1A2B4C', 'PC-KK')}
  ${rowsFor(s.chPpc, '#A37F2C', 'CH/PPC')}
  ${rowsFor(s.rclv, '#4E7EC4', 'RCLV (*)')}
  </table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">(*) RCLV finalizó operaciones en agosto 2026.</div>
</div>`
  const chartJs = `
new Chart(document.getElementById('chart-brentfull'),{
  type:'line',
  data:{labels:${JSON.stringify(s.meses)},datasets:[
    {label:'ICE Brent',data:${JSON.stringify(s.iceBrent)},borderColor:'#B33B2E',borderWidth:2.5,pointRadius:3,tension:.3},
    {label:'ET/LT-PQ',data:${JSON.stringify(s.etLtPq)},borderColor:'#5C8700',borderWidth:2.5,pointRadius:3,tension:.3},
    {label:'PC-KK',data:${JSON.stringify(s.pcKk)},borderColor:'#1A2B4C',borderWidth:2.5,pointRadius:3,tension:.3},
    {label:'CH/PPC',data:${JSON.stringify(s.chPpc)},borderColor:'#A37F2C',borderWidth:2.5,pointRadius:3,tension:.3},
    {label:'RCLV',data:${JSON.stringify(s.rclv)},borderColor:'#4E7EC4',borderWidth:2.5,pointRadius:3,tension:.3,spanGaps:false},
  ]},
  options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{position:'bottom',labels:{boxWidth:14,font:{size:13}}}},scales:{y:{ticks:{callback:v=>'$'+v}}}}
});`
  return { html, chartJs }
}

// Promedio por trimestre (grupos fijos de 3 meses sobre los 10 meses
// enero-octubre) de una serie de precios -- usado para pivotear la tabla
// de Precios por Área: mismos cortes de trimestre para todas las columnas,
// cada columna promedia solo los meses en que tiene datos.
function quarterAverages(precios: (number | null)[]): { avg: number | null; meses: string; partial: boolean }[] {
  const out: { avg: number | null; meses: string; partial: boolean }[] = []
  for (let i = 0; i < MESES10.length; i += 3) {
    const slice = precios.slice(i, i + 3)
    const idxs: number[] = []
    const vals: number[] = []
    slice.forEach((v, k) => { if (v !== null) { vals.push(v); idxs.push(i + k) } })
    const mesesTotal = Math.min(3, MESES10.length - i)
    out.push({
      avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
      meses: idxs.map(idx => MESES10[idx]).join(', '),
      partial: vals.length > 0 && vals.length < mesesTotal,
    })
  }
  return out
}

function buildAreas(d: DatosComercial): { html: string; chartJs: string } {
  const colors: Record<string, string> = { 'ET/LT-PQ': '#5C8700', 'PC-KK': '#1A2B4C', RCLV: '#4E7EC4', 'CH/PPCO': '#A37F2C' }
  const chartDatasets: { area: string; precios: (number | null)[]; color: string }[] = []

  type Columna = { label: string; precios: (number | null)[]; formula: string; nota?: string }
  const petroleoCols: Columna[] = []

  for (const area of d.areas as AreaPrecio[]) {
    const petro = area.productos[0]
    chartDatasets.push({ area: area.area, precios: petro.precios, color: colors[area.area] ?? '#1A2B4C' })
    const label = area.area === 'RCLV' ? `${area.area} (*)` : area.area
    petroleoCols.push({ label, precios: petro.precios, formula: petro.formula })
  }

  function tablaPivot(cols: Columna[]): string {
    const quarterLabels = ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026']
    const colQuarters = cols.map(c => quarterAverages(c.precios))
    const mesesPorFila = quarterAverages(cols[0]?.precios ?? []).map(q => q.meses)
    let rows = ''
    for (let qi = 0; qi < quarterLabels.length; qi++) {
      const anyData = colQuarters.some(cq => cq[qi]?.avg !== null)
      if (!anyData) continue
      const isLast = qi === quarterLabels.length - 1
      const cells = colQuarters.map(cq => {
        const q = cq[qi]
        if (!q || q.avg === null) return `<td class="r mu">—</td>`
        return `<td class="r${isLast ? ' b' : ''}">${fmtNum(q.avg)}${q.partial ? ' <span class="mu" style="font-size:11px">(parcial)</span>' : ''}</td>`
      }).join('')
      rows += `<tr${isLast ? ' style="background:var(--bg-accent)"' : ''}><td${isLast ? ' class="b"' : ''}>${quarterLabels[qi]}</td>${cells}</tr>`
    }
    const header = cols.map(c => `<th class="r">${esc(c.label)}</th>`).join('')
    const mesesFootnote = mesesPorFila.filter(Boolean).map((m, i) => `${quarterLabels[i]}: ${m}`).join(' · ')
    const formulas = cols.map(c => `<div style="margin-bottom:6px"><strong>${esc(c.label)}</strong>: ${esc(c.formula)}${c.nota ? ` — ${esc(c.nota)}` : ''}</div>`).join('')
    return `
<div class="card" style="padding:16px;margin-bottom:8px;overflow-x:auto">
  <table><tr><th>Período</th>${header}</tr>${rows}</table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">${esc(mesesFootnote)}</div>
</div>
<div class="mono" style="margin-bottom:16px">${formulas}</div>`
  }

  const rangoAreas = MESES10.length ? `${MESES10[0]} – ${MESES10[MESES10.length - 1]}` : ''
  const html = `
<p class="intro">Precio neto por yacimiento, ${rangoAreas} (RCLV solo hasta agosto).</p>
<div class="card" style="padding:16px;margin-bottom:16px">
  <div style="position:relative;height:240px"><canvas id="chart-areas"></canvas></div>
</div>
<div class="st">Petróleo — precio promedio por trimestre y yacimiento</div>
${tablaPivot(petroleoCols)}
<div style="font-size:11px;color:var(--text-muted);margin-top:-8px;margin-bottom:12px">(*) RCLV finalizó operaciones en agosto 2026.</div>`
  const chartJs = `
new Chart(document.getElementById('chart-areas'),{
  type:'line',
  data:{labels:${JSON.stringify(MESES10)},datasets:[
    ${chartDatasets.map(c => `{label:${JSON.stringify(c.area)},data:${JSON.stringify(c.precios)},borderColor:${JSON.stringify(c.color)},borderWidth:2.5,pointRadius:3,tension:.3,spanGaps:false}`).join(',\n    ')}
  ]},
  options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{position:'bottom',labels:{boxWidth:14,font:{size:13}}}}}
});`
  return { html, chartJs }
}

function buildDifET(d: DatosComercial): string {
  const colors = ['var(--fill-danger)', 'var(--fill-warning)', 'var(--fill-warning)', 'var(--fill-success)', 'var(--fill-success)', 'var(--fill-warning)', 'var(--fill-warning)', 'var(--fill-warning)', 'var(--fill-warning)']
  const notas = [
    'Diferencial Escalante de calidad. Precio ligado al descuento histórico de la corriente.',
    'Primera renegociación. Descuento fijo independiente de la calidad Escalante.',
    'Se mantiene el descuento fijo durante el segundo trimestre.',
    'Se invierte la ecuación: Crown Point cobra premio sobre Brent por primera vez.',
    'Premio sostenido para el resto del trimestre (contrato Trafigura firmado 29/05/2026).',
    'Se pasa a descuento fijo por nueva banda de precio tras el vencimiento del premio de ago-sep.',
    'Se mantiene el ajuste de octubre.',
    'Valor de referencia preliminar — fórmula: (ICE Brent FL − Dif. Escalante + 2) × (1−DDEE)/0,964. Variará según la cotización ICE Brent de diciembre.',
    'Valor de referencia preliminar para enero 2027 — variará según la cotización ICE Brent y el diferencial Escalante vigentes en ese momento.',
  ]
  const items = d.diferencialET.map((item, i) => {
    let valHtml: string, valStyle: string
    if (item.esReferencia) {
      valHtml = `${esc(item.valor)} us$/bbl <span style="background:#fff3cd;color:#856404;font-size:9px;padding:1px 6px;border-radius:3px;font-weight:600;margin-left:4px">REFERENCIA</span>`
      valStyle = 'color:var(--text-warning);font-weight:600'
    } else {
      const n = item.valor as number
      const cls = n >= 0 ? 'pos b' : 'neg'
      valHtml = `<span class="${cls}">${n >= 0 ? '+' : ''}${fmtNum(n)} us$/bbl</span>`
      valStyle = ''
    }
    const mb = i === d.diferencialET.length - 1 ? ' style="margin-bottom:16px"' : ''
    const nota = notas[i] ?? ''
    return `<div class="tl-item"${mb}><div class="tl-dot" style="background:${colors[i] ?? 'var(--navy)'}" title="${esc(item.periodo)}"></div><div class="tl-body"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px"><span style="font-size:13px;font-weight:600;color:var(--text-primary)">${esc(item.periodo)}</span><span style="${valStyle}">${valHtml}</span></div><div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${nota}</div></div></div>`
  }).join('')

  return `
<p class="intro">La renegociación con Trafigura es el principal logro de 2026. En el año el diferencial pasó de −3,50 a +1,50 us$/bbl sobre Brent, con ajustes posteriores.</p>
<div class="st">Evolución diferencial ET/LT-PQ</div>
${items}`
}

function buildTransporteTdf(d: DatosComercial): string {
  const t = d.transporte
  const row = (label: string, vals: number[], cls = '') =>
    `<tr><td${cls.includes('b-row') ? ' class="b"' : ''}>${label}</td>${vals.map(v => `<td class="r${cls}">${fmtNum(v, v === t.volumenM3 ? 2 : 0)}</td>`).join('')}</tr>`
  return `
<p class="intro">Simulación de escenarios — transporte de crudo liviano remanente de TDF a PC-KK (~812 m³, 27 camiones, ~1.300 km) para tratarlo y venderlo como calidad Cañadón Seco.</p>
<p style="font-size:12px;color:var(--text-muted);margin-top:-8px;margin-bottom:12px">Se simulan tres niveles de Brent para ver el rango de resultados posibles.</p>
<div class="card-g" style="padding:16px 18px;margin-bottom:16px;background:var(--bg-success)">
  <div style="font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--text-secondary);margin-bottom:6px">Escenario más probable hoy — Brent ${fmtNum(t.brent[1], 0)}</div>
  <div style="font-size:15px;font-weight:600;color:var(--text-success);line-height:1.5">Con el petróleo en torno a ${fmtNum(t.brent[1], 0)} us$/bbl, este transporte generaría un neto incremental de ${fmtUsd(t.netoIncremental[1], '', 0)}.</div>
</div>
<div class="card" style="padding:16px;overflow-x:auto">
  <table><tr><th>Concepto</th><th class="r">Escenario Brent ${fmtNum(t.brent[0], 0)}</th><th class="r">Escenario Brent ${fmtNum(t.brent[1], 0)}</th><th class="r">Escenario Brent ${fmtNum(t.brent[2], 0)}</th></tr>
  <tr><td class="b">ICE Brent (us$/bbl)</td><td class="r b">${fmtNum(t.brent[0], 0)}</td><td class="r b">${fmtNum(t.brent[1], 0)}</td><td class="r b">${fmtNum(t.brent[2], 0)}</td></tr>
  <tr><td>Descuento mix Escalante</td>${t.descuentoMix.map(v => `<td class="r">${fmtNum(v)}</td>`).join('')}</tr>
  <tr><td>Export parity</td>${t.exportParity.map(v => `<td class="r">${fmtNum(v)}</td>`).join('')}</tr>
  <tr style="background:var(--surface-1)"><td class="b">Neto</td>${t.neto.map(v => `<td class="r b">${fmtNum(v)}</td>`).join('')}</tr>
  <tr><td>Transporte (1.300 km)</td>${t.transporteCosto.map(v => `<td class="r neg">${fmtNum(v)}</td>`).join('')}</tr>
  <tr><td>Otros comerciales</td>${t.otrosComerciales.map(v => `<td class="r neg">${fmtNum(v)}</td>`).join('')}</tr>
  <tr><td>Tasa</td>${t.tasa.map(v => `<td class="r neg">${fmtNum(v)}</td>`).join('')}</tr>
  <tr style="background:var(--bg-accent)"><td class="b">Neto final (us$/bbl)</td>${t.netoFinal.map(v => `<td class="r b">${fmtNum(v)}</td>`).join('')}</tr>
  <tr><td>Volumen (m³)</td><td class="r" colspan="3">${fmtNum(t.volumenM3)}</td></tr>
  <tr><td>us$ total</td>${t.usdTotal.map(v => `<td class="r">${fmtNum(v, 0)}</td>`).join('')}</tr>
  <tr><td>us$ propuesta ROCH</td>${t.usdPropuestaRoch.map(v => `<td class="r">${fmtNum(v, 0)}</td>`).join('')}</tr>
  <tr style="background:var(--navy);color:white"><td class="b" style="color:white">Neto incremental</td>${t.netoIncremental.map(v => `<td class="r b" style="color:white">${fmtNum(v, 0)}</td>`).join('')}</tr>
  </table>
</div>`
}

function buildAcuerdoPaeYpf(d: DatosComercial): string {
  const p = d.acuerdoPae
  const y = d.ypf

  const bloquesMeses = y.meses.map(mes => {
    const rows = mes.tabla.map(row => {
      const isFinal = row.concepto === 'Precio Final'
      const fmt = (v: number) => row.esPct ? `${fmtFijo(v * 100, 2)}%` : fmtFijo(v, 2)
      return `<tr${isFinal ? ' style="background:var(--bg-accent)"' : ''}><td${isFinal ? ' class="b"' : ''}>${esc(row.concepto)}</td><td class="r${isFinal ? ' b' : ''}">${fmt(row.mercadoET)}</td><td class="r${isFinal ? ' b' : ''}">${fmt(row.mercadoPAE)}</td><td class="r${isFinal ? ' b' : ''}">${fmt(row.ypf)}</td></tr>`
    }).join('')
    return `
<div class="card" style="padding:16px;margin-bottom:16px;overflow-x:auto">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
    <span style="font-size:14px;font-weight:700;color:var(--navy)">${esc(mes.etiqueta)}</span>
    <span style="font-size:12px;color:var(--text-secondary)">Brent de referencia ese mes: ${fmtNum(mes.brentPromedio)} us$/bbl · ${fmtNum(mes.volET, 0)} m³ a YPF · ${fmtNum(mes.volPAE, 0)} m³ de referencia</span>
  </div>
  <table><tr><th>Concepto</th><th class="r">Precio de mercado — ET-LT-PQ</th><th class="r">Precio de mercado — PC-KK</th><th class="r">Acuerdo YPF (cerrado)</th></tr>${rows}</table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">Aporte ET-LT-PQ (acuerdo YPF vs. mercado): ${fmtUsd(mes.aporteET, 'K', 1)}. Aporte PC-KK (acuerdo YPF vs. mercado): ${fmtUsd(mes.aportePAE, 'K', 1)}. Neto del mes: ${fmtUsd(mes.ganancia, 'K', 1)}.</div>
</div>`
  }).join('')

  return `
<p class="intro">Dos acuerdos distintos, cada uno con su propio volumen, fórmula de precio y resultado — se muestran por separado.</p>
<div class="st">Acuerdo PAE — renegociación del contrato anual</div>
<div class="card-g" style="padding:16px 18px;margin-bottom:12px;background:var(--bg-success)">
  <div style="font-size:15px;font-weight:600;color:var(--text-success);line-height:1.5">${esc(p.texto)}</div>
</div>
<div class="grid4" style="margin-bottom:16px">
  <div class="card"><div class="lbl">Vigencia PAE</div><div style="font-size:14px;font-weight:500">${fmtDate(p.vigenciaDesde)} – ${fmtDate(p.vigenciaHasta)}</div></div>
  <div class="card"><div class="lbl">Mejora de precio</div><div class="big">+${fmtNum(p.ajuste)}</div><div style="font-size:12px;color:var(--text-secondary)">us$/bbl</div></div>
  <div class="card"><div class="lbl">Volumen estimado de venta</div><div class="big">${fmtNum(p.m3d, 0)}</div><div style="font-size:12px;color:var(--text-secondary)">m³/d · ${fmtNum(p.dias, 0)} días · ${fmtNum(p.bbl, 0)} bbl</div></div>
  <div class="card-g"><div class="lbl">Impacto total PAE</div><div class="big">${fmtUsd(p.usdTotal, 'MM')}</div></div>
</div>
<div class="card" style="padding:14px;margin-bottom:16px">
  <div class="lbl" style="margin-bottom:8px">Punteo de entrega</div>
  <div style="font-size:13px;margin-bottom:12px">${esc(p.punteoEntrega)}</div>
  <table><tr><th>Año</th><th class="r">Efecto</th></tr>
  <tr><td>2026</td><td class="r">${fmtUsd(p.efecto2026)}</td></tr>
  <tr><td>2027</td><td class="r">${fmtUsd(p.efecto2027)}</td></tr>
  <tr style="background:var(--bg-accent)"><td class="b">Total</td><td class="r b">${fmtUsd(p.usdTotal, 'MM')}</td></tr>
  </table>
</div>
<div class="st">Acuerdo YPF — precio de mercado vs. acuerdo cerrado</div>
<p class="intro">Cada mes es un cálculo independiente, con su propio Brent de referencia y sus propios volúmenes. En cada mes se compara, para cada área, lo que hubiéramos cobrado al precio de mercado (fórmula histórica propia de cada área) contra lo que cobramos con el acuerdo cerrado con YPF ((BRENT − 2,5) × Export Parity, la misma fórmula aplicada a los dos volúmenes).</p>
<div class="card-g" style="padding:16px 18px;margin-bottom:12px;background:var(--bg-success)">
  <div style="font-size:15px;font-weight:600;color:var(--text-success);line-height:1.5">Entre octubre y noviembre de 2026, el resultado neto de este acuerdo fue ${fmtUsd(y.gananciaConsolidada, 'K', 1)} a favor.</div>
</div>
<div class="grid4" style="margin-bottom:16px">
  <div class="card"><div class="lbl">Volumen a YPF (ET-LT-PQ)</div><div class="big">${fmtNum(y.volET, 0)}</div><div style="font-size:12px;color:var(--text-secondary)">m³ · octubre</div></div>
  <div class="card"><div class="lbl">Volumen de referencia (PC-KK)</div><div class="big">${fmtNum(y.volPAE, 0)}</div><div style="font-size:12px;color:var(--text-secondary)">m³ · octubre</div></div>
  <div class="card"><div class="lbl">Neto — Octubre</div><div class="big">${fmtUsd(y.gananciaOct, 'K', 1)}</div></div>
  <div class="card-g"><div class="lbl">Neto — Noviembre</div><div class="big">${fmtUsd(y.gananciaNov, 'K', 1)}</div></div>
</div>
${bloquesMeses}
<div style="font-size:11px;color:var(--text-muted);margin-top:-8px;margin-bottom:16px">DDEE: derechos de exportación. IIBB: impuesto a los ingresos brutos.</div>`
}

function buildPilgrim(d: DatosComercial): string {
  const p = d.pilgrim
  if (!p) return '<div class="card" style="padding:14px">Sin datos de Pilgrim en este archivo.</div>'

  const centro = 89
  const deltas = [-7, -3.5, 0, 3.5, 7]
  const sensRows = deltas.map(delta => {
    const brent = centro + delta
    const precioFinal = (brent + p.difEscalante + p.ajuste) * p.ddee / p.iibb
    const usdVenta = precioFinal * p.bbl
    const ganancia = usdVenta - p.usdCompra
    const esCentro = delta === 0
    return `<tr${esCentro ? ' style="background:var(--bg-accent)"' : ''}><td${esCentro ? ' class="b"' : ''}>${fmtFijo(brent, 2)}${esCentro ? ' <span class="mu" style="font-size:11px">(base)</span>' : ''}</td><td class="r${esCentro ? ' b' : ''}">${fmtFijo(precioFinal, 2)}</td><td class="r${esCentro ? ' b' : ''}">${fmtUsd(ganancia, 'K', 1)}</td></tr>`
  }).join('')

  return `
<div class="card-g" style="padding:16px 18px;margin-bottom:12px;background:var(--bg-warning,var(--bg-accent))">
  <div style="font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--text-secondary);margin-bottom:6px">Precio de compra cerrado (sujeto a calidad del crudo) — en curso: coordinación operativa</div>
  <div style="font-size:14px;font-weight:500;line-height:1.5">${esc(p.descripcion)}</div>
</div>
<div class="grid4" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Volumen estimado</div><div class="big">${fmtNum(p.volM3, 0)}</div><div style="font-size:12px;color:var(--text-secondary)">m³/mes · ${fmtNum(p.bbl, 0)} bbl</div></div>
  <div class="card"><div class="lbl">BRENT promedio</div><div class="big">${fmtNum(p.brentPromedio)}</div><div style="font-size:12px;color:var(--text-secondary)">us$/bbl</div></div>
  <div class="card"><div class="lbl">Precio final estimado</div><div class="big">${fmtNum(p.precioFinal)}</div><div style="font-size:12px;color:var(--text-secondary)">us$/bbl</div></div>
  <div class="card-g"><div class="lbl">Ganancia neta estimada</div><div class="big">${fmtUsd(p.gananciaNeta, 'K', 1)}</div><div style="font-size:12px;color:var(--text-secondary)">margen ${fmtNum(p.margenPct, 1)}%</div></div>
</div>
<div class="card" style="padding:14px">
  <table><tr><th>Concepto</th><th class="r">Valor</th></tr>
  <tr><td>Compra estimada</td><td class="r">${fmtUsd(p.usdCompra, 'K', 1)}</td></tr>
  <tr><td>Venta estimada</td><td class="r">${fmtUsd(p.usdVentaEstimada, 'K', 1)}</td></tr>
  <tr style="background:var(--bg-accent)"><td class="b">Ganancia neta</td><td class="r b">${fmtUsd(p.gananciaNeta, 'K', 1)}</td></tr>
  </table>
</div>
<div class="st">Sensibilidad — ganancia según precio del petróleo</div>
<p class="intro">El precio final de venta depende del Brent. Esta tabla muestra cómo cambiaría la ganancia si el Brent promedio de venta sube o baja respecto de los ${fmtNum(centro, 0)} us$/bbl tomados como base.</p>
<div class="card" style="padding:14px">
  <table><tr><th>Brent (us$/bbl)</th><th class="r">Precio final (us$/bbl)</th><th class="r">Ganancia neta</th></tr>${sensRows}</table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">La compra ya está cerrada a precio fijo (US$ ${fmtNum(p.usdCompra / 1000, 0)}K) — lo que varía con el Brent es el precio de venta.</div>
</div>`
}

function buildPlanGas(d: DatosComercial): { html: string; chartJs: string } {
  const rows = d.planGas.map(p => `<tr><td class="b">${esc(p.periodo)}</td><td class="r b">${fmtNum(p.precio)}</td><td class="r">${fmtNum(p.volM3d, 0)}</td><td class="r">~US$ ${fmtNum(p.ingresoK, 0)}K</td></tr>`).join('')
  const html = `
<p class="intro">Venta de gas desde ET-LT-PQ a Cammesa a través de Gasener, con un compromiso de entrega del 83%. Contrato vigente hasta agosto de 2028.</p>
<div class="grid3" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Promedio anual</div><div class="big">${fmtNum(d.planGasPromedioAnual)}</div><div style="font-size:12px;color:var(--text-secondary)">us$/MMBtu</div></div>
  <div class="card"><div class="lbl">Ingreso anual est.</div><div class="big">US$ 4,55MM</div><div style="font-size:12px;color:var(--text-secondary)">713.831 Mbtu/mes</div></div>
  <div class="card"><div class="lbl">Volumen</div><div class="big">53.000</div><div style="font-size:12px;color:var(--text-secondary)">m³/d</div></div>
</div>
<div class="card" style="padding:16px;margin-bottom:12px">
  <div style="position:relative;height:200px"><canvas id="chart-plangas"></canvas></div>
</div>
<div class="card" style="padding:14px;overflow-x:auto">
  <table><tr><th>Período</th><th class="r">Precio (us$/MMBtu)</th><th class="r">Vol (m³/d)</th><th class="r">Ingreso mensual est.</th></tr>${rows}</table>
</div>`
  const chartJs = `
new Chart(document.getElementById('chart-plangas'),{
  type:'bar',
  data:{labels:${JSON.stringify(d.planGas.map(p => p.periodo))},datasets:[{label:'Precio us$/MMBtu',data:${JSON.stringify(d.planGas.map(p => p.precio))},backgroundColor:'#A37F2C',borderRadius:4}]},
  options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}
});`
  return { html, chartJs }
}

function buildAhorroGas(d: DatosComercial): string {
  const spread = d.ahorroGas[2]?.promPond ?? 0
  const ahorroSpread = spread * 528000
  return `
<p class="intro">Diferencia entre lo que pagamos por el gas que compramos en PC-KK (para generar energía) y lo que cobramos por el gas que vendemos desde ET, fuera de Cammesa.</p>
<div class="grid3" style="margin-bottom:12px">
  <div class="card-r"><div class="lbl">Compra PC-KK (OPEX)</div><div class="big">US$ 1,50MM</div><div style="font-size:12px;color:var(--text-secondary)">528K MCF/año</div></div>
  <div class="card-g"><div class="lbl">Venta ET (sin Cammesa)</div><div class="big">US$ 1,55MM</div><div style="font-size:12px;color:var(--text-secondary)">528K MCF/año</div></div>
  <div style="background:linear-gradient(135deg,#0F1E38,#1A2B4C);border-radius:12px;padding:14px 16px;color:white"><div class="lbl" style="color:rgba(255,255,255,.6)">Ahorro por spread compra/venta</div><div class="big" style="color:white">~${fmtUsd(ahorroSpread, 'K', 1)}/año</div></div>
</div>
<div class="card" style="padding:14px;overflow-x:auto">
  <table><tr><th>Concepto</th><th class="r">Prom. pond.</th><th class="r">Volumen anual</th><th class="r">Total anual</th></tr>
  <tr><td>Compra gas PC-KK (OPEX)</td><td class="r neg b">${fmtNum(d.ahorroGas[0]?.promPond)} us$/MMBtu</td><td class="r">${esc(d.ahorroGas[0]?.volumenAnual)}</td><td class="r neg b">US$ 1,50MM</td></tr>
  <tr><td>Venta gas ET (sin Cammesa)</td><td class="r pos b">${fmtNum(d.ahorroGas[1]?.promPond)} us$/MMBtu</td><td class="r">${esc(d.ahorroGas[1]?.volumenAnual)}</td><td class="r pos b">US$ 1,55MM</td></tr>
  <tr style="background:var(--surface-1)"><td class="b">Spread (diferencial compra/venta)</td><td class="r b">+${fmtNum(spread)} us$/MMBtu</td><td class="r">${esc(d.ahorroGas[2]?.volumenAnual)}</td><td class="r b">~${fmtUsd(ahorroSpread, 'K', 1)}/año</td></tr>
  </table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">RCLV — Gasener: ${fmtNum(d.rclvGasenerPrecio)} us$/MMBtu, ${esc(d.rclvGasenerVol)} (finalizó ago-2026). Ver también la solapa Campaña Gas: "Ahorro vs. campaña anterior" es un cálculo distinto (compara el precio actual vs. el de la campaña previa, no compra vs. venta).</div>
</div>`
}

function buildCampGas(d: DatosComercial): string {
  const rows = d.campaniaGas.map(c => `<tr><td class="b">${esc(c.mes)}</td><td class="r">${fmtNum(c.venta)}</td><td class="r">${fmtNum(c.compra)}</td><td class="r ${c.diferencia >= 0 ? 'pos' : 'neg'}">${fmtNum(c.diferencia, 0)}</td><td class="r">${fmtUsd(c.estimado, '', 0)}</td></tr>`).join('')
  const diferenciaTotal = d.campaniaGas.reduce((s, c) => s + c.diferencia, 0)
  const estimadoTotal = d.campaniaGas.reduce((s, c) => s + c.estimado, 0)
  const ventaActual = d.campaniaGas[0] ? d.campaniaGas.reduce((s, c) => s + c.venta, 0) / d.campaniaGas.length : 0
  const ventaAnterior = d.ahorroGas[1]?.promPond ?? 0
  const ahorroVsAnterior = (ventaAnterior - ventaActual) * 528000
  return `
<p class="intro">Campaña de gas may-2026 a abr-2027: compra PC-KK vs. venta ET, con diferencia y estimado de ingreso mensual.</p>
<div class="grid3" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Diferencia total (suma mensual)</div><div class="big ${diferenciaTotal >= 0 ? 'pos' : 'neg'}">${fmtUsd(diferenciaTotal, '', 0)}</div></div>
  <div class="card"><div class="lbl">Estimado total</div><div class="big">${fmtUsd(estimadoTotal, 'MM')}</div></div>
  <div class="card-a"><div class="lbl">Ahorro vs. campaña anterior (preliminar)</div><div class="big">${fmtUsd(ahorroVsAnterior, 'K', 1)}</div><div style="font-size:11px;color:var(--text-secondary);margin-top:2px">${fmtNum(ventaActual)} us$/MMBtu actual vs. ~${fmtNum(ventaAnterior)} us$/MMBtu campaña anterior</div></div>
</div>
<div class="card" style="padding:14px;overflow-x:auto">
  <table><tr><th>Mes</th><th class="r">Venta ET (us$/MMBtu)</th><th class="r">Compra PC-KK (us$/MMBtu)</th><th class="r">Diferencia (us$)</th><th class="r">Estimado</th></tr>${rows}
  <tr style="background:var(--navy);color:white"><td class="b" style="color:white">TOTAL</td><td colspan="2"></td><td class="r b" style="color:white">${fmtUsd(diferenciaTotal, '', 0)}</td><td class="r b" style="color:white">${fmtUsd(estimadoTotal, 'MM')}</td></tr>
  </table>
  <div style="font-size:11px;color:var(--text-muted);margin-top:8px">Precio promedio ponderado de venta (campaña actual): ${fmtNum(ventaActual)} us$/MMBtu. El "ahorro vs. campaña anterior" usa ${fmtNum(ventaAnterior)} us$/MMBtu (hoja Gas, "Venta gas ET sin Cammesa") como referencia de la campaña previa — confirmar si ese es el precio real de la campaña anterior.</div>
</div>`
}

function buildAlianza(d: DatosComercial): { html: string; chartJs: string } {
  const a = d.alianza
  const chartMonths = a.porMes.map(m => m.etiqueta)
  const chartGan = a.porMes.map(m => Math.round(m.ganancia * 100) / 100)

  const html = `
<p class="intro">Compra/venta de gasolina El Tordillo con Alianza Petrolera — agrupado por mes de entrega (actas con la misma fecha se consolidan).</p>
<div class="grid3" style="margin-bottom:12px">
  <div style="text-align:center" class="card"><div class="lbl">Actas</div><div style="font-size:22px;font-weight:500">${fmtNum(a.actasTotal, 0)}</div></div>
  <div style="text-align:center" class="card"><div class="lbl">Total m³</div><div style="font-size:22px;font-weight:500">${fmtNum(a.m3Total, 1)}</div></div>
  <div style="text-align:center" class="card"><div class="lbl">Ganancia neta</div><div style="font-size:22px;font-weight:500;color:var(--text-success)">${fmtUsd(a.gananciaTotal, '', 0)}</div></div>
</div>
<div class="card" style="padding:16px">
  <div style="position:relative;height:220px"><canvas id="chart-alianza"></canvas></div>
</div>
<div style="font-size:11px;color:var(--text-muted);margin-top:8px">Las actas de nov-dic 2026 repiten volumen sin fecha de acta real — son una proyección a confirmar, no actas firmadas todavía.</div>`

  const chartJs = `
new Chart(document.getElementById('chart-alianza'),{
  type:'bar',
  data:{labels:${JSON.stringify(chartMonths)},datasets:[{label:'Ganancia (US$)',data:${JSON.stringify(chartGan)},backgroundColor:${JSON.stringify(chartGan.map(g => (g >= 0 ? '#5C8700' : '#B33B2E')))},borderRadius:4}]},
  options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}
});`
  return { html, chartJs }
}

function buildCgc(d: DatosComercial): { html: string; chartJs: string } {
  const cgc = d.cgc
  const cgcLabels = cgc.porMes.map(m => m.etiqueta)
  const cgcValues = cgc.porMes.map(m => Math.round(m.usd * 100) / 100)

  const html = `
<p class="intro">Venta de agua a CGC desde PC-KK — reduce el OPEX de inyección de agua. Acuerdo firmado, plazo 5 años (05-may-2026 a 04-may-2031). Caudal operativo desde octubre 2026.</p>
<div class="grid4" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Precio</div><div class="big">2,01</div><div style="font-size:12px;color:var(--text-secondary)">us$/m³ + IVA</div></div>
  <div class="card"><div class="lbl">Caudal</div><div style="font-size:16px;font-weight:500">300–450</div><div style="font-size:12px;color:var(--text-secondary)">m³/d (prom. 375)</div></div>
  <div class="card-g"><div class="lbl">Ingreso 2026</div><div class="big">${fmtUsd(cgc.ingreso2026, 'K', 1)}</div></div>
  <div class="card-g"><div class="lbl">Ingreso 2027</div><div class="big">${fmtUsd(cgc.ingreso2027, 'K', 1)}</div></div>
</div>
<div class="card" style="padding:16px">
  <div style="position:relative;height:220px"><canvas id="chart-cgc"></canvas></div>
</div>`

  const chartJs = `
new Chart(document.getElementById('chart-cgc'),{
  type:'bar',
  data:{labels:${JSON.stringify(cgcLabels)},datasets:[{label:'Ingreso (US$)',data:${JSON.stringify(cgcValues)},backgroundColor:'#4E7EC4',borderRadius:3}]},
  options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}
});`
  return { html, chartJs }
}

function buildCapex(d: DatosComercial): string {
  const c = d.capex
  return `
<p class="intro">CAPEX de mantenimiento y transporte en ET/LT-PQ — costo fijo, constante todo el año.</p>
<div class="grid4" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Mantenimiento</div><div class="big">${fmtUsd(c.mantenimiento, '', 0)}</div><div style="font-size:12px;color:var(--text-secondary)">mensual</div></div>
  <div class="card"><div class="lbl">Transporte</div><div class="big">${fmtUsd(c.transporteUsd, '', 0)}</div><div style="font-size:12px;color:var(--text-secondary)">${fmtNum(c.transporteM3, 0)} m³ × US$${fmtNum(c.usdM3, 2)}/m³</div></div>
  <div class="card-r"><div class="lbl">Total mensual</div><div class="big">${fmtUsd(c.totalMensual, '', 0)}</div><div style="font-size:12px;color:var(--text-secondary)">constante</div></div>
  <div class="card-r"><div class="lbl">Total anual</div><div class="big">${fmtUsd(c.totalAnual, 'K', 1)}</div></div>
</div>
<div style="font-size:11px;color:var(--text-muted)">US$ ${fmtNum(c.totalMensual, 0)}/mes × 12 = ${fmtUsd(c.totalAnual, 'K', 1)}/año.</div>`
}

function buildPetrominera(d: DatosComercial): { html: string; chartJs: string } {
  const petro = d.petrominera

  const html = `
<p class="intro">Petrominera — comercialización en ET/LT-PQ: fee fijo mensual + transporte variable según volumen real despachado.</p>
<div class="grid4" style="margin-bottom:12px">
  <div class="card"><div class="lbl">Promedio mensual</div><div class="big">${fmtUsd(petro.totalAnual / 12, '', 0)}</div><div style="font-size:12px;color:var(--text-secondary)">fee US$2.500 + transporte variable</div></div>
  <div class="card-r"><div class="lbl">Total anual</div><div class="big">${fmtUsd(petro.totalAnual, 'K', 1)}</div></div>
</div>
<div class="card" style="padding:16px;margin-bottom:12px">
  <div style="position:relative;height:220px"><canvas id="chart-petrominera"></canvas></div>
</div>
<div style="font-size:11px;color:var(--text-muted)">Fee fijo + US$${fmtNum(1.2)}/m³ de transporte según volumen real despachado cada mes — total anual ${fmtUsd(petro.totalAnual, 'K', 1)}.</div>`

  const chartJs = `
new Chart(document.getElementById('chart-petrominera'),{
  type:'bar',
  data:{labels:${JSON.stringify(petro.porMes.map(m => m.etiqueta))},datasets:[
    {label:'Petrominera (US$)',data:${JSON.stringify(petro.porMes.map(m => Math.round(m.total * 100) / 100))},backgroundColor:'#1A2B4C',borderRadius:3},
  ]},
  options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}
});`
  return { html, chartJs }
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{
  /* Paleta de marca Crown Point Energía (styles/tokens.css) */
  --navy:#1A2B4C;--navy-l:#4E7EC4;--navy-d:#0F1E38;
  --green:#5C8700;--gold:#A37F2C;--red:#B33B2E;--teal:#4E7EC4;
  --surface-0:#FAFAF6;--surface-1:#F1ECDF;--surface-2:#ffffff;
  --text-primary:#14172E;--text-secondary:#2A2E50;--text-muted:#8488A8;
  --border:rgba(26,43,76,0.12);--border-strong:rgba(26,43,76,0.25);
  --border-accent:#4E7EC4;--border-success:#5C8700;--border-danger:#B33B2E;--border-warning:#A37F2C;
  --bg-accent:rgba(78,126,196,0.08);--bg-success:rgba(92,135,0,0.10);
  --bg-danger:rgba(179,59,46,0.08);--bg-warning:rgba(163,127,44,0.10);
  --text-accent:#1A2B4C;--text-success:#2C7A5B;--text-danger:#B33B2E;--text-warning:#A37F2C;
  --fill-accent:#4E7EC4;--fill-success:#5C8700;--fill-warning:#A37F2C;--fill-danger:#B33B2E;
  --radius:6px;--font-sans:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;--font-mono:'SFMono-Regular',Consolas,monospace;
}
body{font-family:var(--font-sans);background:var(--surface-0);color:var(--text-primary);font-size:16px}
.hdr{background:linear-gradient(135deg,var(--navy-d),var(--navy));padding:16px 20px 14px;color:white}
.hdr-top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.logo{width:30px;height:30px;background:var(--navy-l);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:500}
.hdr h1{font-size:20px;font-weight:600}
.hdr p{font-size:13px;color:rgba(255,255,255,.6);margin-top:2px}
.tabs{display:flex;flex-wrap:wrap;background:var(--surface-2);border-bottom:0.5px solid var(--border)}
.tab{flex:0 0 auto;padding:13px 16px;background:none;border:none;border-bottom:3px solid transparent;color:var(--text-secondary);font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;font-family:var(--font-sans);transition:.15s}
.tab.active{border-bottom-color:var(--border-accent);color:var(--text-accent)}
.tab:hover:not(.active){color:var(--text-primary)}
.content{padding:16px 18px 48px;display:none}
.content.active{display:block}
.card{background:var(--surface-2);border:0.5px solid var(--border);border-radius:12px;padding:14px 16px}
.card-l{background:var(--surface-2);border:0.5px solid var(--border);border-left:3px solid var(--border-accent);border-radius:12px;padding:14px 16px}
.card-g{background:var(--surface-2);border:0.5px solid var(--border);border-left:3px solid var(--border-success);border-radius:12px;padding:14px 16px}
.card-r{background:var(--surface-2);border:0.5px solid var(--border);border-left:3px solid var(--border-danger);border-radius:12px;padding:14px 16px}
.card-a{background:var(--surface-2);border:0.5px solid var(--border);border-left:3px solid var(--border-warning);border-radius:12px;padding:14px 16px}
.st{font-size:15px;font-weight:800;color:var(--navy);text-transform:uppercase;letter-spacing:1px;margin:30px 0 14px;padding:10px 16px;background:#cfe0f7;border-left:5px solid var(--navy);border-radius:0 6px 6px 0;display:block}
.lbl{font-size:13px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px;font-weight:700}
.mono{font-family:var(--font-mono);font-size:14px;background:var(--surface-1);border:0.5px solid var(--border);border-radius:var(--radius);padding:7px 10px;color:var(--text-primary);margin:8px 0}
.intro{color:var(--text-primary);font-size:16px;line-height:1.8;margin-bottom:18px}
.intro-narrativa{max-width:1100px;font-size:17px;line-height:1.85}
.intro-narrativa strong{color:var(--navy)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.big{font-size:27px;font-weight:700;color:var(--text-primary)}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;padding:9px 10px;color:var(--navy);font-weight:700;font-size:14.5px;border-bottom:2px solid var(--border)}
th.r{text-align:right}
td{padding:9px 10px;border-bottom:0.5px solid var(--border);color:var(--text-primary)}
td.r{text-align:right;font-variant-numeric:tabular-nums}
tr:last-child td{border-bottom:none}
.pos{color:var(--text-success);font-weight:500}
.neg{color:var(--text-danger);font-weight:500}
.mu{color:var(--text-muted)}
.b{font-weight:600}
.tl-item{display:flex;gap:14px;margin-bottom:12px}
.tl-dot{width:14px;height:14px;margin-top:6px;border-radius:50%;flex-shrink:0}
.tl-body{flex:1;background:var(--surface-1);border-radius:8px;padding:12px 16px}
.print-btn{position:fixed;bottom:20px;right:20px;background:var(--navy);color:white;border:none;border-radius:8px;padding:10px 18px;font-size:13px;font-weight:500;cursor:pointer;font-family:var(--font-sans);display:flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(27,63,110,0.3);z-index:999}
@page{size:A4 landscape;margin:10mm}
@media print{
  .tabs{display:none}
  .hdr{background:#1A2B4C!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .content{display:block!important;padding:12px 18px;page-break-after:always}
  .content:last-child{page-break-after:auto}
  .print-btn{display:none}
  body{background:white;font-size:13px}
  /* En pantalla las tablas anchas (12 meses, comparación YPF) viven dentro
     de un contenedor con overflow-x:auto y scroll horizontal -- al imprimir
     no hay scroll, así que lo que sobra del ancho de la hoja se recorta en
     vez de mostrarse. Se achica la fuente y se fuerza overflow:visible para
     que la tabla entera entre en el ancho impreso (A4 horizontal). */
  table{font-size:10.5px}
  th,td{padding:5px 6px}
  .card,.card-l,.card-g,.card-r,.card-a{overflow:visible!important}
  .st{page-break-after:avoid}
  canvas{max-width:100%!important}
}
@media (max-width:640px){.grid4{grid-template-columns:1fr 1fr}.grid3{grid-template-columns:1fr 1fr}}
`

export function generarReporteComercialHTML(d: DatosComercial): string {
  MESES10 = d.serieBrent.meses
  const resumen = buildResumen(d)
  const brent = buildBrent(d)
  const areas = buildAreas(d)
  const alianza = buildAlianza(d)
  const cgc = buildCgc(d)
  const petrominera = buildPetrominera(d)

  const TABS: TabEntry[] = [
    { key: 'resumen', label: 'Resumen Ejecutivo', icon: 'ti-map-pin', html: resumen.html, chartJs: resumen.chartJs },
    { key: 'brent', label: 'Precios Brent Mensual', icon: 'ti-chart-line', html: brent.html, chartJs: brent.chartJs },
    { key: 'areas', label: 'Precios por Área', icon: 'ti-building-factory', html: areas.html, chartJs: areas.chartJs },
    { key: 'transporte-tdf', label: 'Transporte TDF→PCKK', icon: 'ti-truck', html: buildTransporteTdf(d), chartJs: null },
    { key: 'acuerdo-pae', label: 'Acuerdo PAE / YPF', icon: 'ti-file-text', html: buildAcuerdoPaeYpf(d), chartJs: null },
    ...(d.pilgrim ? [{ key: 'pilgrim', label: 'Pilgrim (en evaluación)', icon: 'ti-flask', html: buildPilgrim(d), chartJs: null }] : []),
    { key: 'alianza', label: 'Alianza Petrolera', icon: 'ti-coin', html: alianza.html, chartJs: alianza.chartJs },
    { key: 'cgc', label: 'Venta de Agua a CGC', icon: 'ti-droplet', html: cgc.html, chartJs: cgc.chartJs },
    { key: 'capex', label: 'CAPEX', icon: 'ti-tool', html: buildCapex(d), chartJs: null },
    { key: 'petrominera', label: 'Petrominera', icon: 'ti-truck-delivery', html: petrominera.html, chartJs: petrominera.chartJs },
  ]

  const tabBtns = TABS.map((t, i) => `<button class="tab${i === 0 ? ' active' : ''}" data-key="${t.key}" onclick="show('${t.key}',this)"><i class="ti ${t.icon}" style="font-size:13px;vertical-align:-1px;margin-right:4px"></i>${t.label}</button>`).join('\n')
  const tabContents = TABS.map((t, i) => `<div id="sec-${t.key}" class="content${i === 0 ? ' active' : ''}">${t.html}</div>`).join('\n')
  const titles = JSON.stringify(Object.fromEntries(TABS.map(t => [t.key, t.label])))
  const chartBuilders = TABS.filter(t => t.chartJs).map(t => `CHART_BUILDERS['${t.key}']=function(){\n${t.chartJs}\n};`).join('\n')

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Crown Point — Gestión Comercial Anual</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css">
<style>${CSS}</style>
</head>
<body>

<button class="print-btn" onclick="window.print()"><i class="ti ti-printer" style="font-size:15px"></i> Imprimir / PDF</button>

<div class="hdr">
  <div class="hdr-top">
    <div class="logo" style="color:white">CP</div>
    <div><div style="font-size:14px;font-weight:500">Crown Point Energía</div><div style="font-size:11px;color:rgba(255,255,255,.5)">Confidencial</div></div>
  </div>
  <h1 id="hdr-title">Resumen Ejecutivo</h1>
  <p id="hdr-sub">Gestión Comercial Anual — Informe para Accionistas</p>
</div>

<div class="tabs">
${tabBtns}
</div>

${tabContents}

<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js"></script>
<script>
Chart.defaults.font.size = 13;
Chart.defaults.font.family = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
const TITLES=${titles};
const CHART_BUILDERS={};
const CHART_BUILT={};

function show(id,btn){
  document.querySelectorAll('.content').forEach(c=>c.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.getElementById('sec-'+id).classList.add('active');
  btn.classList.add('active');
  document.getElementById('hdr-title').textContent=TITLES[id];
  if(!CHART_BUILT[id] && CHART_BUILDERS[id]){ CHART_BUILDERS[id](); CHART_BUILT[id]=true; }
}

function goTo(id){
  const btn=document.querySelector('.tab[data-key="'+id+'"]');
  if(btn) show(id,btn);
}

const gestionesSortState={};
function sortGestiones(field){
  const tbody=document.getElementById('tbl-gestiones-body');
  const rows=Array.from(tbody.querySelectorAll('tr'));
  const asc = gestionesSortState[field]=!gestionesSortState[field];
  rows.sort((a,b)=>{
    let va,vb;
    if(field==='total'){ va=parseFloat(a.dataset.total); vb=parseFloat(b.dataset.total); }
    else { va=a.dataset[field].toLowerCase(); vb=b.dataset[field].toLowerCase(); }
    if(va<vb) return asc?-1:1;
    if(va>vb) return asc?1:-1;
    return 0;
  });
  rows.forEach(r=>tbody.appendChild(r));
}

${chartBuilders}

// La primera tab ya está activa al cargar (sin pasar por show()), así que su
// gráfico -- si tiene uno -- se construye acá en vez de esperar un click.
(function(){
  const first='${TABS[0].key}';
  if(CHART_BUILDERS[first]){ CHART_BUILDERS[first](); CHART_BUILT[first]=true; }
})();

// Al imprimir se muestran TODAS las solapas a la vez (ver @media print), no
// solo la activa -- así que hay que construir los gráficos de las solapas
// que nunca se clickearon, y forzar un resize de los ya construidos: Chart.js
// los dibujó con el ancho de pantalla y el evento "beforeprint" no dispara un
// resize del canvas solo, por eso salían recortados en el PDF.
window.addEventListener('beforeprint', function(){
  Object.keys(CHART_BUILDERS).forEach(function(key){
    if(!CHART_BUILT[key]){ CHART_BUILDERS[key](); CHART_BUILT[key]=true; }
  });
  Object.values(Chart.instances).forEach(function(c){ c.resize(); });
});
</script>
</body>
</html>
`
}
