import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { BarChart3, Plus, SplitSquareHorizontal, Trash2 } from 'lucide-react'
import { Pane, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button, IconButton } from '@/components/ui/Button'
import { Select, Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Notice, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDatasets } from '@/store/datasets'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Dataset } from '@/lib/data/types'
import { AGGS, blankLabel, computePivotAsync, pivotToTable, valueLabel, type Agg, type PivotConfig, type PivotResult, type RowSort } from './pivot'
import { ColumnSelect, FieldChips, NoDataset, OptionGroup, ProgressBar, SaveDatasetButton } from './common'
import { fmtNum, heatColor, remapColumns, useDatasetChoice, useIsDark } from './theme'

const MAX_ROWS_SHOWN = 2000
const MAX_COLS_SHOWN = 120

interface StoredValue {
  field: string | null
  agg: Agg
}

export default function PivotTable() {
  const [ds, choose] = useDatasetChoice()
  const [rowNames, setRowNames] = useToolState<string[]>('rows', [])
  const [colName, setColName] = useToolState<string | null>('column', null)
  const [values, setValues] = useToolState<StoredValue[]>('values', [{ field: null, agg: 'count' }])
  const [sort, setSort] = useToolState<RowSort>('sort', 'label-asc')
  const [heatmap, setHeatmap] = useToolState('heatmap', false)
  const [totals, setTotals] = useToolState('totals', true)
  const [decimals, setDecimals] = useToolState('decimals', 2)

  if (!ds)
    return (
      <ToolLayout>
        <NoDataset />
      </ToolLayout>
    )

  return (
    <PivotWorkspace
      ds={ds}
      choose={choose}
      state={{ rowNames, colName, values, sort, heatmap, totals, decimals }}
      set={{ setRowNames, setColName, setValues, setSort, setHeatmap, setTotals, setDecimals }}
    />
  )
}

interface State {
  rowNames: string[]
  colName: string | null
  values: StoredValue[]
  sort: RowSort
  heatmap: boolean
  totals: boolean
  decimals: number
}
interface Setters {
  setRowNames: (v: string[]) => void
  setColName: (v: string | null) => void
  setValues: (v: StoredValue[]) => void
  setSort: (v: RowSort) => void
  setHeatmap: (v: boolean) => void
  setTotals: (v: boolean) => void
  setDecimals: (v: number) => void
}

