import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, FlaskConical } from 'lucide-react'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Button } from '@/components/ui/Button'
import { Notice, Spinner } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import type { Dataset, Table } from '@/lib/data/types'
import { useDatasets } from '@/store/datasets'
import { NoDataset } from '../analysis/common'
import { PALETTE, useDatasetChoice, useIsDark } from '../analysis/theme'

/** Asks for a file first, then shows the tool for it. */
export function WithData({ hint, example, children }: { hint: string; example: () => Table; children: (ds: Dataset, picker: ReactNode) => ReactNode }) {
  const [ds, choose] = useDatasetChoice()
  const add = useDatasets((s) => s.add)
  const tryExample = () => {
    const t = example()
    // Use the copy that is already open, so trying several tools doesn't pile them up.
    const open = useDatasets.getState().datasets.find((d) => d.name === t.name && d.source === 'Example')
    choose((open ?? add(t, 'Example')).id)
  }
  const button = (
    <Button variant="ghost" size={ds ? 'sm' : undefined} className="self-center" icon={<FlaskConical aria-hidden />} onClick={tryExample}>
      {ds ? 'Use example data' : 'Try an example made for this tool'}
    </Button>
  )
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint={`${hint} Files never leave your browser.`} />
        {button}
      </ToolLayout>
    )
  return (
    <div key={ds.id} className="flex min-h-0 flex-1 flex-col">
      {children(
        ds,
        <>
          <DatasetPicker value={ds.id} onChange={choose} />
          {ds.source !== 'Example' && button}
        </>,
      )}
    </div>
  )
}

/** Options on the left, answer on the right. */
export function Studio({ picker, options, title, meta, actions, error, busy, notes = [], children }: { picker: ReactNode; options: ReactNode; title: string; meta?: ReactNode; actions?: ReactNode; error?: string | null; busy?: boolean; notes?: (string | false | null | undefined)[]; children: ReactNode }) {
  const said = notes.filter((n) => typeof n === 'string')
  return (
    <ToolLayout>
      <Toolbar>{picker}</Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      <div className="grid flex-1 gap-3 lg:grid-cols-[270px_minmax(0,1fr)] lg:items-start">
        <Pane title="Options" fill={false} bodyClassName="space-y-4 p-4">
          {options}
        </Pane>
        <Pane title={title} meta={busy ? <Spinner className="size-3.5" /> : meta} fill={false} className="min-h-[460px]" actions={actions}>
          {children}
          {said.length > 0 && (
            <ul className="space-y-1 border-t border-line px-4 py-3 text-xs text-fg-muted">
              {said.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

/** The answer in one or two plain sentences. */
export function Answer({ children, detail }: { children: ReactNode; detail?: ReactNode }) {
  return (
    <div className="border-b border-line px-4 py-3.5" role="status">
      <p className="max-w-3xl text-[17px] leading-snug font-semibold text-fg">{children}</p>
      {detail && <p className="mt-1 max-w-3xl text-[13px] text-fg-muted">{detail}</p>}
    </div>
  )
}

/** Small table. Columns after `left` hold numbers and line up on the right. */
export function MiniTable({ head, rows, left = 1, minWidth = 460, label }: { head: ReactNode[]; rows: { key: string; cells: ReactNode[] }[]; left?: number; minWidth?: number; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-[13px]" style={{ minWidth }}>
        <thead className="border-b border-line bg-surface-2 text-xs text-fg-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cn('px-3 py-2 font-medium first:pl-4 last:pr-4', i >= left && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key}>
              {r.cells.map((c, i) => (
                <td key={i} className={cn('px-3 py-1.5 first:pl-4 last:pr-4', i >= left && 'text-right tabular-nums')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A bar for a share between 0 and 1. The number beside it carries the value. */
export const Meter = ({ share, className }: { share: number; className?: string }) => (
  <span className={cn('block h-2 min-w-px rounded-r-[4px] bg-accent', className)} style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} aria-hidden />
)

export function useChartTheme() {
  const dark = useIsDark()
  return {
    dark,
    colors: dark ? PALETTE.dark : PALETTE.light,
    tick: { fill: 'var(--fg-muted)', fontSize: 11 },
    grid: 'var(--line)',
    axis: 'var(--line-strong)',
    tip: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 4, boxShadow: 'var(--shadow-lift)', fontSize: 12, color: 'var(--fg)', padding: '6px 10px' },
  }
}

/** Gives a chart the exact size of its box. */
export function ChartBox({ height, label, children }: { height: number; label: string; children: (width: number, height: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width))
    measure()
    const obs = new ResizeObserver(measure)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return (
    <div ref={ref} role="img" aria-label={label} className="w-full overflow-hidden" style={{ height }}>
      {width > 0 && children(width, height)}
    </div>
  )
}

export function Key({ items }: { items: { color: string; label: string; dashed?: boolean; band?: boolean; bar?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-3 text-xs text-fg-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <svg width="18" height="10" aria-hidden>
            {i.bar ? <rect x="4" width="10" height="10" rx="2" fill={i.color} /> : i.band ? <rect width="18" height="10" fill={i.color} fillOpacity={0.18} /> : <line x1="0" x2="18" y1="5" y2="5" stroke={i.color} strokeWidth="2" strokeDasharray={i.dashed ? '4 3' : undefined} />}
          </svg>
          {i.label}
        </li>
      ))}
    </ul>
  )
}
