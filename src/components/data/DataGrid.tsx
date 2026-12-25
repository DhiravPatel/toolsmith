import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Cell, ColumnType } from '@/lib/data/types'
import { cellText } from '@/lib/data/infer'
import { cn } from '@/lib/cn'

export interface SortState {
  col: number
  dir: 'asc' | 'desc'
}

export interface DataGridProps {
  columns: string[]
  rows: Cell[][]
  /** Optional view: indices into `rows` (filtered/sorted) — avoids copying data. */
  view?: number[]
  types?: ColumnType[]
  sort?: SortState | null
  onSortChange?: (s: SortState | null) => void
  /** Enables double-click editing. Receives the index into `rows`. */
  onEditCell?: (row: number, col: number, value: string) => void
  /** Extra content in each header (e.g. a column menu). */
  headerExtra?: (col: number) => ReactNode
  selectedColumn?: number | null
  onSelectColumn?: (col: number | null) => void
  /** Highlight text matches (case-insensitive). */
  highlight?: string
  /** Extra classes for one cell. Receives the index into `rows`. */
  cellClassName?: (row: number, col: number) => string | undefined
  className?: string
  /** Accessible label. */
  label: string
}

const ROW_H = 32
const typeBadge: Partial<Record<ColumnType, string>> = { number: '#', integer: '#', boolean: '◐', date: '◷', text: 'Aa' }

function estimateWidths(columns: string[], rows: Cell[][]): number[] {
  return columns.map((c, i) => {
    let max = c.length + 3
    for (let r = 0; r < Math.min(rows.length, 200); r++) max = Math.max(max, cellText(rows[r][i]).length)
    return Math.max(80, Math.min(320, max * 7.6 + 28))
  })
}

/**
 * Virtualised data grid. Renders only visible rows, so millions of rows
 * scroll smoothly. Sticky header and row numbers, resizable columns,
 * click-to-sort, optional inline editing.
 */
