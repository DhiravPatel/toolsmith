import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertCircle, AlignLeft, BookOpen, Bookmark, ChartColumn, ChevronRight, Database, FileText, FileUp, FlaskConical, History, ListFilter, Loader2, Play, Save, Square, Table2, Trash2, X } from 'lucide-react'
import { EditorState, Prec, type Extension } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { schemaCompletionSource } from '@codemirror/lang-sql'
import { CodeEditor, type ReactCodeMirrorRef } from '@/components/tool/CodeEditor'
import { Pane, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { SendToMenu } from '@/components/tool/actions'
import { DataGrid, type SortState } from '@/components/data/DataGrid'
import { ExportMenu } from '@/components/data/ExportMenu'
import { useLoadFiles, useLoadSample } from '@/components/data/DatasetPicker'
import { useFilePicker } from '@/components/ui/Dropzone'
import { Button, IconButton } from '@/components/ui/Button'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Badge, EmptyState, Kbd, MOD_KEY, Notice, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHotkey } from '@/hooks/useHotkey'
import { useHandoff } from '@/hooks/useHandoff'
import { useDatasets } from '@/store/datasets'
import { compareCells } from '@/lib/data/infer'
import { downloadBlob } from '@/lib/download'
import { toJson } from '@/lib/data/export'
import { DATA_ACCEPT, SPREADSHEET_EXT } from '@/lib/data/parse'
import { errorMessage, extName, formatBytes, formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Table } from '@/lib/data/types'
import {
  describeFile,
  duckErrorMessage,
  dropFile,
  DUCK_FILE_ACCEPT,
  engineReady,
  fileKind,
  fileReader,
  identForEditor,
  loadEngine,
  loadSchema,
  QueryCancelled,
  queryToParquet,
  registeredFiles,
  registerFile,
  runStatement,
  splitSql,
  syncDatasets,
  type DuckEngine,
  type DuckFile,
  type LoadProgress,
  type QueryResult,
  type SchemaColumn,
  type SchemaTable,
  type TableMapping,
} from './duckdb'
import { SaveDatasetButton } from './common'
import { fillParams, findParams } from './buildSelect'
import { QueryBuilder } from './QueryBuilder'
import { toolById } from '../registry'

const MAX_RESULT_ROWS = 1_000_000
const SEND_JSON_ROWS = 5_000
const HISTORY_MAX = 30

interface HistoryEntry {
  sql: string
  at: number
  ok: boolean
  rows?: number
  ms?: number
}

interface SavedQuery {
  name: string
  sql: string
}

/** Tools that can carry on with a query result. */
const OPEN_IN = ['charts', 'pivot', 'spreadsheet', 'profile', 'data-to-sql']

type Outcome =
  | { kind: 'rows'; result: QueryResult; ms: number; statements: number; sql: string }
  | { kind: 'done'; ms: number; statements: number }
  | { kind: 'error'; message: string; statement: number; total: number; sql: string }
  | { kind: 'cancelled' }

const DEFAULT_SQL = `-- Every loaded dataset is a table. Open the sample data, or a CSV/Parquet/JSON file.
SELECT 42 AS answer, 'Hello from DuckDB' AS greeting;`

function sampleExamples(t: string): { label: string; sql: string }[] {
  return [
    { label: 'Revenue by country', sql: `SELECT country,\n       count(*) AS orders,\n       round(sum(total), 2) AS revenue,\n       round(avg(total), 2) AS avg_order\nFROM ${t}\nGROUP BY country\nORDER BY revenue DESC;` },
    { label: 'Monthly revenue trend', sql: `SELECT strftime(date_trunc('month', CAST(order_date AS DATE)), '%Y-%m') AS month,\n       round(sum(total), 2) AS revenue,\n       count(DISTINCT customer_email) AS customers\nFROM ${t}\nGROUP BY 1\nORDER BY 1;` },
    { label: 'Top 3 products per channel (window)', sql: `SELECT * FROM (\n  SELECT channel, product, round(sum(total), 2) AS revenue,\n         rank() OVER (PARTITION BY channel ORDER BY sum(total) DESC) AS rnk\n  FROM ${t}\n  GROUP BY channel, product\n)\nWHERE rnk <= 3\nORDER BY channel, rnk;` },
    { label: 'Return rate by category', sql: `SELECT category,\n       count(*) AS orders,\n       count(*) FILTER (WHERE status = 'Returned') AS returned,\n       round(100.0 * returned / orders, 1) AS return_pct\nFROM ${t}\nGROUP BY category\nORDER BY return_pct DESC;` },
    { label: 'Pivot: revenue by category × channel', sql: `PIVOT ${t}\nON channel\nUSING round(sum(total), 0)\nGROUP BY category;` },
    { label: 'Summarize every column', sql: `SUMMARIZE ${t};` },
  ]
}

