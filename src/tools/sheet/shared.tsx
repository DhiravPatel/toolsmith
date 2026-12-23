import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { DatabaseZap } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/misc'
import { useDatasets } from '@/store/datasets'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import type { Table } from '@/lib/data/types'

/** Bordered card that fills the remaining height and hosts a DataGrid. */
export function GridCard({ children, header, footer, busy, className }: { children: ReactNode; header?: ReactNode; footer?: ReactNode; busy?: ReactNode; className?: string }) {
  return (
    <section className={cn('flex min-h-[480px] min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card', className)}>
      {header && <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line px-3.5 py-1.5 text-[13px]">{header}</header>}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">{children}</div>
        {busy && (
          <div className="absolute top-12 right-3 z-20 flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-fg-muted shadow-lift" role="status">
            <Spinner className="size-3.5" />
            {busy}
          </div>
        )}
      </div>
      {footer && <footer className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3.5 py-1.5 text-xs text-fg-muted">{footer}</footer>}
    </section>
  )
}

/**
 * Adds a table to the shared datasets without switching away from the
 * current one; the toast offers to open it.
 */
export function SaveDatasetButton({ table, source, label = 'Save as dataset', disabled, size = 'sm' }: { table: () => Table | null; source: string; label?: string; disabled?: boolean; size?: 'xs' | 'sm' }) {
  const save = () => {
    const t = table()
    if (!t) return
    const { activeId, add, setActive } = useDatasets.getState()
    const ds = add({ name: t.name, columns: t.columns, rows: t.rows }, source)
    if (activeId) setActive(activeId)
    toast.success(`Saved “${ds.name}”`, {
      description: `${formatNumber(ds.rows.length)} rows · available in every data tool`,
      action: { label: 'Open', onClick: () => useDatasets.getState().setActive(ds.id) },
    })
  }
  return (
    <Button size={size} icon={<DatabaseZap aria-hidden />} onClick={save} disabled={disabled}>
      {label}
    </Button>
  )
}

/** Column picker. `value` is a column index; -1 means "all columns" when `allLabel` is set. */
export function ColumnSelect({ columns, value, onChange, label, allLabel, className }: { columns: string[]; value: number; onChange: (v: number) => void; label: string; allLabel?: string; className?: string }) {
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className={cn('h-8 text-[13px]', className)}>
      {allLabel && <option value={-1}>{allLabel}</option>}
      {columns.map((c, i) => (
        <option key={`${c}-${i}`} value={i}>
          {c}
        </option>
      ))}
    </Select>
  )
}

/** Titled block inside a side panel. */
export function Section({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-2.5 border-b border-line px-3.5 py-3.5 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold tracking-wide text-fg-muted uppercase">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** Small inline label for compact controls. */
export function MiniLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-[12px] font-medium text-fg-muted">
      {children}
    </label>
  )
}

/** Checkbox list for choosing several columns. */
export function ColumnChecklist({ columns, value, onChange, label }: { columns: string[]; value: number[]; onChange: (v: number[]) => void; label: string }) {
  const set = new Set(value)
  return (
    <fieldset className="max-h-44 overflow-auto rounded-lg border border-line bg-surface-2/50 p-1.5">
      <legend className="sr-only">{label}</legend>
      {columns.map((c, i) => (
        <label key={`${c}-${i}`} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-surface-2">
          <input
            type="checkbox"
            className="size-3.5 accent-[var(--accent)]"
            checked={set.has(i)}
            onChange={(e) => onChange(e.target.checked ? [...value, i].sort((a, b) => a - b) : value.filter((x) => x !== i))}
          />
          <span className="truncate">{c}</span>
        </label>
      ))}
    </fieldset>
  )
}
