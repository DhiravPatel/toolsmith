import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, DatabaseZap, Download, FileArchive } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetDropzone, DatasetPicker } from '@/components/data/DatasetPicker'
import { Button, IconButton } from '@/components/ui/Button'
import { Checkbox, Input, Segmented } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { useActiveDataset, useDatasets } from '@/store/datasets'
import { downloadBlob } from '@/lib/download'
import { inferTypes } from '@/lib/data/infer'
import { toXlsx } from '@/lib/data/export'
import { errorMessage, formatNumber, sanitizeFileName } from '@/lib/format'
import type { Table } from '@/lib/data/types'
import { cn } from '@/lib/cn'
import { convertTable, DEFAULT_CONVERT } from './convert'
import { useAsyncCompute } from './hooks'
import { GROUP_WARN, chunkParts, groupParts, partIndices, partTable, type Part } from './split'
import { ColumnSelect, GridCard } from './shared'
import { zipBlob, type ZipEntry } from './zip'

type Mode = 'rows' | 'column'
type Format = 'csv' | 'xlsx' | 'json'
type XlsxMode = 'sheets' | 'files'

const EXCEL_MAX_ROWS = 1_048_575

export default function SplitSheet() {
  const dataset = useActiveDataset()
  const setActive = useDatasets((s) => s.setActive)
  if (!dataset) {
    return (
      <ToolLayout>
        <DatasetDropzone multiple={false} title="Drop a file to split" hint="CSV, TSV, Excel, ODS or JSON. Split into chunks of N rows or one file per value. Nothing is uploaded." />
      </ToolLayout>
    )
  }
  return <Splitter key={dataset.id} table={dataset} id={dataset.id} onPick={setActive} />
}

const pause = () => new Promise((r) => setTimeout(r))

function Splitter({ table, id, onPick }: { table: Table; id: string; onPick: (id: string) => void }) {
  const [mode, setMode] = useToolState<Mode>('mode', 'rows')
  const [size, setSize] = useToolState('size', 1000)
  const [col, setCol] = useState(0)
  const [ignoreCase, setIgnoreCase] = useToolState('ignoreCase', false)
  const [format, setFormat] = useToolState<Format>('format', 'csv')
  const [xlsxMode, setXlsxMode] = useToolState<XlsxMode>('xlsxMode', 'files')
  const [current, setCurrent] = useState(0)
  const [progress, setProgress] = useState<string | null>(null)

  const dSize = useDebounced(Math.max(1, Math.floor(size) || 1), 250)
  const column = Math.min(col, Math.max(0, table.columns.length - 1))
  const result = useAsyncCompute(() => (mode === 'rows' ? chunkParts(table, dSize) : groupParts(table, column, { ignoreCase, trim: true })), [table, mode, dSize, column, ignoreCase])
  const parts = result.value ?? []
  const sel = parts[Math.min(current, parts.length - 1)] as Part | undefined
  const view = useMemo(() => (sel ? partIndices(sel) : undefined), [sel])
  const types = useMemo(() => inferTypes(table), [table])
  const tooMany = mode === 'column' && parts.length > GROUP_WARN
  const tooBigForExcel = format === 'xlsx' && parts.some((p) => p.rows > EXCEL_MAX_ROWS)

  const sheetName = (p: Part, i: number) => (mode === 'column' ? p.key || '(empty)' : `Part ${i + 1}`)
  const build = (p: Part) => convertTable(partTable(table, p), format, DEFAULT_CONVERT, p.name)

  const run = async (label: string, fn: () => Promise<void>) => {
    setProgress(label)
    await pause()
    try {
      await fn()
    } catch (e) {
      toast.error('Split failed', { description: errorMessage(e) })
    } finally {
      setProgress(null)
    }
  }

  const downloadOne = (p: Part) =>
    run(`Building ${p.name}…`, async () => {
      const { blob, name } = await build(p)
      if (!downloadBlob(blob, name)) toast.error('Your browser blocked the download.')
    })

  const downloadAll = () =>
    run('Building files…', async () => {
      const base = sanitizeFileName(table.name || 'data')
      if (format === 'xlsx' && xlsxMode === 'sheets') {
        const blob = await toXlsx(parts.map((p, i) => ({ ...partTable(table, p), name: sheetName(p, i) })))
        if (!downloadBlob(blob, `${base}_split.xlsx`)) toast.error('Your browser blocked the download.')
        return
      }
      const entries: ZipEntry[] = []
      for (let i = 0; i < parts.length; i++) {
        setProgress(`Building ${i + 1} of ${parts.length}…`)
        const { blob, name } = await build(parts[i])
        entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) })
        if (i % 5 === 4) await pause()
      }
      setProgress('Zipping…')
      await pause()
      if (!downloadBlob(zipBlob(entries), `${base}_split.zip`)) toast.error('Your browser blocked the download.')
      else toast.success(`Downloaded ${parts.length} files as a ZIP`)
    })

  const addDatasets = (list: Part[]) => {
    const { add, setActive } = useDatasets.getState()
    for (const p of list) add(partTable(table, p), 'Split file')
    setActive(id)
    toast.success(list.length === 1 ? `Added “${list[0].name}” as a dataset` : `Added ${list.length} datasets`, { description: 'Available in every data tool.' })
  }

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={id} onChange={onPick} />
        <ToolbarDivider />
        <Segmented<Mode>
          label="Split by"
          value={mode}
          onChange={(m) => {
            setMode(m)
            setCurrent(0)
          }}
          options={[
            { value: 'rows', label: 'Every N rows' },
            { value: 'column', label: 'Column value' },
          ]}
        />
        {mode === 'rows' ? (
          <label className="flex items-center gap-2 text-[13px] text-fg-muted">
            Rows per file
            <Input type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-8 w-28 text-[13px]" />
          </label>
        ) : (
          <>
            <ColumnSelect label="Split by column" columns={table.columns} value={column} onChange={(v) => { setCol(v); setCurrent(0) }} className="w-48" />
            <Checkbox label="Ignore case" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
          </>
        )}
        <ToolbarDivider />
        <Segmented<Format>
          label="Output format"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'csv', label: 'CSV' },
            { value: 'xlsx', label: 'Excel' },
            { value: 'json', label: 'JSON' },
          ]}
        />
        {format === 'xlsx' && (
          <Segmented<XlsxMode>
            label="Excel output"
            value={xlsxMode}
            onChange={setXlsxMode}
            options={[
              { value: 'files', label: 'Separate files' },
              { value: 'sheets', label: 'One workbook, many sheets' },
            ]}
          />
        )}
      </Toolbar>

      {tooMany && (
        <Notice tone="warning" icon={<AlertTriangle />} title={`${formatNumber(parts.length)} groups`}>
          Splitting by “{table.columns[column]}” creates more than {GROUP_WARN} files. Check this is the column you meant — a column with mostly unique values (like an ID) gives one file per row.
        </Notice>
      )}
      {tooBigForExcel && <Notice tone="warning" icon={<AlertTriangle />}>Some parts have more than {formatNumber(EXCEL_MAX_ROWS)} rows, which is Excel’s limit per sheet. Use CSV or smaller chunks.</Notice>}

      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <section aria-label="Parts" className="flex max-h-[60vh] min-h-64 shrink-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card lg:max-h-none lg:w-[360px]">
          <header className="flex min-h-11 flex-wrap items-center gap-2 border-b border-line px-3.5 py-1.5">
            <h2 className="text-[13px] font-semibold text-fg">Parts</h2>
            <Badge tone="accent">{formatNumber(parts.length)}</Badge>
            <div className="ml-auto flex items-center gap-1">
              <Button size="xs" icon={<DatabaseZap aria-hidden />} disabled={!parts.length || progress !== null} onClick={() => addDatasets(parts)} title="Add every part to the shared datasets">
                Add all
              </Button>
              <Button size="xs" variant="primary" icon={<FileArchive aria-hidden />} loading={progress !== null} disabled={!parts.length} onClick={downloadAll}>
                {format === 'xlsx' && xlsxMode === 'sheets' ? 'Download workbook' : 'Download ZIP'}
              </Button>
            </div>
          </header>
          {progress && (
            <p className="border-b border-line bg-accent-soft px-3.5 py-1.5 text-xs text-accent-soft-fg" role="status">
              {progress}
            </p>
          )}
          <PartList parts={parts} current={Math.min(current, parts.length - 1)} onSelect={setCurrent} onDownload={downloadOne} onAdd={(p) => addDatasets([p])} busy={progress !== null} ext={format} />
        </section>

        <GridCard
          busy={result.busy ? 'Splitting…' : null}
          header={
            <>
              <h2 className="font-semibold text-fg">Preview</h2>
              {sel && (
                <span className="truncate text-xs text-fg-subtle">
                  {sel.name} · {formatNumber(sel.rows)} rows · {table.columns.length} columns
                </span>
              )}
            </>
          }
        >
          {sel ? <DataGrid label={`Preview of ${sel.name}`} columns={table.columns} rows={table.rows} view={view} types={types} /> : <p className="p-6 text-center text-sm text-fg-muted">No rows to split.</p>}
        </GridCard>
      </div>
    </ToolLayout>
  )
}