function genericExamples(t: string): { label: string; sql: string }[] {
  return [
    { label: `Preview ${t}`, sql: `SELECT * FROM ${t} LIMIT 100;` },
    { label: `Describe ${t}`, sql: `DESCRIBE ${t};` },
    { label: `Summarize ${t}`, sql: `SUMMARIZE ${t};` },
    { label: 'Count rows', sql: `SELECT count(*) AS rows FROM ${t};` },
  ]
}

const timeAgo = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

/** Lazily start DuckDB and keep its tables in sync with the shared datasets. */
function useDuck() {
  const [engine, setEngine] = useState<DuckEngine | null>(engineReady)
  const [progress, setProgress] = useState<LoadProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (engine) return
    let alive = true
    loadEngine((p) => alive && setProgress(p))
      .then((e) => alive && setEngine(e))
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [engine, attempt])

  const retry = () => {
    setError(null)
    setProgress(null)
    setAttempt((a) => a + 1)
  }
  return { engine, progress, error, retry }
}

export default function SqlWorkbench() {
  const { engine, progress, error: engineError, retry } = useDuck()
  const datasets = useDatasets((s) => s.datasets)
  const [sql, setSql] = useToolState('sql', DEFAULT_SQL)
  const [history, setHistory] = useToolState<HistoryEntry[]>('history', [])
  const [saved, setSaved] = useToolState<SavedQuery[]>('saved', [])
  const [params, setParams] = useToolState<Record<string, string>>('params', {})
  const [building, setBuilding] = useState(false)
  const [naming, setNaming] = useState<string | null>(null)
  const addDataset = useDatasets((s) => s.add)
  const navigate = useNavigate()
  const paramNames = useMemo(() => findParams(sql), [sql])
  useHandoff(setSql)

  const [mappings, setMappings] = useState<TableMapping[]>([])
  const [schema, setSchema] = useState<SchemaTable[]>([])
  const [files, setFiles] = useState<DuckFile[]>(registeredFiles)
  const [syncing, setSyncing] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [running, setRunning] = useState(false)
  const [sort, setSort] = useState<SortState | null>(null)
  const cancelled = useRef(false)
  const editor = useRef<ReactCodeMirrorRef>(null)
  const { load: loadDatasets, loading: loadingFiles } = useLoadFiles()
  const loadSample = useLoadSample()

  const refreshSchema = useCallback(async (e: DuckEngine) => {
    try {
      setSchema(await loadSchema(e))
    } catch (err) {
      toast.error('Could not read the schema', { description: errorMessage(err) })
    }
  }, [])

  // Mirror datasets into DuckDB whenever they change.
  useEffect(() => {
    if (!engine) return
    let alive = true
    const t = setTimeout(() => {
      setSyncing(true)
      syncDatasets(engine, datasets)
        .then(async (m) => {
          if (!alive) return
          setMappings(m)
          await refreshSchema(engine)
        })
        .catch((err) => toast.error('Could not load a dataset into DuckDB', { description: errorMessage(err) }))
        .finally(() => alive && setSyncing(false))
    }, 0)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [engine, datasets, refreshSchema])

  const insertText = (text: string) => {
    const view = editor.current?.view
    if (!view) {
      setSql((s) => `${s}${text}`)
      return
    }
    const { from, to } = view.state.selection.main
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true })
    view.focus()
  }

  const run = useCallback(async (only?: string) => {
    if (!engine || running) return
    const view = editor.current?.view
    const sel = view?.state.selection.main
    const text = only ?? (sel && !sel.empty ? view!.state.sliceDoc(sel.from, sel.to) : sql)
    const blank = findParams(text).filter((n) => !params[n])
    if (blank.length) {
      toast.error(`Fill in ${blank.join(' and ')} first`, { description: 'The boxes are above the query.' })
      return
    }
    const statements = splitSql(fillParams(text, params))
    if (!statements.length) {
      toast.message('Nothing to run', { description: 'Write a SQL statement first.' })
      return
    }
    cancelled.current = false
    setRunning(true)
    setSort(null)
    const t0 = performance.now()
    let last: QueryResult | null = null
    let lastSql = ''
    let i = 0
    try {
      for (; i < statements.length; i++) {
        const res = await runStatement(engine, statements[i], MAX_RESULT_ROWS, () => cancelled.current)
        if (res.columns.length) {
          last = res
          lastSql = statements[i]
        }
      }
      const ms = Math.round(performance.now() - t0)
      setOutcome(last ? { kind: 'rows', result: last, ms, statements: statements.length, sql: lastSql } : { kind: 'done', ms, statements: statements.length })
      setHistory((h) => [{ sql: text.trim(), at: Date.now(), ok: true, rows: last?.rows.length, ms }, ...h.filter((x) => x.sql !== text.trim())].slice(0, HISTORY_MAX))
    } catch (err) {
      if (err instanceof QueryCancelled || cancelled.current) setOutcome({ kind: 'cancelled' })
      else {
        setOutcome({ kind: 'error', message: duckErrorMessage(err), statement: i + 1, total: statements.length, sql: statements[i] })
        setHistory((h) => [{ sql: text.trim(), at: Date.now(), ok: false }, ...h.filter((x) => x.sql !== text.trim())].slice(0, HISTORY_MAX))
      }
    } finally {
      setRunning(false)
      // DDL may have created or dropped tables.
      void refreshSchema(engine)
    }
  }, [engine, running, sql, params, setHistory, refreshSchema])

  const formatSql = async () => {
    try {
      const { format } = await import('sql-formatter')
      setSql(format(sql, { language: 'duckdb', keywordCase: 'upper', paramTypes: { custom: [{ regex: String.raw`\{\{\s*\w+\s*\}\}` }] } }))
    } catch (err) {
      toast.error('Could not format this SQL', { description: errorMessage(err).split('\n')[0] })
    }
  }
  const saveQuery = () => {
    const name = naming?.trim()
    if (!name) return
    setSaved((q) => [{ name, sql }, ...q.filter((x) => x.name !== name)])
    setNaming(null)
    toast.success(`Saved “${name}”`)
  }

  const cancel = () => {
    if (!engine || !running) return
    cancelled.current = true
    void engine.conn.cancelSent().catch(() => false)
  }

  // Global Mod+Enter (also fires from inside the editor: the editor binding below only blocks its default action).
  useHotkey('mod+enter', () => void run())

  // Mod+Enter inside the editor, and schema-aware autocompletion.
  const completionSchema = useMemo(() => Object.fromEntries(schema.map((t) => [t.name, t.columns.map((c) => c.name)])), [schema])
  const extensions = useMemo<Extension[]>(
    () => [
      Prec.highest(
        keymap.of([
          {
            key: 'Mod-Enter',
            // Swallow CodeMirror's "insert blank line"; the window-level hotkey runs the query.
            run: () => true,
          },
        ]),
      ),
      EditorState.languageData.of(() => [{ autocomplete: schemaCompletionSource({ schema: completionSchema, upperCaseKeywords: true }) }]),
    ],
    [completionSchema],
  )

  const openFiles = async (list: File[]) => {
    const spreadsheets = list.filter((f) => SPREADSHEET_EXT.includes(extName(f.name)))
    const direct = list.filter((f) => !SPREADSHEET_EXT.includes(extName(f.name)))
    if (spreadsheets.length) await loadDatasets(spreadsheets)
    if (!direct.length) return
    let e = engine
    try {
      e ??= await loadEngine()
    } catch (err) {
      toast.error('The SQL engine is not available', { description: errorMessage(err) })
      return
    }
    for (const f of direct) {
      if (!fileKind(f.name)) {
        toast.error(`${f.name} is not a supported file type.`)
        continue
      }
      try {
        const reg = await registerFile(e, f)
        setFiles(registeredFiles())
        toast.success(`Attached ${reg.name}`, { description: `Query it with FROM '${reg.name}'` })
        if (!sql.trim() || sql === DEFAULT_SQL) setSql(`SELECT *\nFROM ${fileReader(reg)}\nLIMIT 100;`)
      } catch (err) {
        toast.error(`Could not attach ${f.name}`, { description: errorMessage(err) })
      }
    }
  }
  const pick = useFilePicker((fs) => void openFiles(fs), { accept: `${DUCK_FILE_ACCEPT},${DATA_ACCEPT},.parquet`, multiple: true })

  const sampleMapping = mappings.find((m) => m.datasetName.startsWith('sample_orders'))
  const firstTable = mappings[0]?.table ?? schema[0]?.name
  const examples = sampleMapping ? sampleExamples(sampleMapping.table) : firstTable ? genericExamples(identForEditor(firstTable)) : []

  const result = outcome?.kind === 'rows' ? outcome.result : null
  const view = useMemo(() => {
    if (!result || !sort) return undefined
    const idx = result.rows.map((_, i) => i)
    const dir = sort.dir === 'asc' ? 1 : -1
    idx.sort((a, b) => compareCells(result.rows[a][sort.col], result.rows[b][sort.col]) * dir)
    return idx
  }, [result, sort])
  const resultTable = (): Table | null => (result ? { name: 'query_result', columns: result.columns, rows: view ? view.map((i) => result.rows[i]) : result.rows } : null)
  const jsonText = () => {
    const t = resultTable()
    if (!t) return ''
    if (t.rows.length > SEND_JSON_ROWS) toast.message(`Sent the first ${formatNumber(SEND_JSON_ROWS)} of ${formatNumber(t.rows.length)} rows`)
    return toJson({ ...t, rows: t.rows.slice(0, SEND_JSON_ROWS) })
  }

  const saveParquet = async () => {
    if (!engine || outcome?.kind !== 'rows') return
    try {
      downloadBlob(await queryToParquet(engine, outcome.sql), 'query_result.parquet')
    } catch (err) {
      toast.error('Could not make a Parquet file', { description: duckErrorMessage(err).split('\n')[0] })
    }
  }
  const openIn = (tool: string) => {
    const t = resultTable()
    if (!t) return
    addDataset(t, 'SQL query')
    navigate(`/tools/${tool}`)
  }

  return (
    <ToolLayout>
      <Toolbar>
        <Button variant="accent" size="sm" icon={<Play aria-hidden />} onClick={() => void run()} disabled={!engine || running} title={`Run (${MOD_KEY}+Enter). Runs the selection if there is one.`}>
          Run
          <Kbd className="ml-1 border-transparent bg-white/20 text-current">{MOD_KEY}↵</Kbd>
        </Button>
        {running && (
          <Button size="sm" variant="danger" icon={<Square aria-hidden />} onClick={cancel}>
            Cancel
          </Button>
        )}
        <ToolbarDivider />
        <Button size="sm" variant="ghost" icon={<ListFilter aria-hidden />} onClick={() => setBuilding(true)} disabled={!schema.length} title={schema.length ? undefined : 'Open a file or the sample data first'}>
          Build a query
        </Button>
        <Button size="sm" variant="ghost" icon={<AlignLeft aria-hidden />} onClick={() => void formatSql()} disabled={!sql.trim()}>
          Format
        </Button>
        <Menu
          align="start"
          trigger={
            <Button size="sm" variant="ghost" icon={<BookOpen aria-hidden />}>
              Examples
            </Button>
          }
        >
          {examples.length ? (
            <>
              <MenuLabel>{sampleMapping ? 'Sample orders' : `Table ${firstTable}`}</MenuLabel>
              {examples.map((ex) => (
                <MenuItem key={ex.label} onSelect={() => setSql(ex.sql)}>
                  {ex.label}
                </MenuItem>
              ))}
            </>
          ) : (
            <MenuItem icon={<FlaskConical />} onSelect={() => loadSample()}>
              Load sample data for examples
            </MenuItem>
          )}
        </Menu>
        <Menu
          align="start"
          trigger={
            <Button size="sm" variant="ghost" icon={<Bookmark aria-hidden />}>
              Saved{saved.length > 0 && <span className="text-fg-subtle">{saved.length}</span>}
            </Button>
          }
        >
          <MenuItem icon={<Save />} onSelect={() => setNaming('')} disabled={!sql.trim()}>
            Save this query
          </MenuItem>
          {saved.length > 0 && (
            <>
              <MenuSeparator />
              <MenuLabel>Saved queries</MenuLabel>
              {saved.map((q) => (
                <MenuItem key={q.name} onSelect={() => setSql(q.sql)}>
                  <span className="block max-w-72 truncate">{q.name}</span>
                </MenuItem>
              ))}
              <MenuSeparator />
              {saved.some((q) => q.sql === sql) && (
                <MenuItem
                  icon={<Trash2 />}
                  danger
                  onSelect={() => {
                    const before = saved
                    setSaved(saved.filter((q) => q.sql !== sql))
                    toast('Query deleted', { action: { label: 'Undo', onClick: () => setSaved(before) } })
                  }}
                >
                  Delete “{saved.find((q) => q.sql === sql)!.name}”
                </MenuItem>
              )}
              {!saved.some((q) => q.sql === sql) && (
                <MenuItem disabled onSelect={() => {}}>
                  Open a saved query to delete it
                </MenuItem>
              )}
            </>
          )}
        </Menu>
        <Menu
          align="start"
          trigger={
            <Button size="sm" variant="ghost" icon={<History aria-hidden />}>
              History{history.length > 0 && <span className="text-fg-subtle">{history.length}</span>}
            </Button>
          }
        >
          <MenuLabel>Recent queries</MenuLabel>
          {history.length === 0 && (
            <MenuItem onSelect={() => {}} disabled>
              Queries you run appear here
            </MenuItem>
          )}
          {history.map((h) => (
            <MenuItem key={h.at} onSelect={() => setSql(h.sql)} hint={timeAgo(h.at)}>
              <span className="flex max-w-80 items-center gap-2">
                <span className={cn('size-1.5 shrink-0 rounded-full', h.ok ? 'bg-success' : 'bg-danger')} aria-label={h.ok ? 'Succeeded' : 'Failed'} />
                <span className="truncate font-mono text-[12px]">{h.sql.replace(/\s+/g, ' ')}</span>
              </span>
            </MenuItem>
          ))}
          {history.length > 0 && (
            <>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} danger onSelect={() => setHistory([])}>
                Clear history
              </MenuItem>
            </>
          )}
        </Menu>
        <div className="ml-auto flex items-center gap-2">
          {engine ? (
            <Badge tone="success">
              <Database className="size-3" aria-hidden /> DuckDB {engine.version}
            </Badge>
          ) : engineError ? (
            <Badge tone="danger">Engine failed</Badge>
          ) : (
            <Badge>
              <Loader2 className="size-3 animate-spin" aria-hidden /> Starting engine
            </Badge>
          )}
          {syncing && <Spinner className="size-4" />}
          <Button size="sm" variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => loadSample()}>
            Sample data
          </Button>
          <Button size="sm" icon={<FileUp aria-hidden />} onClick={pick} loading={loadingFiles}>
            Open file
          </Button>
        </div>
      </Toolbar>

      {!engine && !engineError && <EngineLoading progress={progress} />}
      {engineError && (
        <Notice tone="danger" icon={<AlertCircle />} title="Could not start the SQL engine">
          <div className="flex flex-wrap items-center gap-3">
            <span>{engineError} DuckDB is downloaded once from the jsDelivr CDN and then cached; check your connection.</span>
            <Button size="xs" variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        </Notice>
      )}

      {paramNames.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 border-y border-line py-2.5">
          {paramNames.map((n) => (
            <Field key={n} label={n}>
              {(p) => <Input {...p} value={params[n] ?? ''} onChange={(e) => setParams((v) => ({ ...v, [n]: e.target.value }))} className="h-8 w-44 font-mono text-[13px]" spellCheck={false} />}
            </Field>
          ))}
          <p className="pb-1.5 text-xs text-fg-subtle">Text is quoted for you, so write {'{{name}}'} without quotes.</p>
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-15rem)] lg:min-h-[560px] lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[270px_minmax(0,1fr)]">
        <SchemaSidebar
          engine={engine}
          schema={schema}
          mappings={mappings}
          files={files}
          onInsert={insertText}
          onDropFile={async (f) => {
            if (!engine) return
            await dropFile(engine, f.name).catch((err) => toast.error(errorMessage(err)))
            setFiles(registeredFiles())
          }}
          onOpen={pick}
          onSample={() => loadSample()}
        />
        <div className="grid min-h-0 min-w-0 gap-3 [grid-template-rows:minmax(200px,2fr)_minmax(280px,3fr)]">
          <Pane title="Query" meta={<span className="hidden sm:inline">Runs every statement; select text to run just that part.</span>}>
            <CodeEditor editorRef={editor} label="SQL query" language="sql" value={sql} onChange={setSql} extensions={extensions} placeholder="SELECT * FROM your_table LIMIT 100;" />
          </Pane>
          <Pane
            title="Result"
            meta={<ResultMeta outcome={outcome} running={running} />}
            actions={
              result && (
                <>
                  <Menu
                    trigger={
                      <Button size="sm" variant="ghost" icon={<ChartColumn aria-hidden />}>
                        Open in
                      </Button>
                    }
                  >
                    {OPEN_IN.map((id) => {
                      const tool = toolById(id)
                      return (
                        tool && (
                          <MenuItem key={id} icon={<tool.icon />} onSelect={() => openIn(id)}>
                            {tool.name}
                          </MenuItem>
                        )
                      )
                    })}
                  </Menu>
                  <SendToMenu text={jsonText} targets={['json-formatter']} />
                  <SaveDatasetButton table={resultTable} source="SQL query" />
                  <ExportMenu table={() => resultTable()!} extra={<MenuItem onSelect={() => void saveParquet()}>Parquet</MenuItem>} />
                </>
              )
            }
          >
            <ResultBody outcome={outcome} running={running} sort={sort} setSort={setSort} view={view} />
          </Pane>
        </div>
      </div>

      <QueryBuilder
        open={building}
        onOpenChange={setBuilding}
        schema={schema}
        onUse={(q, now) => {
          setSql(q)
          if (now) void run(q)
        }}
      />
      <Dialog
        open={naming !== null}
        onOpenChange={(o) => !o && setNaming(null)}
        size="sm"
        title="Save this query"
        footer={
          <>
            <Button onClick={() => setNaming(null)}>Cancel</Button>
            <Button variant="accent" onClick={saveQuery} disabled={!naming?.trim()}>
              Save query
            </Button>
          </>
        }
      >
        <Field label="Name" hint={saved.some((q) => q.name === naming?.trim()) ? 'This replaces the saved query with the same name.' : 'Kept in this browser.'}>
          {(p) => <Input {...p} autoFocus value={naming ?? ''} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveQuery()} placeholder="Monthly revenue" />}
        </Field>
      </Dialog>
    </ToolLayout>
  )
}

