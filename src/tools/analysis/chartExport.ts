/** Serialise a rendered Recharts chart (plus title and legend, which Recharts renders as HTML) to SVG / PNG. */

export interface ExportOptions {
  title: string
  legend: { label: string; color: string }[]
  background: string
  foreground: string
  muted: string
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const FONT = 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif'

/** Lay legend items out in rows that fit `width`. Returns positioned items and the total height. */
export function layoutLegend(items: { label: string }[], width: number, pad = 16): { x: number; y: number; i: number }[][] {
  const rows: { x: number; y: number; i: number }[][] = []
  let row: { x: number; y: number; i: number }[] = []
  let x = pad
  items.forEach((it, i) => {
    const w = 18 + Math.min(it.label.length, 40) * 7 + 18
    if (row.length && x + w > width - pad) {
      rows.push(row)
      row = []
      x = pad
    }
    row.push({ x, y: rows.length * 22, i })
    x += w
  })
  if (row.length) rows.push(row)
  return rows
}

export function buildChartSvg(container: HTMLElement, o: ExportOptions): { svg: string; width: number; height: number } | null {
  const chart = container.querySelector<SVGSVGElement>('svg.recharts-surface')
  if (!chart) return null
  const box = chart.getBoundingClientRect()
  const width = Math.round(Number(chart.getAttribute('width')) || box.width)
  const chartH = Math.round(Number(chart.getAttribute('height')) || box.height)
  const titleH = o.title ? 40 : 12
  const rows = o.legend.length ? layoutLegend(o.legend, width) : []
  const legendH = rows.length ? rows.length * 22 + 14 : 0
  const height = titleH + chartH + legendH

  const clone = chart.cloneNode(true) as SVGSVGElement
  clone.setAttribute('x', '0')
  clone.setAttribute('y', String(titleH))
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(chartH))
  clone.removeAttribute('style')
  clone.removeAttribute('class')
  const inner = new XMLSerializer().serializeToString(clone)

  const legend = rows
    .flat()
    .map(({ x, y, i }) => {
      const it = o.legend[i]
      const label = it.label.length > 40 ? `${it.label.slice(0, 39)}…` : it.label
      const top = titleH + chartH + 6 + y
      return `<rect x="${x}" y="${top + 2}" width="10" height="10" rx="2" fill="${esc(it.color)}"/><text x="${x + 16}" y="${top + 11}" font-size="12" fill="${esc(o.muted)}">${esc(label)}</text>`
    })
    .join('')

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">` +
    `<rect width="100%" height="100%" fill="${esc(o.background)}"/>` +
    (o.title ? `<text x="16" y="26" font-size="16" font-weight="600" fill="${esc(o.foreground)}">${esc(o.title)}</text>` : '') +
    inner +
    legend +
    `</svg>`
  return { svg, width, height }
}

/** Rasterise an SVG string at `scale`× onto an opaque background. */
export function svgToPng(svg: string, width: number, height: number, background: string, scale = 2): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(width * scale)
        canvas.height = Math.round(height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas is not available.')
        ctx.fillStyle = background
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.scale(scale, scale)
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the PNG.'))), 'image/png')
      } catch (e) {
        reject(e)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not render the chart image.'))
    }
    img.src = url
  })
}
