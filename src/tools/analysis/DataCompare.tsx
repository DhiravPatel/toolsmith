import { useMemo, useState } from 'react'
import { AlertCircle, FlaskConical, GitCompare } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetPicker, useLoadFiles } from '@/components/data/DatasetPicker'
import { useDatasetHandoff } from '@/components/data/useDatasetHandoff'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button } from '@/components/ui/Button'
import { Dropzone } from '@/components/ui/Dropzone'
import { Checkbox, Input, Segmented, Select } from '@/components/ui/Field'
import { EmptyState, Notice, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDatasets } from '@/store/datasets'
import { DATA_ACCEPT } from '@/lib/data/parse'
import { sampleOrders } from '@/lib/data/sample'
import { errorMessage, formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Dataset } from '@/lib/data/types'
import { suggestKeys } from '../sheet/combine'
import { useAsyncCompute } from '../sheet/hooks'
import { FieldChips, OptionGroup, SaveDatasetButton } from './common'
import { SQL_DIALECTS, type SqlDialect } from '../database/rowsToSql'
import { syncSql } from './syncSql'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { OutputActions } from '@/components/tool/actions'
import { compareTables, comparisonTable, type RowStatus } from './compare'

const STATUS: { id: RowStatus; label: string; dot: string }[] = [
  { id: 'changed', label: 'Changed', dot: 'bg-warning' },
  { id: 'added', label: 'Added', dot: 'bg-success' },
  { id: 'removed', label: 'Removed', dot: 'bg-danger' },
  { id: 'same', label: 'Same', dot: 'bg-line-strong' },
]

/** Two versions of the sample orders with a few edits between them. */
function addExample(add: (t: { name: string; columns: string[]; rows: Dataset['rows'] }, source: string) => Dataset): [string, string] {
  const t = sampleOrders(200)
  const after = t.rows.filter((_, i) => i % 67 !== 5).map((r, i) => (i % 40 === 3 ? r.map((v, c) => (c === 10 ? 'Returned' : c === 6 ? Number(v) + 1 : v)) : [...r]))
  after.push([10999, '2025-12-31', 'India', 'Online', 'Desk Lamp', 'Office', 1, 45, 0, 45, 'Processing', 'new.customer@example.com'])
  const a = add({ ...t, name: 'orders_before' }, 'Example')
  const b = add({ ...t, name: 'orders_after', rows: after }, 'Example')
  return [a.id, b.id]
}

export default function DataCompare() {
  useDatasetHandoff()
  const datasets = useDatasets((s) => s.datasets)
  const add = useDatasets((s) => s.add)
  const { load, loading } = useLoadFiles()
  const [ids, setIds] = useState<[string | null, string | null]>([null, null])
  const example = () => setIds(addExample(add))

  const b = datasets.find((d) => d.id === ids[1]) ?? datasets.filter((d) => d.id !== ids[0]).at(-1) ?? null
  const a = datasets.find((d) => d.id === ids[0]) ?? datasets.filter((d) => d.id !== b?.id).at(-1) ?? null

  if (!a || !b)
    return (
      <ToolLayout>
        <Dropzone
          accept={DATA_ACCEPT}
          multiple
          onFiles={load}
          disabled={loading}
          title={loading ? 'Opening…' : datasets.length ? `Now open the file to compare with ${datasets[0].name}` : 'Drop two files to compare'}
          hint="An old and a new version, for example. CSV, Excel or JSON. Files never leave your browser."
          buttonLabel="Choose files"
          className="min-h-[420px] flex-1"
        >
          <Button variant="ghost" icon={<FlaskConical aria-hidden />} onClick={example}>
            Try an example
          </Button>
        </Dropzone>
      </ToolLayout>
    )
  return <Compare key={`${a.id}:${b.id}`} a={a} b={b} setA={(id) => setIds([id, b.id])} setB={(id) => setIds([a.id, id])} />
}

