import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertCircle, DatabaseZap, Download, FileArchive, FileSpreadsheet, Trash2, X } from 'lucide-react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { Button, IconButton } from '@/components/ui/Button'
import { Dropzone } from '@/components/ui/Dropzone'
import { Checkbox, Select, Switch } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDatasets } from '@/store/datasets'
import { DATA_ACCEPT, parseFile } from '@/lib/data/parse'
import { EXPORT_FORMATS, type ExportFormat } from '@/lib/data/export'
import { inferTypes } from '@/lib/data/infer'
import { downloadBlob } from '@/lib/download'
import { baseName, errorMessage, formatBytes, formatNumber } from '@/lib/format'
import type { Table } from '@/lib/data/types'
import { convertTable, workbook, type ConvertOptions } from './convert'
import { zipBlob, type ZipEntry } from './zip'

interface Input {
  id: string
  name: string
  size: number
  tables: Table[]
  /** Which sheets to convert (parallel to `tables`). */
  include: boolean[]
  error?: string
}

interface Output {
  blob: Blob
  name: string
}

const DELIMITERS = [
  { value: ',', label: 'Comma (,)' },
  { value: ';', label: 'Semicolon (;)' },
  { value: '\t', label: 'Tab' },
  { value: '|', label: 'Pipe (|)' },
]

const PREVIEW_ROWS = 100
let seq = 0

