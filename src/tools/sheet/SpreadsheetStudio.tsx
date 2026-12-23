import { useCallback, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ArrowDownUp, Brush, Columns3, Copy, Filter, PanelRightClose, PanelRightOpen, Redo2, Replace, Search, Undo2, X } from 'lucide-react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DataGrid, type SortState } from '@/components/data/DataGrid'
import { DatasetDropzone, DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Badge, Kbd, MOD_KEY } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { useHotkey } from '@/hooks/useHotkey'
import { useDatasets, useActiveDataset } from '@/store/datasets'
import { useDatasetHandoff } from '@/components/data/useDatasetHandoff'
import { inferTypes } from '@/lib/data/infer'
import { errorMessage, formatNumber } from '@/lib/format'
import type { Dataset, Table } from '@/lib/data/types'
import { historyFor, pruneHistories } from './history'
import { nextFrame, useAsyncCompute } from './hooks'
import { columnStats, computeViewAsync, computeViewSync, editCell, viewTable, type FilterSpec, type OpResult, type SortKey, type ViewSpec } from './ops'
import { CleanPanel, ColumnsPanel, DedupePanel, FilterPanel, FindPanel, PanelTabs, SortPanel, type Apply } from './StudioPanels'
import { GridCard, SaveDatasetButton } from './shared'

type Tab = 'filter' | 'sort' | 'dedupe' | 'find' | 'columns' | 'clean'

const TABS: { value: Tab; label: string; icon: ReactNode }[] = [
  { value: 'filter', label: 'Filter', icon: <Filter aria-hidden /> },
  { value: 'sort', label: 'Sort', icon: <ArrowDownUp aria-hidden /> },
  { value: 'dedupe', label: 'Dedupe', icon: <Copy aria-hidden /> },
  { value: 'find', label: 'Replace', icon: <Replace aria-hidden /> },
  { value: 'columns', label: 'Columns', icon: <Columns3 aria-hidden /> },
  { value: 'clean', label: 'Clean', icon: <Brush aria-hidden /> },
]

/** Tables up to this many cells are filtered/sorted synchronously; larger ones in chunks. */
const SYNC_CELLS = 300_000

export default function SpreadsheetStudio() {
  useDatasetHandoff()
  const datasets = useDatasets((s) => s.datasets)
  const active = useActiveDataset()
  const setActive = useDatasets((s) => s.setActive)

  useEffect(() => {
    pruneHistories(datasets.map((d) => d.id))
  }, [datasets])

  if (!active) {
    return (
      <ToolLayout>
        {datasets.length > 0 && (
          <Toolbar>
            <DatasetPicker value={null} onChange={setActive} />
          </Toolbar>
        )}
        <DatasetDropzone title="Open a CSV, Excel or JSON file" />
      </ToolLayout>
    )
  }
  return <Studio key={active.id} dataset={active} />
}

function useSheetView(table: Table, spec: ViewSpec) {
  const small = table.rows.length * Math.max(1, table.columns.length) <= SYNC_CELLS
  const sync = useMemo(() => {
    if (!small) return null
    try {
      return { view: computeViewSync(table, spec), error: null }
    } catch (e) {
      return { view: null, error: errorMessage(e) }
    }
  }, [small, table, spec])
  const [progress, setProgress] = useState(0)
  const big = useAsyncCompute(
    (cancelled) => {
      setProgress(0)
      return computeViewAsync(table, spec, cancelled, setProgress)
    },
    [table, spec],
    !small,
  )
  if (sync) return { view: sync.view, error: sync.error, computing: false, progress: 1 }
  return { view: big.value ?? null, error: big.error, computing: big.busy, progress }
}

