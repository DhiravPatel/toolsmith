import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Maximize, Minus, Plus } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { downloadText } from '@/lib/download'
import { cn } from '@/lib/cn'
import type { Schema } from './ddl'
import { bounds, clip, edge, HEAD_H, layoutErd, NAME_MAX, ROW_H, rowY, TYPE_MAX } from './erd'
import { isUnique } from './schemaCode'

/** Table diagram. Drag a table by its name to move it. */
export function Diagram({ schema }: { schema: Schema }) {
  const base = useMemo(() => layoutErd(schema), [schema])
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({})
  const [zoom, setZoom] = useState<number | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [room, setRoom] = useState(800)
  const wrap = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ name: string; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const obs = new ResizeObserver(() => setRoom(el.clientWidth))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const boxes = base.boxes.map((b) => ({ ...b, ...moved[b.table.name] }))
  const { width, height } = bounds(boxes)
  // Room for lines that loop round the right-hand side.
  const w = width + 40
  // Below about half size the text cannot be read, so scroll instead.
  const scale = zoom ?? Math.max(0.55, Math.min(1, room / w))
  const find = (name: string) => boxes.find((b) => b.table.name === name)
  const edges = boxes.flatMap((b) =>
    b.table.foreignKeys.flatMap((f, i) => {
      const parent = find(f.refTable)
      if (!parent) return []
      return [{ key: `${b.table.name}-${i}`, from: b.table.name, to: f.refTable, single: isUnique(b.table, f.columns), optional: f.columns.some((c) => b.table.columns.find((x) => x.name === c)?.nullable), ...edge(b, f.columns[0], parent, f.refColumns[0] ?? parent.table.primaryKey[0] ?? '') }]
    }),
  )
  const point = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }
  }
  const save = () => {
    const el = svg.current!.cloneNode(true) as SVGSVGElement
    el.setAttribute('width', String(w))
    el.setAttribute('height', String(height))
    el.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    el.querySelectorAll('[class]').forEach((x) => x.removeAttribute('class'))
    el.removeAttribute('class')
    // Theme colours only exist on this page, so write in their values.
    const css = getComputedStyle(document.documentElement)
    downloadText(el.outerHTML.replace(/var\((--[\w-]+)\)/g, (_, n: string) => css.getPropertyValue(n).trim() || '#000'), 'schema.svg')
  }

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="flex shrink-0 items-center gap-0.5 border-b border-line px-2 py-1">
        <span className="mr-auto truncate pl-1.5 text-xs text-fg-subtle">Drag a table by its name to move it.</span>
        <IconButton size="sm" label="Zoom out" onClick={() => setZoom(Math.max(0.25, scale - 0.15))}>
          <Minus aria-hidden />
        </IconButton>
        <span className="w-10 text-center text-xs text-fg-muted tabular-nums">{Math.round(scale * 100)}%</span>
        <IconButton size="sm" label="Zoom in" onClick={() => setZoom(Math.min(2, scale + 0.15))}>
          <Plus aria-hidden />
        </IconButton>
        <IconButton size="sm" label="Fit and reset" onClick={() => { setZoom(null); setMoved({}) }}>
          <Maximize aria-hidden />
        </IconButton>
        <IconButton size="sm" label="Download diagram as SVG" onClick={save}>
          <Download aria-hidden />
        </IconButton>
      </div>
      <div ref={wrap} className="min-h-0 flex-1 overflow-auto">
        <svg ref={svg} role="img" aria-label={`Diagram of ${schema.tables.length} tables and ${edges.length} links`} width={w * scale} height={height * scale} viewBox={`0 0 ${w} ${height}`} fontFamily="'IBM Plex Mono', ui-monospace, monospace" fontSize="12" className="block select-none">
          {edges.map((e) => {
            const on = hover === e.from || hover === e.to
            const stroke = on ? 'var(--accent)' : 'var(--fg-subtle)'
            return (
              <g key={e.key} fill="none" stroke={stroke} strokeWidth={on ? 2 : 1.25}>
                <path d={e.d} strokeDasharray={e.optional ? '5 4' : undefined} />
                {!e.single && <path d={`M${e.many.x + e.many.dir * 11} ${e.many.y} L${e.many.x} ${e.many.y - 5} M${e.many.x + e.many.dir * 11} ${e.many.y} L${e.many.x} ${e.many.y + 5}`} />}
                {e.single && <path d={`M${e.many.x + e.many.dir * 7} ${e.many.y - 5} V${e.many.y + 5}`} />}
                <path d={`M${e.one.x + e.one.dir * 7} ${e.one.y - 5} V${e.one.y + 5}`} />
              </g>
            )
          })}
          {boxes.map((b) => {
            const t = b.table
            return (
              <g key={t.name} onPointerEnter={() => setHover(t.name)} onPointerLeave={() => setHover(null)}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="4" fill="var(--surface)" stroke={hover === t.name ? 'var(--accent)' : 'var(--line-strong)'} />
                <g
                  className={cn('cursor-grab touch-none active:cursor-grabbing')}
                  onPointerDown={(e) => {
                    const p = point(e)
                    drag.current = { name: t.name, dx: p.x - b.x, dy: p.y - b.y }
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current
                    if (d?.name !== t.name) return
                    const p = point(e)
                    setMoved((m) => ({ ...m, [t.name]: { x: Math.max(8, p.x - d.dx), y: Math.max(8, p.y - d.dy) } }))
                  }}
                  onPointerUp={() => (drag.current = null)}
                  onPointerCancel={() => (drag.current = null)}
                >
                  <rect x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={HEAD_H} rx="4" fill="var(--surface-2)" />
                  <text x={b.x + 12} y={b.y + 20} fill="var(--fg)" fontWeight="600" fontSize="13">
                    {clip(t.name, 34)}
                    <title>{t.comment ?? t.name}</title>
                  </text>
                </g>
                <path d={`M${b.x} ${b.y + HEAD_H} H${b.x + b.w}`} stroke="var(--line-strong)" />
                {t.columns.map((c) => {
                  const y = rowY(b, c.name)
                  const pk = t.primaryKey.includes(c.name)
                  const fk = t.foreignKeys.some((f) => f.columns.includes(c.name))
                  return (
                    <g key={c.name}>
                      <title>{`${c.name} ${c.type}${c.nullable ? ', can be empty' : ''}${c.comment ? `: ${c.comment}` : ''}`}</title>
                      <rect x={b.x + 1} y={y - ROW_H / 2} width={b.w - 2} height={ROW_H} fill="transparent" />
                      <text x={b.x + 12} y={y + 4} fill="var(--accent)" fontSize="10" fontWeight="600">
                        {pk ? 'PK' : fk ? 'FK' : ''}
                      </text>
                      <text x={b.x + 34} y={y + 4} fill="var(--fg)" fontWeight={pk ? 600 : 400}>
                        {clip(c.name, NAME_MAX)}
                      </text>
                      <text x={b.x + b.w - 12} y={y + 4} fill="var(--fg-subtle)" textAnchor="end">
                        {clip(c.type, TYPE_MAX)}
                      </text>
                    </g>
                  )
                })}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