const ITEM_H = 44

function PartList({ parts, current, onSelect, onDownload, onAdd, busy, ext }: { parts: Part[]; current: number; onSelect: (i: number) => void; onDownload: (p: Part) => void; onAdd: (p: Part) => void; busy: boolean; ext: Format }) {
  const ref = useRef<HTMLDivElement>(null)
  // TanStack Virtual is used the same way as in DataGrid.
  // eslint-disable-next-line react/incompatible-library
  const v = useVirtualizer({ count: parts.length, getScrollElement: () => ref.current, estimateSize: () => ITEM_H, overscan: 8 })
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-auto" role="listbox" aria-label="Parts">
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((item) => {
          const p = parts[item.index]
          const active = item.index === current
          return (
            <div
              key={item.key}
              role="option"
              aria-selected={active}
              tabIndex={0}
              onClick={() => onSelect(item.index)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(item.index)
                }
              }}
              className={cn('absolute left-0 flex w-full cursor-pointer items-center gap-2 border-b border-line px-3.5 outline-none focus-visible:bg-surface-2', active ? 'bg-accent-soft/60' : 'hover:bg-surface-2/60')}
              style={{ height: ITEM_H, transform: `translateY(${item.start}px)` }}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[12.5px] text-fg">
                  {p.name}.{ext}
                </p>
                <p className="text-[11px] text-fg-subtle">{formatNumber(p.rows)} rows</p>
              </div>
              <IconButton size="xs" label={`Add ${p.name} as a dataset`} disabled={busy} onClick={(e) => { e.stopPropagation(); onAdd(p) }}>
                <DatabaseZap aria-hidden />
              </IconButton>
              <IconButton size="xs" label={`Download ${p.name}`} disabled={busy} onClick={(e) => { e.stopPropagation(); onDownload(p) }}>
                <Download aria-hidden />
              </IconButton>
            </div>
          )
        })}
      </div>
    </div>
  )
}