function EngineLoading({ progress }: { progress: LoadProgress | null }) {
  const pct = progress && progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : null
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl bg-info-soft px-3.5 py-2.5 text-[13px] text-info ring-1 ring-info/20 ring-inset">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span className="font-medium">{progress?.phase === 'start' ? 'Starting SQL engine…' : 'Loading SQL engine…'}</span>
      <span className="text-info/80">
        {pct !== null ? `${formatBytes(progress!.loaded)} of ${formatBytes(progress!.total)}` : progress ? formatBytes(progress.loaded) : 'First run downloads DuckDB (cached afterwards).'}
      </span>
      {pct !== null && (
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-info/15">
          <div className="h-full rounded-full bg-info transition-[width]" style={{ width: `${pct * 100}%` }} />
        </div>
      )}
    </div>
  )
}

function ResultMeta({ outcome, running }: { outcome: Outcome | null; running: boolean }) {
  if (running)
    return (
      <span className="flex items-center gap-1.5">
        <Loader2 className="size-3 animate-spin" aria-hidden /> Running…
      </span>
    )
  if (!outcome) return null
  if (outcome.kind === 'rows')
    return (
      <>
        <Badge tone="success">{pluralize(outcome.result.rows.length, 'row')}</Badge>
        {outcome.result.truncated && <Badge tone="warning">first {formatNumber(MAX_RESULT_ROWS)}</Badge>}
        <span>{formatNumber(outcome.ms)} ms</span>
        {outcome.statements > 1 && <span>· {outcome.statements} statements</span>}
      </>
    )
  if (outcome.kind === 'done')
    return (
      <>
        <Badge tone="success">OK</Badge>
        <span>{formatNumber(outcome.ms)} ms</span>
      </>
    )
  if (outcome.kind === 'cancelled') return <Badge tone="warning">Cancelled</Badge>
  return <Badge tone="danger">Error</Badge>
}

