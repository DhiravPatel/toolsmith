import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select } from '@/components/ui/Field'
import type { SchemaTable } from './duckdb'
import { AGGREGATES, buildSelect, FILTER_OPS, type Aggregate, type BuilderState, type FilterOp } from './buildSelect'

const fresh = (table: string): BuilderState => ({ table, columns: [], filters: [], sort: null, limit: 100 })

/** Make a SELECT by choosing columns, filters and order. */
export function QueryBuilder({ open, onOpenChange, schema, onUse }: { open: boolean; onOpenChange: (o: boolean) => void; schema: SchemaTable[]; onUse: (sql: string, run: boolean) => void }) {
  const [state, setState] = useState<BuilderState>(() => fresh(''))
  const table = schema.find((t) => t.name === state.table) ?? schema[0]
  if (!table) return null
  const s = state.table === table.name ? state : fresh(table.name)
  const set = (p: Partial<BuilderState>) => setState({ ...s, ...p })
  const types = Object.fromEntries(table.columns.map((c) => [c.name, c.type]))
  const sql = buildSelect(s, types)
  const use = (run: boolean) => {
    onUse(sql, run)
    onOpenChange(false)
  }
  const setFilter = (i: number, p: Partial<BuilderState['filters'][number]>) => set({ filters: s.filters.map((f, j) => (j === i ? { ...f, ...p } : f)) })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title="Build a query"
      description="Choose what you want to see. The SQL is written for you, and you can edit it afterwards."
      footer={
        <>
          <Button onClick={() => use(false)}>Put it in the editor</Button>
          <Button variant="accent" onClick={() => use(true)}>
            Run it
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <Field label="Table">
            {(p) => (
              <Select {...p} value={table.name} onChange={(e) => setState(fresh(e.target.value))}>
                {schema.map((t) => (
                  <option key={t.name}>{t.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <fieldset>
            <legend className="mb-1 text-[13px] font-medium text-fg">Columns</legend>
            <p className="mb-1.5 text-xs text-fg-subtle">Pick none to see them all. Adding a sum or count groups the rest.</p>
            <ul className="max-h-64 divide-y divide-line overflow-y-auto border-y border-line">
              {table.columns.map((c) => {
                const i = s.columns.findIndex((x) => x.name === c.name)
                return (
                  <li key={c.name} className="flex h-9 items-center gap-2 pr-1">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px]">
                      <input type="checkbox" className="size-4 shrink-0 accent-[var(--accent)]" checked={i >= 0} onChange={() => set({ columns: i >= 0 ? s.columns.filter((x) => x.name !== c.name) : [...s.columns, { name: c.name, agg: '' }], sort: null })} />
                      <span className="truncate font-mono text-xs">{c.name}</span>
                    </label>
                    {i >= 0 && (
                      <Select aria-label={`How to show ${c.name}`} value={s.columns[i].agg} onChange={(e) => set({ columns: s.columns.map((x, j) => (j === i ? { ...x, agg: e.target.value as Aggregate } : x)) })} className="h-7 w-36 text-xs">
                        {AGGREGATES.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </li>
                )
              })}
            </ul>
          </fieldset>
        </div>
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-fg">Only rows where</legend>
            <div className="space-y-1.5">
              {s.filters.map((f, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <Select aria-label="Filter column" value={f.column} onChange={(e) => setFilter(i, { column: e.target.value })} className="h-8 min-w-0 flex-1 text-[13px]">
                    {table.columns.map((c) => (
                      <option key={c.name}>{c.name}</option>
                    ))}
                  </Select>
                  <Select aria-label="Condition" value={f.op} onChange={(e) => setFilter(i, { op: e.target.value as FilterOp })} className="h-8 min-w-0 flex-1 text-[13px]">
                    {FILTER_OPS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  {f.op !== 'empty' && f.op !== 'not-empty' && <Input aria-label="Value" value={f.value} onChange={(e) => setFilter(i, { value: e.target.value })} className="h-8 min-w-0 flex-1 text-[13px]" />}
                  <IconButton size="sm" label="Remove this filter" onClick={() => set({ filters: s.filters.filter((_, j) => j !== i) })}>
                    <X aria-hidden />
                  </IconButton>
                </div>
              ))}
              <Button size="xs" icon={<Plus aria-hidden />} onClick={() => set({ filters: [...s.filters, { column: table.columns[0]?.name ?? '', op: '=', value: '' }] })}>
                Add a filter
              </Button>
            </div>
          </fieldset>
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <Field label="Sort by">
              {(p) => (
                <Select {...p} disabled={!s.columns.length} value={s.sort ? `${s.sort.index}:${s.sort.desc ? 'd' : 'a'}` : ''} onChange={(e) => set({ sort: e.target.value ? { index: parseInt(e.target.value), desc: e.target.value.endsWith('d') } : null })}>
                  <option value="">{s.columns.length ? 'Any order' : 'Pick columns first'}</option>
                  {s.columns.flatMap((c, i) => {
                    const agg = AGGREGATES.find((a) => a.value === c.agg)
                    const name = c.agg ? `${agg!.label.toLowerCase()} of ${c.name}` : c.name
                    return [
                      <option key={`${i}d`} value={`${i}:d`}>{`${name}, highest first`}</option>,
                      <option key={`${i}a`} value={`${i}:a`}>{`${name}, lowest first`}</option>,
                    ]
                  })}
                </Select>
              )}
            </Field>
            <Field label="Most rows to show">{(p) => <Input {...p} type="number" min={1} placeholder="No limit" value={s.limit ?? ''} onChange={(e) => set({ limit: Math.floor(Number(e.target.value)) > 0 ? Math.floor(Number(e.target.value)) : null })} />}</Field>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-fg">SQL</p>
            <pre className="max-h-56 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-xs whitespace-pre-wrap text-fg">{sql}</pre>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