export const DataGrid = memo(function DataGrid({ columns, rows, view, types, sort, onSortChange, onEditCell, headerExtra, selectedColumn, onSelectColumn, highlight, cellClassName, className, label }: DataGridProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  const count = view ? view.length : rows.length
  const [widths, setWidths] = useState<number[]>(() => estimateWidths(columns, rows))
  const [editing, setEditing] = useState<{ r: number; c: number } | null>(null)

  const colsKey = columns.join('\u0000')
  useEffect(() => {
    setWidths(estimateWidths(columns, rows))
    // Re-measure only when the column set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colsKey])

  const rowNumW = Math.max(48, String(count).length * 8 + 24)
  const totalW = rowNumW + widths.reduce((a, b) => a + b, 0)
  const template = useMemo(() => `${rowNumW}px ${widths.map((w) => `${w}px`).join(' ')}`, [rowNumW, widths])

  const virtualizer = useVirtualizer({ count, getScrollElement: () => parentRef.current, estimateSize: () => ROW_H, overscan: 12 })

  const startResize = (col: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startW = widths[col]
    const move = (ev: PointerEvent) => setWidths((w) => w.map((x, i) => (i === col ? Math.max(60, startW + ev.clientX - startX) : x)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const cycleSort = (col: number) => {
    if (!onSortChange) return
    if (!sort || sort.col !== col) onSortChange({ col, dir: 'asc' })
    else if (sort.dir === 'asc') onSortChange({ col, dir: 'desc' })
    else onSortChange(null)
  }

  const hl = highlight?.toLowerCase() ?? ''

  return (
    <div ref={parentRef} role="grid" aria-label={label} aria-rowcount={count + 1} aria-colcount={columns.length} className={cn('relative h-full overflow-auto bg-surface font-mono text-[12.5px]', className)}>
      <div style={{ width: totalW, minWidth: '100%' }}>
        {/* Header */}
        <div role="row" className="sticky top-0 z-10 grid border-b border-line-strong bg-surface-2" style={{ gridTemplateColumns: template, height: ROW_H + 4 }}>
          <div className="sticky left-0 z-10 border-r border-line bg-surface-2" />
          {columns.map((c, i) => (
            <div
              key={`${c}-${i}`}
              role="columnheader"
              aria-sort={sort?.col === i ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
              className={cn('group relative flex min-w-0 items-center gap-1 border-r border-line px-2 font-sans text-[12px] font-semibold text-fg', selectedColumn === i && 'bg-accent-soft text-accent-soft-fg')}
            >
              {types?.[i] && typeBadge[types[i]] && <span className="shrink-0 font-mono text-[10px] font-normal text-fg-subtle" title={types[i]}>{typeBadge[types[i]]}</span>}
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left"
                title={onSortChange ? `${c} — click to sort` : c}
                onClick={() => (onSelectColumn ? onSelectColumn(selectedColumn === i ? null : i) : cycleSort(i))}
                onDoubleClick={() => onSelectColumn && cycleSort(i)}
              >
                {c}
              </button>
              {sort?.col === i &&
                (sort.dir === 'asc' ? <ArrowUp className="size-3 shrink-0 text-accent" aria-hidden /> : <ArrowDown className="size-3 shrink-0 text-accent" aria-hidden />)}
              {onSortChange && onSelectColumn && sort?.col !== i && (
                <button type="button" onClick={() => cycleSort(i)} className="shrink-0 rounded p-0.5 text-fg-subtle opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100" aria-label={`Sort by ${c}`}>
                  <ArrowUp className="size-3" aria-hidden />
                </button>
              )}
              {headerExtra?.(i)}
              <span onPointerDown={(e) => startResize(i, e)} className="absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize hover:bg-accent/40" aria-hidden />
            </div>
          ))}
        </div>
        {/* Body */}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((vr) => {
            const ri = view ? view[vr.index] : vr.index
            const row = rows[ri]
            if (!row) return null
            return (
              <div
                key={vr.key}
                role="row"
                aria-rowindex={vr.index + 2}
                className="absolute left-0 grid w-full border-b border-line hover:bg-surface-2/60"
                style={{ gridTemplateColumns: template, height: ROW_H, transform: `translateY(${vr.start}px)` }}
              >
                <div className="sticky left-0 flex items-center justify-end border-r border-line bg-surface-2 px-2 text-[11px] text-fg-subtle tabular-nums">{vr.index + 1}</div>
                {columns.map((_, ci) => {
                  const v = row[ci]
                  const isEditing = editing?.r === ri && editing.c === ci
                  const text = cellText(v)
                  return (
                    <div
                      key={ci}
                      role="gridcell"
                      title={text.length > 30 ? text : undefined}
                      onDoubleClick={onEditCell ? () => setEditing({ r: ri, c: ci }) : undefined}
                      className={cn(
                        'flex min-w-0 items-center border-r border-line px-2',
                        typeof v === 'number' && 'justify-end text-[var(--syn-number)] tabular-nums',
                        selectedColumn === ci && 'bg-accent-soft/50',
                        hl && text.toLowerCase().includes(hl) && 'bg-yellow-300/30',
                        cellClassName?.(ri, ci),
                      )}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          defaultValue={text}
                          className="h-full w-full bg-surface px-1 text-fg outline-2 outline-accent"
                          onBlur={(e) => {
                            onEditCell?.(ri, ci, e.target.value)
                            setEditing(null)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                            if (e.key === 'Escape') setEditing(null)
                          }}
                        />
                      ) : v === null ? (
                        <span className="text-fg-subtle/60 italic">null</span>
                      ) : (
                        <span className="truncate">{text}</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        {count === 0 && <p className="sticky left-0 px-4 py-10 text-center font-sans text-sm text-fg-subtle">No rows to show.</p>}
      </div>
    </div>
  )
})