function ResultBody({ outcome, running, sort, setSort, view }: { outcome: Outcome | null; running: boolean; sort: SortState | null; setSort: (s: SortState | null) => void; view?: number[] }) {
  if (!outcome)
    return (
      <EmptyState icon={<Play />} title={running ? 'Running…' : 'Run a query'}>
        Press <Kbd>{MOD_KEY}</Kbd> <Kbd>Enter</Kbd> to run. Results appear here with export and save options.
      </EmptyState>
    )
  if (outcome.kind === 'error') {
    const [headline, ...rest] = outcome.message.split('\n')
    return (
      <div className="space-y-3 p-4">
        <Notice tone="danger" icon={<AlertCircle />} title={outcome.total > 1 ? `Statement ${outcome.statement} of ${outcome.total} failed` : 'Query failed'}>
          <p className="font-mono text-[12.5px] whitespace-pre-wrap">{headline}</p>
          {rest.length > 0 && <pre className="mt-1.5 font-mono text-[12px] whitespace-pre-wrap opacity-90">{rest.join('\n')}</pre>}
        </Notice>
        {outcome.total > 1 && <pre className="max-h-40 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-[12px] text-fg-muted">{outcome.sql}</pre>}
      </div>
    )
  }
  if (outcome.kind === 'cancelled')
    return (
      <EmptyState icon={<Square />} title="Query cancelled">
        Run it again when you're ready.
      </EmptyState>
    )
  if (outcome.kind === 'done')
    return (
      <EmptyState icon={<Table2 />} title="Done">
        {outcome.statements > 1 ? `${outcome.statements} statements ran` : 'The statement ran'} without returning rows.
      </EmptyState>
    )
  return <DataGrid label="Query result" columns={outcome.result.columns} rows={outcome.result.rows} view={view} sort={sort} onSortChange={setSort} />
}