function Studio({ dataset }: { dataset: Dataset }) {
  const update = useDatasets((s) => s.update)
  const setActive = useDatasets((s) => s.setActive)
  const history = historyFor(dataset.id)
  const [, bump] = useReducer((x: number) => x + 1, 0)
  const [busy, setBusy] = useState<string | null>(null)

  const [filter, setFilter] = useState<FilterSpec>({ conditions: [], logic: 'and', matchCase: false })
  const [sort, setSort] = useState<SortKey[]>([])
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [panelOpen, setPanelOpen] = useToolState('panelOpen', true)
  const [tab, setTab] = useToolState<Tab>('tab', 'filter')

  const table: Table = dataset
  const dFilter = useDebounced(filter, 200)
  const dSearch = useDebounced(search, table.rows.length > 100_000 ? 350 : 150)
  const spec = useMemo<ViewSpec>(() => ({ filter: dFilter, search: dSearch, sort }), [dFilter, dSearch, sort])
  const { view, error, computing, progress } = useSheetView(table, spec)
  const types = useMemo(() => inferTypes(table), [table])
  const visible = view ? view.length : table.rows.length
  const sel = selected !== null && selected < table.columns.length ? selected : null

  const stats = useAsyncCompute(() => (sel === null ? null : columnStats(table.rows, sel, view ?? undefined)), [table, sel, view], sel !== null)

  const apply: Apply = useCallback(
    async (label: string, fn: (t: Table) => OpResult) => {
      setBusy(label)
      await nextFrame()
      try {
        const current = useDatasets.getState().datasets.find((d) => d.id === dataset.id)
        if (!current) return
        const r = fn(current)
        if (r.table.rows !== current.rows || r.table.columns !== current.columns) {
          history.push({ columns: current.columns, rows: current.rows, label })
          update(dataset.id, { columns: r.table.columns, rows: r.table.rows })
          bump()
        }
        if (label !== 'Edit cell') toast.success(r.message)
      } catch (e) {
        toast.error(`${label} failed`, { description: errorMessage(e) })
      } finally {
        setBusy(null)
      }
    },
    [dataset.id, history, update],
  )

  const step = (dir: 'undo' | 'redo') => {
    const current = useDatasets.getState().datasets.find((d) => d.id === dataset.id)
    if (!current) return
    const snap = dir === 'undo' ? history.undo({ columns: current.columns, rows: current.rows }) : history.redo({ columns: current.columns, rows: current.rows })
    if (!snap) return
    update(dataset.id, { columns: snap.columns, rows: snap.rows })
    bump()
    toast(`${dir === 'undo' ? 'Undid' : 'Redid'}: ${snap.label}`)
  }
  useHotkey('mod+z', () => step('undo'), { allowInInputs: false })
  useHotkey('mod+shift+z', () => step('redo'), { allowInInputs: false })
  useHotkey('mod+y', () => step('redo'), { allowInInputs: false })

  const onRenamed = (from: string, to: string) => {
    setFilter((f) => ({ ...f, conditions: f.conditions.map((c) => (c.column === from ? { ...c, column: to } : c)) }))
    setSort((s) => s.map((k) => (k.column === from ? { ...k, column: to } : k)))
  }

  const gridSort: SortState | null = sort.length ? { col: table.columns.indexOf(sort[0].column), dir: sort[0].dir } : null
  const filtered = visible !== table.rows.length || sort.length > 0
  const panelProps = { table, selected: sel, apply, busy: busy !== null }

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={dataset.id} onChange={setActive} />
        <Badge tone={visible !== table.rows.length ? 'accent' : 'neutral'}>
          {visible !== table.rows.length ? `${formatNumber(visible)} of ${formatNumber(table.rows.length)} rows` : `${formatNumber(table.rows.length)} rows`} · {table.columns.length} columns
        </Badge>
        <div className="relative w-full min-w-40 sm:w-48">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Input aria-label="Search all cells" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search all cells…" className="h-8 pr-8 pl-8 text-[13px]" />
          {search && (
            <IconButton size="xs" label="Clear search" onClick={() => setSearch('')} className="absolute top-1/2 right-0.5 -translate-y-1/2">
              <X aria-hidden />
            </IconButton>
          )}
        </div>
        <ToolbarDivider />
        <IconButton size="sm" label={history.canUndo ? `Undo ${history.undoLabel} (${MOD_KEY}+Z)` : 'Nothing to undo'} disabled={!history.canUndo || busy !== null} onClick={() => step('undo')}>
          <Undo2 aria-hidden />
        </IconButton>
        <IconButton size="sm" label={history.canRedo ? `Redo ${history.redoLabel} (${MOD_KEY}+Shift+Z)` : 'Nothing to redo'} disabled={!history.canRedo || busy !== null} onClick={() => step('redo')}>
          <Redo2 aria-hidden />
        </IconButton>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <SaveDatasetButton source="Spreadsheet studio" label={filtered ? 'Save view' : 'Save as dataset'} table={() => viewTable(table, view, `${table.name} (edited)`)} />
          <ExportMenu table={() => viewTable(table, view)} label={filtered ? 'Export view' : 'Export'} />
          <IconButton size="sm" label={panelOpen ? 'Hide operations panel' : 'Show operations panel'} onClick={() => setPanelOpen(!panelOpen)} active={panelOpen}>
            {panelOpen ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />}
          </IconButton>
        </div>
      </Toolbar>

      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <GridCard
          busy={busy ? `${busy}…` : computing ? `Filtering${progress > 0 && progress < 1 ? ` ${Math.round(progress * 100)}%` : '…'}` : null}
          footer={<StatusBar table={table} sel={sel} types={types} stats={stats.value ?? null} statsBusy={stats.busy} />}
        >
          <DataGrid
            label={`${table.name} data`}
            columns={table.columns}
            rows={table.rows}
            view={view ?? undefined}
            types={types}
            sort={gridSort && gridSort.col >= 0 ? gridSort : null}
            onSortChange={(s) => setSort(s ? [{ column: table.columns[s.col], dir: s.dir }] : [])}
            selectedColumn={sel}
            onSelectColumn={setSelected}
            onEditCell={(r, c, v) => void apply('Edit cell', (t) => editCell(t, r, c, v))}
            highlight={dSearch.trim() || undefined}
          />
        </GridCard>

        {panelOpen && (
          <aside aria-label="Operations" className="flex max-h-[80vh] min-h-0 shrink-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card lg:max-h-none lg:w-[340px]">
            <PanelTabs value={tab} onChange={setTab} tabs={TABS} />
            <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'filter' && <FilterPanel {...panelProps} filter={filter} setFilter={setFilter} visible={visible} error={error} />}
              {tab === 'sort' && <SortPanel {...panelProps} sort={sort} setSort={setSort} />}
              {tab === 'dedupe' && <DedupePanel {...panelProps} />}
              {tab === 'find' && <FindPanel {...panelProps} />}
              {tab === 'columns' && <ColumnsPanel {...panelProps} onRenamed={onRenamed} onSelect={setSelected} />}
              {tab === 'clean' && <CleanPanel {...panelProps} />}
            </div>
          </aside>
        )}
      </div>
    </ToolLayout>
  )
}