function PivotWorkspace({ ds, choose, state, set }: { ds: Dataset; choose: (id: string) => void; state: State; set: Setters }) {
  const navigate = useNavigate()
  const add = useDatasets((s) => s.add)
  const dark = useIsDark()
  const cols = ds.columns

  // Stored by name so choices survive reloads and re-opened files; resolved to indices here.
  const rows = useMemo(() => remapColumns(state.rowNames, cols), [state.rowNames, cols])
  const column = state.colName !== null && cols.includes(state.colName) ? cols.indexOf(state.colName) : null
  const values = useMemo(() => state.values.map((v) => ({ field: v.field === null ? null : cols.indexOf(v.field), agg: v.agg })).filter((v) => v.field !== -1), [state.values, cols])

  const config: PivotConfig | null = useMemo(() => (rows.length && values.length ? { rows, column, values } : null), [rows, column, values])
  const [result, setResult] = useState<{ res: PivotResult; config: PivotConfig; ds: Dataset } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const run = useRef(0)

  useEffect(() => {
    const id = ++run.current
    if (!config) return
    const big = ds.rows.length > 150_000
    computePivotAsync(ds, config, state.sort, (p) => big && id === run.current && setProgress(p), () => id !== run.current)
      .then((res) => {
        if (res && id === run.current) setResult({ res, config, ds })
      })
      .catch((e) => toast.error('Pivot failed', { description: String(e) }))
      .finally(() => id === run.current && setProgress(null))
  }, [ds, config, state.sort])

  const flat = (withTotals: boolean) => (result ? pivotToTable(result.res, result.config, result.ds.columns, `${ds.name} pivot`, withTotals) : null)

  const setValue = (i: number, patch: Partial<StoredValue>) => set.setValues(state.values.map((v, k) => (k === i ? { ...v, ...patch } : v)))

  const openInCharts = () => {
    const t = flat(false)
    if (!t) return
    add(t, 'Pivot table')
    navigate('/tools/charts')
  }

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <ToolbarDivider />
        <span className="text-xs text-fg-subtle">{formatNumber(ds.rows.length)} rows</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ExportMenu table={() => flat(state.totals)!} disabled={!result} />
          <SaveDatasetButton table={() => flat(false)} source="Pivot table" disabled={!result} />
          <Button size="sm" icon={<BarChart3 aria-hidden />} onClick={openInCharts} disabled={!result}>
            Open in chart builder
          </Button>
        </div>
      </Toolbar>

      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-15rem)] lg:min-h-[560px] lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[290px_minmax(0,1fr)]">
        <Pane title="Fields" fill={false} bodyClassName="p-3.5">
          <div className="space-y-5">
            <OptionGroup label="Rows">
              <FieldChips label="Row fields" columns={cols} value={rows} onChange={(v) => set.setRowNames(v.map((i) => cols[i]))} exclude={column !== null ? [column] : []} />
            </OptionGroup>
            <OptionGroup label="Columns">
              <ColumnSelect label="Column field" columns={cols} value={column} onChange={(v) => set.setColName(v === null ? null : cols[v])} noneLabel="None (single column)" />
            </OptionGroup>
            <OptionGroup
              label="Values"
              aside={
                <Button size="xs" variant="ghost" icon={<Plus aria-hidden />} onClick={() => set.setValues([...state.values, { field: cols[0] ?? null, agg: 'sum' }])}>
                  Add
                </Button>
              }
            >
              <ul className="space-y-2">
                {state.values.map((v, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <Select aria-label={`Aggregation ${i + 1}`} value={v.agg} onChange={(e) => {
                        const agg = e.target.value as Agg
                        setValue(i, { agg, field: agg !== 'count' && v.field === null ? (cols[0] ?? null) : v.field })
                      }} className="h-8 w-[118px] shrink-0 text-[13px]">
                      {AGGS.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label={`Value field ${i + 1}`}
                      value={v.field ?? ''}
                      onChange={(e) => setValue(i, { field: e.target.value === '' ? null : e.target.value })}
                      className="h-8 min-w-0 flex-1 text-[13px]"
                    >
                      {v.agg === 'count' && <option value="">Rows</option>}
                      {v.agg !== 'count' && v.field === null && <option value="">Choose…</option>}
                      {cols.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                    <IconButton size="sm" label={`Remove value ${i + 1}`} onClick={() => set.setValues(state.values.filter((_, k) => k !== i))} disabled={state.values.length === 1}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </OptionGroup>
            <OptionGroup label="Display">
              <div className="space-y-3">
                <Select aria-label="Sort rows" value={state.sort} onChange={(e) => set.setSort(e.target.value as RowSort)} className="h-8 text-[13px]">
                  <option value="label-asc">Rows: label A → Z</option>
                  <option value="label-desc">Rows: label Z → A</option>
                  <option value="total-desc">Rows: total, largest first</option>
                  <option value="total-asc">Rows: total, smallest first</option>
                </Select>
                <Select aria-label="Decimal places" value={String(state.decimals)} onChange={(e) => set.setDecimals(Number(e.target.value))} className="h-8 text-[13px]">
                  {[0, 1, 2, 3, 4].map((d) => (
                    <option key={d} value={d}>
                      {d} decimal place{d === 1 ? '' : 's'}
                    </option>
                  ))}
                </Select>
                <Switch label="Totals" checked={state.totals} onCheckedChange={set.setTotals} />
                <Switch label="Heatmap shading" checked={state.heatmap} onCheckedChange={set.setHeatmap} />
              </div>
            </OptionGroup>
          </div>
        </Pane>

        <Pane
          title="Pivot"
          meta={
            result && (
              <>
                <Badge>{formatNumber(result.res.rowKeys.length)} rows</Badge>
                {result.config.column !== null && <Badge>{formatNumber(result.res.colKeys.length)} columns</Badge>}
              </>
            )
          }
          actions={progress !== null && <Spinner className="mr-2 size-4" />}
        >
          {progress !== null && (
            <div className="absolute inset-x-0 top-0 z-20 px-3 pt-2">
              <ProgressBar value={progress} label="Computing pivot" />
            </div>
          )}
          {!config ? (
            <EmptyState icon={<SplitSquareHorizontal />} title="Choose at least one row field">
              Pick fields to group by on the left, then the values to aggregate. Add a column field for a cross-tab.
            </EmptyState>
          ) : result && result.config === config ? (
            <PivotGrid result={result.res} config={result.config} columns={result.ds.columns} totals={state.totals} heatmap={state.heatmap} decimals={state.decimals} dark={dark} />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Spinner />
            </div>
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

function PivotGrid({ result, config, columns, totals, heatmap, decimals, dark }: { result: PivotResult; config: PivotConfig; columns: string[]; totals: boolean; heatmap: boolean; decimals: number; dark: boolean }) {
  const vCount = config.values.length
  const multi = vCount > 1
  const hasCol = config.column !== null
  const colKeys = result.colKeys.slice(0, MAX_COLS_SHOWN)
  const shownRows = Math.min(result.rowKeys.length, MAX_ROWS_SHOWN)
  const vLabels = config.values.map((v) => valueLabel(v, columns))
  const isCount = config.values.map((v) => v.agg === 'count' || v.agg === 'countDistinct')

  // Heatmap scale per value, over body cells only.
  const ranges = useMemo(() => {
    if (!heatmap) return null
    return config.values.map((_, vi) => {
      let lo = Infinity
      let hi = -Infinity
      const take = (x: number | null) => {
        if (x === null) return
        if (x < lo) lo = x
        if (x > hi) hi = x
      }
      result.rowKeys.forEach((_, r) => (hasCol ? result.cells[r].forEach((c) => take(c[vi])) : take(result.rowTotals[r][vi])))
      return { lo, hi }
    })
  }, [heatmap, config.values, result, hasCol])

  const fmt = (x: number | null, vi: number) => (x === null ? '' : isCount[vi] ? formatNumber(x) : fmtNum(x, decimals))
  const shade = (x: number | null, vi: number) => {
    if (!ranges || x === null) return undefined
    const { lo, hi } = ranges[vi]
    const { bg, fg } = heatColor(hi === lo ? 1 : (x - lo) / (hi - lo), dark)
    return { backgroundColor: bg, color: fg }
  }

  const th = 'border-b border-r border-line bg-surface-2 px-2.5 py-1.5 text-left text-[12px] font-semibold whitespace-nowrap text-fg'
  const td = 'border-b border-r border-line px-2.5 py-1 text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums'
  const stickyCol = (k: number) => ({ left: `${k * 160}px` })

  return (
    <div className="flex h-full flex-col">
      {(result.rowKeys.length > MAX_ROWS_SHOWN || result.colKeys.length > MAX_COLS_SHOWN) && (
        <Notice tone="info" className="m-2 mb-0 rounded-lg">
          Showing {formatNumber(shownRows)} of {formatNumber(result.rowKeys.length)} rows
          {result.colKeys.length > MAX_COLS_SHOWN && ` and ${MAX_COLS_SHOWN} of ${formatNumber(result.colKeys.length)} columns`}. Export or save to get everything.
        </Notice>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="border-separate border-spacing-0 text-fg">
          <thead className="sticky top-0 z-10">
            <tr>
              {config.rows.map((r, k) => (
                <th key={r} rowSpan={hasCol && multi ? 2 : 1} className={cn(th, 'sticky z-20 w-40 max-w-40 min-w-40 truncate')} style={stickyCol(k)} title={columns[r]}>
                  {columns[r]}
                </th>
              ))}
              {hasCol
                ? colKeys.map((ck, i) => (
                    <th key={i} colSpan={vCount} className={cn(th, 'text-right')}>
                      {blankLabel(ck)}
                    </th>
                  ))
                : vLabels.map((l, i) => (
                    <th key={i} className={cn(th, 'text-right')}>
                      {l}
                    </th>
                  ))}
              {hasCol && totals && (
                <th colSpan={vCount} className={cn(th, 'bg-surface-3 text-right')}>
                  Total
                </th>
              )}
            </tr>
            {hasCol && multi && (
              <tr>
                {[...colKeys, ...(totals ? ['__total'] : [])].flatMap((_, i) =>
                  vLabels.map((l, vi) => (
                    <th key={`${i}-${vi}`} className={cn(th, 'text-right font-medium text-fg-muted', i === colKeys.length && 'bg-surface-3')}>
                      {l}
                    </th>
                  )),
                )}
              </tr>
            )}
            {hasCol && !multi && (
              <tr className="sr-only">
                <th colSpan={config.rows.length + colKeys.length + 1}>{vLabels[0]}</th>
              </tr>
            )}
          </thead>
          <tbody>
            {result.rowKeys.slice(0, shownRows).map((key, r) => (
              <tr key={r} className="hover:[&>td]:bg-surface-2/60">
                {key.map((k, i) => (
                  <th key={i} scope="row" className={cn(th, 'sticky z-[5] w-40 max-w-40 min-w-40 truncate bg-surface font-medium', (k === null || k === '') && 'text-fg-subtle italic')} style={stickyCol(i)} title={blankLabel(k)}>
                    {blankLabel(k)}
                  </th>
                ))}
                {hasCol
                  ? result.cells[r].slice(0, MAX_COLS_SHOWN).flatMap((cell, c) =>
                      cell.map((x, vi) => (
                        <td key={`${c}-${vi}`} className={td} style={shade(x, vi)}>
                          {fmt(x, vi)}
                        </td>
                      )),
                    )
                  : result.rowTotals[r].map((x, vi) => (
                      <td key={vi} className={td} style={shade(x, vi)}>
                        {fmt(x, vi)}
                      </td>
                    ))}
                {hasCol &&
                  totals &&
                  result.rowTotals[r].map((x, vi) => (
                    <td key={`t${vi}`} className={cn(td, 'bg-surface-2 font-semibold')}>
                      {fmt(x, vi)}
                    </td>
                  ))}
              </tr>
            ))}
          </tbody>
          {totals && (
            <tfoot className="sticky bottom-0 z-10">
              <tr>
                {config.rows.map((r, i) => (
                  <th key={r} scope="row" className={cn(th, 'sticky z-20 border-t border-t-line-strong bg-surface-3')} style={stickyCol(i)}>
                    {i === 0 ? 'Total' : ''}
                  </th>
                ))}
                {hasCol &&
                  result.colTotals.slice(0, MAX_COLS_SHOWN).flatMap((ct, c) =>
                    ct.map((x, vi) => (
                      <td key={`${c}-${vi}`} className={cn(td, 'border-t border-t-line-strong bg-surface-3 font-semibold')}>
                        {fmt(x, vi)}
                      </td>
                    )),
                  )}
                {result.grand.map((x, vi) => (
                  <td key={`g${vi}`} className={cn(td, 'border-t border-t-line-strong bg-surface-3 font-bold')}>
                    {fmt(x, vi)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