function SchemaSidebar({
  engine,
  schema,
  mappings,
  files,
  onInsert,
  onDropFile,
  onOpen,
  onSample,
}: {
  engine: DuckEngine | null
  schema: SchemaTable[]
  mappings: TableMapping[]
  files: DuckFile[]
  onInsert: (text: string) => void
  onDropFile: (f: DuckFile) => void
  onOpen: () => void
  onSample: () => void
}) {
  const byTable = new Map(mappings.map((m) => [m.table, m]))
  return (
    <Pane title="Schema" meta={schema.length > 0 && <span>{pluralize(schema.length, 'table')}</span>} fill={false} bodyClassName="text-[13px]">
      {schema.length === 0 && files.length === 0 ? (
        <div className="space-y-3 p-4 text-[13px] text-fg-muted">
          <p>No tables yet. Datasets opened in any data tool become tables here automatically.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="xs" icon={<FileUp aria-hidden />} onClick={onOpen}>
              Open file
            </Button>
            <Button size="xs" variant="ghost" icon={<FlaskConical aria-hidden />} onClick={onSample}>
              Sample data
            </Button>
          </div>
          <p className="text-xs text-fg-subtle">CSV, Parquet and JSON files are attached directly (query them by file name, nothing is copied). Excel files load as datasets.</p>
        </div>
      ) : (
        <div className="py-1.5">
          {schema.length > 0 && <SectionLabel>Tables</SectionLabel>}
          <ul>
            {schema.map((t) => (
              <TableNode key={t.name} name={t.name} rows={byTable.get(t.name)?.rows ?? t.rows} columns={t.columns} source={byTable.get(t.name)?.datasetName} kind={t.kind} onInsert={onInsert} insertText={identForEditor(t.name)} />
            ))}
          </ul>
          {files.length > 0 && (
            <>
              <SectionLabel>Attached files</SectionLabel>
              <ul>
                {files.map((f) => (
                  <FileNode key={f.name} file={f} engine={engine} onInsert={onInsert} onDrop={() => onDropFile(f)} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Pane>
  )
}

const SectionLabel = ({ children }: { children: ReactNode }) => <div className="px-3.5 pt-2 pb-1 text-xs font-semibold text-fg-muted">{children}</div>

function ColumnList({ columns, onInsert }: { columns: SchemaColumn[]; onInsert: (t: string) => void }) {
  return (
    <ul className="mb-1 ml-[22px] border-l border-line">
      {columns.map((c) => (
        <li key={c.name}>
          <button type="button" onClick={() => onInsert(identForEditor(c.name))} className="flex w-full min-w-0 items-center gap-2 py-0.5 pr-3 pl-3 text-left hover:bg-surface-2" title={`Insert ${c.name}`}>
            <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg">{c.name}</span>
            <span className="shrink-0 font-mono text-[10.5px] text-fg-subtle uppercase">{c.type.toLowerCase().replace('character varying', 'varchar')}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function TableNode({ name, rows, columns, source, kind, onInsert, insertText }: { name: string; rows: number | null; columns: SchemaColumn[]; source?: string; kind: 'table' | 'view'; onInsert: (t: string) => void; insertText: string }) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <div className="group flex items-center pr-2">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`} onClick={() => setOpen(!open)} className="flex size-7 shrink-0 items-center justify-center text-fg-subtle hover:text-fg">
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <button type="button" onClick={() => onInsert(insertText)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded py-1 text-left hover:text-accent" title={`Insert ${name}${source ? ` (dataset “${source}”)` : ''}`}>
          <Table2 className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
          <span className="truncate font-mono text-[12.5px] font-medium">{name}</span>
          {kind === 'view' && <Badge>view</Badge>}
        </button>
        {rows !== null && <span className="shrink-0 font-mono text-[11px] text-fg-subtle tabular-nums">{formatNumber(rows)}</span>}
      </div>
      {source && source !== name && <div className="-mt-1 mb-0.5 ml-[50px] truncate text-[11px] text-fg-subtle">from “{source}”</div>}
      {open && <ColumnList columns={columns} onInsert={onInsert} />}
    </li>
  )
}

function FileNode({ file, engine, onInsert, onDrop }: { file: DuckFile; engine: DuckEngine | null; onInsert: (t: string) => void; onDrop: () => void }) {
  const [open, setOpen] = useState(false)
  const [columns, setColumns] = useState<SchemaColumn[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const toggle = () => {
    setOpen(!open)
    if (!open && !columns && engine)
      describeFile(engine, file)
        .then(setColumns)
        .catch((e) => setError(duckErrorMessage(e)))
  }
  return (
    <li>
      <div className="group flex items-center pr-1">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${file.name}`} onClick={toggle} className="flex size-7 shrink-0 items-center justify-center text-fg-subtle hover:text-fg">
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <button type="button" onClick={() => onInsert(fileReader(file))} className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left hover:text-accent" title={`Insert ${fileReader(file)}`}>
          <FileText className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
          <span className="truncate font-mono text-[12.5px]">{file.name}</span>
        </button>
        <span className="shrink-0 text-[11px] text-fg-subtle">{formatBytes(file.size)}</span>
        <IconButton size="xs" label={`Detach ${file.name}`} onClick={onDrop} className="opacity-60 group-hover:opacity-100">
          <X aria-hidden />
        </IconButton>
      </div>
      {open && (columns ? <ColumnList columns={columns} onInsert={onInsert} /> : error ? <p className="mx-3.5 mb-1 text-xs text-danger">{error}</p> : <p className="mx-9 mb-1 text-xs text-fg-subtle">Reading schema…</p>)}
    </li>
  )
}
