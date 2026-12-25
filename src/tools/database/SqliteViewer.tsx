import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Database } from 'sql.js'
import { AlertCircle, Download, FileUp, FlaskConical, HardDrive, Play, Table2, Waypoints } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { DataGrid, type SortState } from '@/components/data/DataGrid'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button } from '@/components/ui/Button'
import { Dropzone, useFilePicker } from '@/components/ui/Dropzone'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useSendTo } from '@/hooks/useHandoff'
import { useDatasets } from '@/store/datasets'
import { downloadBlob } from '@/lib/download'
import { sampleOrders } from '@/lib/data/sample'
import { compareCells } from '@/lib/data/infer'
import { errorMessage, formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Table } from '@/lib/data/types'
import { SaveDatasetButton } from '../analysis/common'
import { buildSqlite, listTables, openSqlite, quote, runSqlite, schemaSql, type SqliteTable } from './sqlite'

const ACCEPT = '.sqlite,.sqlite3,.db,.db3,.s3db'
const PAGE = 5000

export default function SqliteViewer() {
  const datasets = useDatasets((s) => s.datasets)
  const send = useSendTo()
  const [db, setDb] = useState<{ db: Database; name: string } | null>(null)
  const [tables, setTables] = useState<SqliteTable[]>([])
  const [sql, setSql] = useState('')
  const [active, setActive] = useState<string | null>(null)
  const [result, setResult] = useState<Table | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState<SortState | null>(null)
  const current = useRef<Database | null>(null)
  useEffect(() => () => current.current?.close(), [])

  const show = async (make: () => Promise<Database>, name: string) => {
    setBusy(true)
    try {
      const next = await make()
      current.current?.close()
      current.current = next
      const list = listTables(next)
      setDb({ db: next, name })
      setTables(list)
      setError(null)
      setResult(null)
      setActive(null)
      if (list[0]) open(next, list[0].name)
      else setSql('')
    } catch (e) {
      toast.error(`Could not open ${name}`, { description: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }
  const run = (d: Database, text: string, name?: string) => {
    setSort(null)
    try {
      const t = runSqlite(d, text, name)
      setResult(t)
      setError(null)
      if (!t) toast.success('Done')
      if (!/^\s*(select|with|explain|pragma)\b/i.test(text)) setTables(listTables(d))
    } catch (e) {
      setError(errorMessage(e))
      setResult(null)
    }
  }
  const open = (d: Database, name: string) => {
    const text = `SELECT * FROM ${quote(name)} LIMIT ${PAGE};`
    setSql(text)
    setActive(name)
    run(d, text, name)
  }
  const openFile = (files: File[]) => void show(() => openSqlite(files[0]), files[0].name)
  const pick = useFilePicker(openFile, { accept: ACCEPT })
  const fromDatasets = () => void show(() => buildSqlite(datasets), 'toolsmith.sqlite')

  if (!db)
    return (
      <ToolLayout>
        <Dropzone accept={ACCEPT} onFiles={openFile} disabled={busy} title={busy ? 'Opening…' : 'Drop a SQLite file'} hint="A .sqlite or .db file, such as one from a mobile app or Django. It is read in your browser and never uploaded." buttonLabel="Choose a file" className="min-h-[420px] flex-1">
          {datasets.length > 0 ? (
            <Button variant="ghost" icon={<HardDrive aria-hidden />} onClick={fromDatasets}>
              Make one from my {pluralize(datasets.length, 'open file')}
            </Button>
          ) : (
            <Button variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => void show(() => buildSqlite([sampleOrders()]), 'sample.sqlite')}>
              Try sample data
            </Button>
          )}
        </Dropzone>
      </ToolLayout>
    )

  const view = result && sort ? result.rows.map((_, i) => i).sort((a, b) => compareCells(result.rows[a][sort.col], result.rows[b][sort.col]) * (sort.dir === 'asc' ? 1 : -1)) : undefined
  const table = active ? tables.find((t) => t.name === active) : undefined
  return (
    <ToolLayout>
      <Toolbar>
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <HardDrive className="size-4 shrink-0 text-fg-subtle" aria-hidden />
          <span className="truncate">{db.name}</span>
        </span>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {datasets.length > 0 && (
            <Button size="sm" variant="ghost" onClick={fromDatasets}>
              New from my {pluralize(datasets.length, 'open file')}
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={<Waypoints aria-hidden />} onClick={() => send('sql-schema', schemaSql(db.db))}>
            Draw a diagram
          </Button>
          <Button
            size="sm"
            icon={<Download aria-hidden />}
            onClick={() => {
              downloadBlob(new Blob([db.db.export() as Uint8Array<ArrayBuffer>], { type: 'application/vnd.sqlite3' }), db.name.replace(/\.\w+$/, '') + '.sqlite')
            }}
          >
            Download database
          </Button>
          <Button size="sm" icon={<FileUp aria-hidden />} onClick={pick} loading={busy}>
            Open
          </Button>
        </div>
      </Toolbar>
      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-13rem)] lg:min-h-[560px] lg:flex-none lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Pane title="Tables" meta={<span>{tables.length}</span>} fill={false} className="max-lg:max-h-64">
          {tables.length ? (
            <ul className="py-1">
              {tables.map((t) => (
                <li key={t.name}>
                  <button type="button" aria-current={active === t.name || undefined} onClick={() => open(db.db, t.name)} className={cn('flex w-full items-center gap-2 px-3.5 py-1.5 text-left text-[13px] hover:bg-surface-2', active === t.name && 'bg-accent-soft')}>
                    <Table2 className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-mono">{t.name}</span>
                    {t.kind === 'view' && <Badge>view</Badge>}
                    <span className="text-xs text-fg-subtle tabular-nums">{t.rows === null ? '' : formatNumber(t.rows)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-[13px] text-fg-muted">This database has no tables.</p>
          )}
        </Pane>
        <div className="grid min-h-0 min-w-0 gap-3 [grid-template-rows:minmax(150px,1fr)_minmax(320px,4fr)]">
          <Pane
            title="Query"
            meta={<span className="hidden sm:inline">Changes are made to a copy. Your file stays as it was.</span>}
            actions={
              <Button size="sm" variant="accent" icon={<Play aria-hidden />} disabled={!sql.trim()} onClick={() => { setActive(null); run(db.db, sql) }}>
                Run
              </Button>
            }
          >
            <CodeEditor label="SQLite query" language="sql" value={sql} onChange={setSql} placeholder="SELECT * FROM your_table;" />
          </Pane>
          <Pane
            title="Result"
            meta={result && <span>{table?.rows && table.rows > PAGE ? `First ${formatNumber(PAGE)} of ${formatNumber(table.rows)} rows` : pluralize(result.rows.length, 'row')}</span>}
            actions={
              result && (
                <>
                  <SaveDatasetButton source={db.name} table={() => (table && table.rows && table.rows > PAGE ? runSqlite(db.db, `SELECT * FROM ${quote(table.name)}`, table.name) : result)} />
                  <ExportMenu table={() => (table && table.rows && table.rows > PAGE ? runSqlite(db.db, `SELECT * FROM ${quote(table.name)}`, table.name)! : result)} />
                </>
              )
            }
          >
            {error ? (
              <div className="p-4">
                <Notice tone="danger" icon={<AlertCircle />} title="This query failed">
                  {error}
                </Notice>
              </div>
            ) : result ? (
              <DataGrid label="Result" columns={result.columns} rows={result.rows} view={view} sort={sort} onSortChange={setSort} />
            ) : (
              <EmptyState icon={<Table2 />} title={tables.length ? 'No rows' : 'Nothing to show'}>
                Choose a table, or run a query.
              </EmptyState>
            )}
          </Pane>
        </div>
      </div>
    </ToolLayout>
  )
}