function Compare({ a, b, setA, setB }: { a: Dataset; b: Dataset; setA: (id: string) => void; setB: (id: string) => void }) {
  const shared = useMemo(() => a.columns.filter((c) => b.columns.includes(c)), [a, b])
  const [keys, setKeys] = useState<number[]>(() => {
    const k = suggestKeys(a.columns, b.columns)
    const name = k && a.columns[k[0]] === b.columns[k[1]] ? a.columns[k[0]] : null
    return name ? [shared.indexOf(name)] : []
  })
  const [ignore, setIgnore] = useState<number[]>([])
  const [ignoreCase, setIgnoreCase] = useToolState('ignoreCase', false)
  const [trim, setTrim] = useToolState('trim', true)
  const [show, setShow] = useState<RowStatus[]>(['changed', 'added', 'removed'])

  const [view, setView] = useState<'rows' | 'sql'>('rows')
  const [dialect, setDialect] = useToolState<SqlDialect>('dialect', 'postgresql')
  const [table, setTable] = useState(() => b.name.replace(/[-_ ]?(after|new|v?\d+)$/i, '').replace(/[^\w.]+/g, '_') || 'my_table')

  const { value: c, busy, error } = useAsyncCompute(() => compareTables(a, b, { keys: keys.map((i) => shared[i]), ignore: ignore.map((i) => shared[i]), ignoreCase, trim }), [a, b, keys, ignore, ignoreCase, trim], keys.length > 0)
  const result = useMemo(() => (c ? comparisonTable(a, b, c, show) : null), [a, b, c, show])
  const changedCells = useMemo(() => c?.rows.filter((r) => show.includes(r.status)) ?? [], [c, show])
  const sql = useMemo(() => {
    if (view !== 'sql' || !c) return { text: '', error: null }
    try {
      return { text: syncSql(a, b, c, keys.map((i) => shared[i]), table.trim() || 'my_table', dialect, show), error: null }
    } catch (e) {
      return { text: '', error: errorMessage(e) }
    }
  }, [view, a, b, c, keys, shared, table, dialect, show])
  const busiest = c ? c.perColumn.map((n, i) => ({ n, name: c.shared[i] })).filter((x) => x.n).sort((x, y) => y.n - x.n) : []

  return (
    <ToolLayout>
      <Toolbar className="gap-x-5">
        <div className="flex items-center gap-2 text-[13px] text-fg-muted">
          Before <DatasetPicker value={a.id} onChange={setA} label="Before" allowRemove={false} />
        </div>
        <div className="flex items-center gap-2 text-[13px] text-fg-muted">
          After <DatasetPicker value={b.id} onChange={setB} label="After" allowRemove={false} />
        </div>
      </Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      {!shared.length && <Notice tone="danger">These files have no column names in common, so their rows cannot be matched.</Notice>}
      {c && c.duplicateKeys > 0 && (
        <Notice tone="warning">
          {pluralize(c.duplicateKeys, 'row')} share a key with another row. They are paired in the order they appear, so add another key column if the result looks wrong.
        </Notice>
      )}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[270px_minmax(0,1fr)]">
        <Pane title="Options" fill={false} bodyClassName="space-y-5 p-4">
          <OptionGroup label="Match rows by">
            <FieldChips label="Key columns" columns={shared} value={keys} onChange={setKeys} exclude={ignore} />
          </OptionGroup>
          <OptionGroup label="Columns to ignore">
            <FieldChips label="Ignored columns" columns={shared} value={ignore} onChange={setIgnore} exclude={keys} />
          </OptionGroup>
          <div className="space-y-2">
            <Checkbox label="Ignore spaces at the ends" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
            <Checkbox label="Ignore upper and lower case" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
          </div>
          {busiest.length > 0 && (
            <OptionGroup label="Changes by column">
              <ul className="text-[13px]">
                {busiest.slice(0, 12).map((x) => (
                  <li key={x.name} className="flex justify-between gap-2 border-b border-line py-1">
                    <span className="truncate font-mono text-xs">{x.name}</span>
                    <span className="tabular-nums">{formatNumber(x.n)}</span>
                  </li>
                ))}
              </ul>
            </OptionGroup>
          )}
          {c && (c.onlyA.length > 0 || c.onlyB.length > 0) && (
            <OptionGroup label="Columns in one file only">
              <p className="text-[13px] break-words text-fg-muted">
                {c.onlyA.length > 0 && <>Before: {c.onlyA.join(', ')}. </>}
                {c.onlyB.length > 0 && <>After: {c.onlyB.join(', ')}.</>}
              </p>
            </OptionGroup>
          )}
        </Pane>
        <Pane
          title="Differences"
          meta={busy && <Spinner className="size-3.5" />}
          className="min-h-[520px]"
          actions={
            result &&
            (view === 'sql' ? (
              <OutputActions text={sql.text} fileName={`update-${table || 'table'}.sql`} sendTo={['sql-check']} />
            ) : (
              <>
                <SaveDatasetButton table={() => result} source="File comparison" />
                <ExportMenu table={result} />
              </>
            ))
          }
        >
          {!keys.length ? (
            <EmptyState icon={<GitCompare />} title="Choose how to match rows">
              Pick the column that identifies a row in both files, such as an ID or an email address.
            </EmptyState>
          ) : (
            c &&
            result && (
              <div className="absolute inset-0 flex flex-col">
                <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-line p-2" role="group" aria-label="Rows to show">
                  {STATUS.map((s) => {
                    const on = show.includes(s.id)
                    return (
                      <button key={s.id} type="button" aria-pressed={on} onClick={() => setShow(on ? show.filter((x) => x !== s.id) : [...show, s.id])} className={cn('flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px]', on ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-muted hover:bg-surface-2')}>
                        <span className={cn('size-2 rounded-full', s.dot)} aria-hidden />
                        {s.label} <span className="tabular-nums">{formatNumber(c.counts[s.id])}</span>
                      </button>
                    )
                  })}
                  <Segmented label="View" className="ml-auto" value={view} onChange={setView} options={[{ value: 'rows', label: 'Rows' }, { value: 'sql', label: 'SQL to update a table' }]} />
                </div>
                <div className="relative min-h-0 flex-1">
                  {view === 'sql' ? (
                    <SyncSql error={sql.error} text={sql.text} dialect={dialect} setDialect={setDialect} table={table} setTable={setTable} />
                  ) : result.rows.length ? (
                    <DataGrid
                      label="Differences"
                      columns={result.columns}
                      rows={result.rows}
                      cellClassName={(r, col) => {
                        const d = changedCells[r]
                        if (!d) return undefined
                        if (col >= 2 && d.changed.includes(col - 2)) return 'bg-warning-soft font-medium'
                        if (col === 0) return d.status === 'added' ? 'text-success' : d.status === 'removed' ? 'text-danger' : d.status === 'changed' ? 'text-warning' : 'text-fg-subtle'
                        return undefined
                      }}
                    />
                  ) : (
                    <EmptyState icon={<GitCompare />} title={c.counts.changed + c.counts.added + c.counts.removed ? 'Nothing selected' : 'The rows are identical'}>
                      {c.counts.changed + c.counts.added + c.counts.removed ? 'Turn on a type of row above to see it.' : `All ${formatNumber(c.counts.same)} rows match.`}
                    </EmptyState>
                  )}
                </div>
              </div>
            )
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

const PREVIEW = 200_000

function SyncSql({ text, error, dialect, setDialect, table, setTable }: { text: string; error: string | null; dialect: SqlDialect; setDialect: (d: SqlDialect) => void; table: string; setTable: (t: string) => void }) {
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-[13px] text-fg-muted">
        <span>Make</span>
        <Input aria-label="Table name" value={table} onChange={(e) => setTable(e.target.value)} className="h-8 w-44 font-mono text-[13px]" spellCheck={false} />
        <span>match the After file in</span>
        <Select aria-label="Database" value={dialect} onChange={(e) => setDialect(e.target.value as SqlDialect)} className="h-8 w-auto text-[13px]">
          {SQL_DIALECTS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </Select>
      </div>
      {error ? (
        <Notice tone="danger" className="m-3" icon={<AlertCircle />}>
          {error}
        </Notice>
      ) : !text ? (
        <EmptyState icon={<GitCompare />} title="Nothing to change">
          Turn on Changed, Added or Removed above to include those rows.
        </EmptyState>
      ) : (
        <>
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-0 overflow-auto">
              <CodeEditor label="SQL to update the table" value={text.slice(0, PREVIEW)} readOnly language="sql" />
            </div>
          </div>
          <p className="shrink-0 border-t border-line px-3.5 py-2 text-xs text-fg-muted">
            {text.length > PREVIEW && 'Showing the start only. Copy or download to get all of it. '}
            Columns that are in only one file are left out. Use the buttons above to choose which rows to include.
          </p>
        </>
      )}
    </div>
  )
}
