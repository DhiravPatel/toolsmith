import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertCircle, Download } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { Button } from '@/components/ui/Button'
import { Checkbox, Field, Input, Segmented, Select } from '@/components/ui/Field'
import { Notice, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { downloadBlob } from '@/lib/download'
import { errorMessage, formatNumber, sanitizeFileName } from '@/lib/format'
import type { Dataset } from '@/lib/data/types'
import { FieldChips, NoDataset } from '../analysis/common'
import { useDatasetChoice } from '../analysis/theme'
import { sanitizeIdentifier } from '../analysis/duckdb'
import { useAsyncCompute } from '../sheet/hooks'
import { planColumns, SQL_DIALECTS, sqlParts, type DataToSqlOptions, type SqlDialect, type Statement } from './rowsToSql'

const PREVIEW_ROWS = 50
const COPY_ROWS = 50_000

export default function DataToSql() {
  const [ds, choose] = useDatasetChoice()
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a CSV, Excel or JSON file to turn it into CREATE TABLE and INSERT statements. Files never leave your browser." />
      </ToolLayout>
    )
  return <Exporter key={ds.id} ds={ds} choose={choose} />
}

function Exporter({ ds, choose }: { ds: Dataset; choose: (id: string) => void }) {
  const [dialect, setDialect] = useToolState<SqlDialect>('dialect', 'postgresql')
  const [statement, setStatement] = useToolState<Statement>('statement', 'insert')
  const [create, setCreate] = useToolState('create', true)
  const [batch, setBatch] = useToolState('batch', 500)
  const [table, setTable] = useState(() => sanitizeIdentifier(ds.name))
  const [picked, setPicked] = useState<number[] | null>(null)
  const [types, setTypes] = useState<Partial<Record<SqlDialect, Record<number, string>>>>({})

  const { value: guessed, busy } = useAsyncCompute(() => planColumns(ds, dialect), [ds, dialect])
  const auto = useMemo(() => {
    const unique = guessed?.map((c, i) => ({ ...c, i })).filter((c) => c.unique) ?? []
    const best = unique.find((c) => /(^|_)(id|uuid|key|sku|code)$/i.test(c.name)) ?? unique.find((c) => c.i === 0)
    return best ? [best.i] : []
  }, [guessed])
  const keys = picked ?? auto
  const columns = guessed?.map((c, i) => ({ ...c, type: types[dialect]?.[i]?.trim() || c.type }))
  const options: DataToSqlOptions = { dialect, table: table.trim() || 'my_table', statement, create, keys, batch }

  let preview = ''
  let error: string | null = null
  try {
    if (columns) preview = [...sqlParts(ds, columns, options, PREVIEW_ROWS)].join('')
  } catch (e) {
    error = errorMessage(e)
  }
  const cut = statement !== 'none' && ds.rows.length > PREVIEW_ROWS
  const badKeys = guessed ? keys.filter((k) => !guessed[k]?.unique) : []

  const download = () => {
    if (!columns) return
    // Many small pieces, so one huge string is never built.
    const parts: string[] = []
    let buf = ''
    for (const p of sqlParts(ds, columns, options)) {
      buf += p
      if (buf.length > 1_000_000) {
        parts.push(buf)
        buf = ''
      }
    }
    parts.push(buf)
    downloadBlob(new Blob(parts, { type: 'application/sql' }), `${sanitizeFileName(table || 'data')}.sql`)
  }
  const copyText = () => {
    if (ds.rows.length > COPY_ROWS) toast.message(`Copied the first ${formatNumber(COPY_ROWS)} rows`, { description: 'Download the file to get them all.' })
    return columns ? [...sqlParts(ds, columns, options, COPY_ROWS)].join('') : ''
  }

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <ToolbarDivider />
        <Segmented<SqlDialect> label="Database" value={dialect} onChange={setDialect} options={SQL_DIALECTS} />
      </Toolbar>
      <Panes className="lg:grid-cols-[380px_minmax(0,1fr)]">
        <Pane title="Options" fill={false} bodyClassName="space-y-4 p-4">
          <Field label="Table name" hint="Use schema.table if you need a schema.">
            {(p) => <Input {...p} value={table} onChange={(e) => setTable(e.target.value)} className="font-mono" spellCheck={false} />}
          </Field>
          <Checkbox label="Create the table" checked={create} onChange={(e) => setCreate(e.target.checked)} />
          <Field label="Then write">
            {(p) => (
              <Select {...p} value={statement} onChange={(e) => setStatement(e.target.value as Statement)}>
                <option value="insert">INSERT: add the rows</option>
                <option value="upsert">Upsert: add new rows, update existing ones</option>
                <option value="update">UPDATE: change existing rows</option>
                <option value="delete">DELETE: remove these rows</option>
                <option value="none">Nothing else</option>
              </Select>
            )}
          </Field>
          {(statement === 'insert' || statement === 'upsert') && (
            <Field label="Rows per statement" hint={dialect === 'mssql' ? 'SQL Server allows up to 1,000.' : undefined}>
              {(p) => <Input {...p} type="number" min={1} max={10000} value={batch} onChange={(e) => setBatch(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))} />}
            </Field>
          )}
          <div className="space-y-1.5">
            <p className="text-[13px] font-medium text-fg">Key columns</p>
            <p className="text-xs text-fg-subtle">These identify a row and become the primary key.</p>
            <FieldChips label="Key columns" columns={ds.columns} value={keys} onChange={setPicked} />
            {badKeys.length > 0 && <p className="text-xs text-warning">{badKeys.map((k) => ds.columns[k]).join(', ')} has empty or repeated values.{keys.length > 1 ? ' That is fine if the combination is unique.' : ' The database will reject it as a primary key.'}</p>}
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-fg">Column types</p>
            <ul className="divide-y divide-line border-y border-line">
              {(guessed ?? []).map((c, i) => (
                <li key={i} className="flex items-center gap-2 py-1">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={c.name}>
                    {c.name}
                  </span>
                  <Input aria-label={`Type of ${c.name}`} value={types[dialect]?.[i] ?? c.type} onChange={(e) => setTypes((t) => ({ ...t, [dialect]: { ...t[dialect], [i]: e.target.value } }))} className="h-7 w-40 px-2 font-mono text-xs" spellCheck={false} />
                </li>
              ))}
            </ul>
          </div>
        </Pane>
        <Pane
          title="SQL"
          meta={busy ? <Spinner className="size-3.5" /> : cut && !error && <span>Showing the first {PREVIEW_ROWS} of {formatNumber(ds.rows.length)} rows</span>}
          actions={
            <>
              <CopyButton text={copyText} disabled={!preview} />
              <Button size="sm" variant="accent" icon={<Download aria-hidden />} onClick={download} disabled={!preview || busy}>
                Download
              </Button>
            </>
          }
        >
          {error ? (
            <div className="p-4">
              <Notice tone="danger" icon={<AlertCircle />}>
                {error}
              </Notice>
            </div>
          ) : (
            <CodeEditor label="SQL" language="sql" value={preview} readOnly placeholder="Choose what to write on the left" />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