export default function SheetConverter() {
  const [inputs, setInputs] = useState<Input[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [format, setFormat] = useToolState<ExportFormat>('format', 'xlsx')
  const [delimiter, setDelimiter] = useToolState('delimiter', ',')
  const [bom, setBom] = useToolState('bom', true)
  const [pretty, setPretty] = useToolState('pretty', true)
  const [arrays, setArrays] = useToolState('arrays', false)
  const [combine, setCombine] = useToolState('combine', false)
  const opts: ConvertOptions = { delimiter, bom, pretty, arrays }

  const addFiles = async (files: File[]) => {
    setLoading(true)
    const added: Input[] = []
    for (const f of files) {
      try {
        const tables = (await parseFile(f)).filter((t) => t.columns.length)
        added.push({ id: `f${++seq}`, name: f.name, size: f.size, tables, include: tables.map(() => true), error: tables.length ? undefined : 'The file is empty.' })
      } catch (e) {
        added.push({ id: `f${++seq}`, name: f.name, size: f.size, tables: [], include: [], error: errorMessage(e) })
      }
    }
    setInputs((cur) => [...cur, ...added])
    setLoading(false)
  }

  /** Converted files for one input: a workbook for XLSX, else one file per included sheet. */
  const outputsFor = async (input: Input): Promise<Output[]> => {
    const sheets = input.tables.filter((_, i) => input.include[i])
    if (!sheets.length) return []
    if (format === 'xlsx') return [await workbook(sheets, baseName(input.name))]
    const out: Output[] = []
    for (const t of sheets) out.push(await convertTable(t, format, opts, sheets.length > 1 || input.tables.length > 1 ? t.name : baseName(input.name)))
    return out
  }

  /** One output downloads directly; several are bundled into a ZIP. */
  const save = async (outs: Output[], zipName: string) => {
    if (!outs.length) return
    let ok: boolean
    if (outs.length === 1) ok = downloadBlob(outs[0].blob, outs[0].name)
    else {
      const entries: ZipEntry[] = []
      for (const o of outs) entries.push({ name: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) })
      ok = downloadBlob(zipBlob(entries), zipName)
    }
    if (!ok) toast.error('Your browser blocked the download.')
  }

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    await new Promise((r) => setTimeout(r))
    try {
      await fn()
    } catch (e) {
      toast.error('Conversion failed', { description: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  const downloadInput = (input: Input) => run(`Converting ${input.name}…`, async () => save(await outputsFor(input), `${baseName(input.name)}.zip`))

  const downloadAll = () =>
    run('Converting all files…', async () => {
      const ok = inputs.filter((i) => !i.error)
      if (format === 'xlsx' && combine) {
        const sheets = ok.flatMap((i) => i.tables.filter((_, k) => i.include[k]))
        const wb = await workbook(sheets, 'combined')
        if (!downloadBlob(wb.blob, wb.name)) toast.error('Your browser blocked the download.')
        return
      }
      const outs: Output[] = []
      for (const i of ok) {
        outs.push(...(await outputsFor(i)))
        await new Promise((r) => setTimeout(r))
      }
      await save(outs, `converted_${format}.zip`)
    })

  const addAsDatasets = (input: Input) => {
    const { add, activeId, setActive } = useDatasets.getState()
    const sheets = input.tables.filter((_, i) => input.include[i])
    for (const t of sheets) add(t, input.name)
    if (activeId) setActive(activeId)
    toast.success(`Added ${sheets.length} dataset${sheets.length === 1 ? '' : 's'}`, { description: 'Open them in the spreadsheet studio, SQL, pivot or charts.' })
  }

  const totalSheets = inputs.reduce((s, i) => s + i.include.filter(Boolean).length, 0)
  const isCsv = format === 'csv' || format === 'tsv'
  const isJson = format === 'json' || format === 'ndjson'

  return (
    <ToolLayout>
      <Toolbar>
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Convert to
          <Select aria-label="Target format" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)} className="h-8 w-44 text-[13px]">
            {EXPORT_FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </label>
        {format === 'csv' && (
          <Select aria-label="CSV delimiter" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} className="h-8 w-36 text-[13px]">
            {DELIMITERS.map((d) => (
              <option key={d.label} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        )}
        {isCsv && <Switch label="UTF-8 BOM" checked={bom} onCheckedChange={setBom} className="gap-2" />}
        {format === 'json' && <Switch label="Pretty-print" checked={pretty} onCheckedChange={setPretty} className="gap-2" />}
        {isJson && <Switch label="Arrays of values" checked={arrays} onCheckedChange={setArrays} className="gap-2" />}
        {format === 'xlsx' && <Switch label="Combine into one workbook" checked={combine} onCheckedChange={setCombine} className="gap-2" />}
        {inputs.length > 0 && (
          <div className="ml-auto flex items-center gap-1.5">
            <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={() => setInputs([])}>
              Clear
            </Button>
            <ToolbarDivider />
            <Button size="sm" variant="primary" icon={format === 'xlsx' && combine ? <Download aria-hidden /> : <FileArchive aria-hidden />} loading={busy !== null} disabled={!totalSheets} onClick={downloadAll}>
              {format === 'xlsx' && combine ? 'Download workbook' : `Download all${inputs.length > 1 || totalSheets > 1 ? ' (ZIP)' : ''}`}
            </Button>
          </div>
        )}
      </Toolbar>

      {busy && (
        <p className="text-xs text-fg-muted" role="status">
          {busy}
        </p>
      )}

      <Dropzone
        accept={DATA_ACCEPT}
        multiple
        onFiles={(f) => void addFiles(f)}
        disabled={loading}
        compact={inputs.length > 0}
        title={loading ? 'Reading…' : inputs.length ? 'Add more files' : 'Drop files to convert'}
        hint={inputs.length ? undefined : 'CSV, TSV, XLSX, XLS, ODS, JSON and JSON Lines — one or many. Everything happens in your browser.'}
        className={inputs.length ? '' : 'flex-1'}
      />

      {inputs.length > 0 && (
        <div className="grid min-h-0 gap-3">
          {inputs.map((input) => (
            <InputCard
              key={input.id}
              input={input}
              format={format}
              busy={busy !== null}
              onChange={(next) => setInputs((cur) => cur.map((i) => (i.id === input.id ? next : i)))}
              onRemove={() => setInputs((cur) => cur.filter((i) => i.id !== input.id))}
              onDownload={() => void downloadInput(input)}
              onAdd={() => addAsDatasets(input)}
            />
          ))}
        </div>
      )}
    </ToolLayout>
  )
}

function InputCard({ input, format, busy, onChange, onRemove, onDownload, onAdd }: { input: Input; format: ExportFormat; busy: boolean; onChange: (i: Input) => void; onRemove: () => void; onDownload: () => void; onAdd: () => void }) {
  const [sheet, setSheet] = useState(0)
  const t = input.tables[Math.min(sheet, input.tables.length - 1)] as Table | undefined
  const preview = useMemo(() => (t ? { columns: t.columns, rows: t.rows.slice(0, PREVIEW_ROWS) } : null), [t])
  const types = useMemo(() => (t ? inferTypes({ ...t, rows: t.rows.slice(0, 2000) }) : []), [t])
  const included = input.include.filter(Boolean).length
  const ext = EXPORT_FORMATS.find((f) => f.value === format)?.label ?? format
  return (
    <section className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2">
        <FileSpreadsheet className="size-4 text-fg-subtle" aria-hidden />
        <h2 className="min-w-0 truncate text-[13px] font-semibold text-fg">{input.name}</h2>
        <span className="text-xs text-fg-subtle">{formatBytes(input.size)}</span>
        {input.tables.length > 1 && <Badge>{input.tables.length} sheets</Badge>}
        {t && (
          <span className="text-xs text-fg-subtle">
            {formatNumber(t.rows.length)} rows × {t.columns.length} columns
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {!input.error && (
            <>
              <Button size="xs" icon={<DatabaseZap aria-hidden />} onClick={onAdd} disabled={!included}>
                Add as dataset
              </Button>
              <Button size="xs" variant="primary" icon={<Download aria-hidden />} onClick={onDownload} disabled={busy || !included}>
                {ext}
              </Button>
            </>
          )}
          <IconButton size="xs" label={`Remove ${input.name}`} onClick={onRemove}>
            <Trash2 aria-hidden />
          </IconButton>
        </div>
      </header>
      {input.error ? (
        <div className="p-3">
          <Notice tone="danger" icon={<AlertCircle />} title="Could not read this file">
            {input.error}
          </Notice>
        </div>
      ) : (
        <>
          {input.tables.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line bg-surface-2/40 px-3.5 py-2">
              <span className="text-xs font-medium text-fg-muted">Sheets:</span>
              {input.tables.map((s, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <Checkbox label={<span className="text-[13px]">{s.name.split(' – ').pop()}</span>} checked={input.include[i]} onChange={(e) => onChange({ ...input, include: input.include.map((v, j) => (j === i ? e.target.checked : v)) })} />
                  <button type="button" onClick={() => setSheet(i)} className={`rounded px-1 text-[11px] ${i === sheet ? 'bg-accent-soft text-accent-soft-fg' : 'text-fg-subtle hover:text-fg'}`} aria-pressed={i === sheet}>
                    preview
                  </button>
                </div>
              ))}
            </div>
          )}
          {preview && (
            <div className="h-60">
              <DataGrid label={`Preview of ${input.name}`} columns={preview.columns} rows={preview.rows} types={types} />
            </div>
          )}
          {t && t.rows.length > PREVIEW_ROWS && <p className="border-t border-line px-3.5 py-1.5 text-xs text-fg-subtle">Showing the first {PREVIEW_ROWS} of {formatNumber(t.rows.length)} rows.</p>}
        </>
      )}
    </section>
  )
}
