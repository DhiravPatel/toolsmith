import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { DatabaseZap, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { DatasetDropzone } from '@/components/data/DatasetPicker'
import { useDatasets } from '@/store/datasets'
import { formatNumber } from '@/lib/format'
import type { Dataset, Table } from '@/lib/data/types'
import { cn } from '@/lib/cn'

/** Full-height empty state for data tools. */
export function NoDataset({ hint }: { hint?: string }) {
  return (
    <div className="flex min-h-[420px] flex-1 flex-col">
      <DatasetDropzone title="Open a dataset to get started" hint={hint ?? 'CSV, Excel or JSON. Datasets opened in any data tool show up here too. Files never leave your browser.'} />
    </div>
  )
}

/** "Save as dataset": adds a table to the shared store so every data tool can use it. */
export function SaveDatasetButton({ table, source, disabled, label = 'Save as dataset', onSaved }: { table: () => Table | null; source: string; disabled?: boolean; label?: string; onSaved?: (ds: Dataset) => void }) {
  const add = useDatasets((s) => s.add)
  return (
    <Button
      size="sm"
      icon={<DatabaseZap aria-hidden />}
      disabled={disabled}
      onClick={() => {
        const t = table()
        if (!t) return
        const ds = add(t, source)
        toast.success(`Saved “${ds.name}”`, { description: `${formatNumber(ds.rows.length)} rows · available in every data tool` })
        onSaved?.(ds)
      }}
    >
      {label}
    </Button>
  )
}

/** Thin determinate progress bar. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.max(2, value * 100)}%` }} />
    </div>
  )
}

/** Labelled control group for option sidebars. */
export function OptionGroup({ label, children, className, aside }: { label: ReactNode; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{label}</span>
        {aside}
      </div>
      {children}
    </div>
  )
}

/** Ordered multi-select of columns, shown as removable chips plus an "add" select. */
export function FieldChips({ label, columns, value, onChange, max, exclude = [] }: { label: string; columns: string[]; value: number[]; onChange: (v: number[]) => void; max?: number; exclude?: number[] }) {
  const available = columns.map((c, i) => ({ c, i })).filter(({ i }) => !value.includes(i) && !exclude.includes(i))
  const full = max !== undefined && value.length >= max
  return (
    <div className="space-y-1.5">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={label}>
          {value.map((i) => (
            <li key={i} className="inline-flex max-w-full items-center gap-1 rounded-md bg-accent-soft py-0.5 pr-0.5 pl-2 text-xs font-medium text-accent-soft-fg ring-1 ring-accent/20 ring-inset">
              <span className="truncate">{columns[i] ?? `#${i + 1}`}</span>
              <button type="button" className="rounded p-0.5 hover:bg-accent/15" aria-label={`Remove ${columns[i]}`} onClick={() => onChange(value.filter((v) => v !== i))}>
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && available.length > 0 && (
        <div className="relative">
          <Plus className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Select
            aria-label={`Add ${label.toLowerCase()}`}
            value=""
            onChange={(e) => {
              if (e.target.value !== '') onChange([...value, Number(e.target.value)])
            }}
            className="h-8 pl-8 text-[13px]"
          >
            <option value="">{value.length ? 'Add another…' : 'Add a field…'}</option>
            {available.map(({ c, i }) => (
              <option key={i} value={i}>
                {c}
              </option>
            ))}
          </Select>
        </div>
      )}
    </div>
  )
}

/** Column <select> with an optional "none" entry. Value is a column index or null. */
export function ColumnSelect({ label, columns, value, onChange, noneLabel, className }: { label: string; columns: string[]; value: number | null; onChange: (v: number | null) => void; noneLabel?: string; className?: string }) {
  return (
    <Select aria-label={label} value={value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} className={cn('h-8 text-[13px]', className)}>
      {noneLabel !== undefined ? <option value="">{noneLabel}</option> : value === null && <option value="">Choose…</option>}
      {columns.map((c, i) => (
        <option key={i} value={i}>
          {c}
        </option>
      ))}
    </Select>
  )
}