function StatusBar({ table, sel, types, stats, statsBusy }: { table: Table; sel: number | null; types: ReturnType<typeof inferTypes>; stats: ReturnType<typeof columnStats> | null; statsBusy: boolean }) {
  if (sel === null) {
    return (
      <span className="text-fg-subtle">
        Click a column header to select it and see its stats · double-click a header to sort · double-click a cell to edit · <Kbd>{MOD_KEY}</Kbd> <Kbd>Z</Kbd> undo
      </span>
    )
  }
  const fmt = (n: number | null) => (n === null ? '—' : formatNumber(n))
  const items: [string, string][] = stats
    ? [
        ['Count', fmt(stats.count)],
        ['Empty', fmt(stats.empty)],
        ['Distinct', fmt(stats.distinct)],
        ...(stats.numeric > 0
          ? ([
              ['Min', fmt(stats.min)],
              ['Max', fmt(stats.max)],
              ['Sum', fmt(stats.sum)],
              ['Avg', fmt(stats.avg)],
            ] as [string, string][])
          : ([
              ['First', stats.minText ?? '—'],
              ['Last', stats.maxText ?? '—'],
            ] as [string, string][])),
      ]
    : []
  return (
    <>
      <span className="font-semibold text-fg">{table.columns[sel]}</span>
      <Badge>{types[sel]}</Badge>
      {statsBusy && !stats && <span>Calculating…</span>}
      {items.map(([k, v]) => (
        <span key={k} className="max-w-56 truncate">
          {k} <span className="font-mono text-fg tabular-nums">{v}</span>
        </span>
      ))}
    </>
  )
}
