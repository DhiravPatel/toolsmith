import { useState } from 'react'
import { toast } from 'sonner'
import { Database, FileUp, FlaskConical, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Dropzone, useFilePicker } from '@/components/ui/Dropzone'
import { Select } from '@/components/ui/Field'
import { useDatasets } from '@/store/datasets'
import { parseFile, DATA_ACCEPT } from '@/lib/data/parse'
import { sampleOrders } from '@/lib/data/sample'
import { errorMessage, formatBytes, formatNumber } from '@/lib/format'
import type { Dataset } from '@/lib/data/types'

const MAX_FILE = 1024 * 1024 * 1024 // 1 GB — beyond this, browsers tend to run out of memory.

/** Parse files and add them as datasets. Returns the new datasets. */
export function useLoadFiles() {
  const add = useDatasets((s) => s.add)
  const [loading, setLoading] = useState(false)
  const load = async (files: File[]): Promise<Dataset[]> => {
    setLoading(true)
    const added: Dataset[] = []
    try {
      for (const file of files) {
        if (file.size > MAX_FILE) {
          toast.error(`${file.name} is ${formatBytes(file.size)}. Files up to ${formatBytes(MAX_FILE)} are supported.`)
          continue
        }
        try {
          const t0 = performance.now()
          const tables = await parseFile(file)
          for (const t of tables) {
            if (!t.columns.length) {
              toast.warning(`${t.name} is empty.`)
              continue
            }
            added.push(add(t, file.name))
          }
          const rows = tables.reduce((s, t) => s + t.rows.length, 0)
          toast.success(`Opened ${file.name}`, { description: `${formatNumber(rows)} rows in ${Math.round(performance.now() - t0)} ms` })
        } catch (e) {
          toast.error(`Could not open ${file.name}`, { description: errorMessage(e) })
        }
      }
    } finally {
      setLoading(false)
    }
    return added
  }
  return { load, loading }
}

export function useLoadSample() {
  const add = useDatasets((s) => s.add)
  return () => add(sampleOrders(), 'Sample data')
}

/** Full-size empty state: drop files or try the sample. */
export function DatasetDropzone({ multiple = true, title, hint }: { multiple?: boolean; title?: string; hint?: string }) {
  const { load, loading } = useLoadFiles()
  const sample = useLoadSample()
  return (
    <Dropzone
      accept={DATA_ACCEPT}
      multiple={multiple}
      onFiles={load}
      disabled={loading}
      title={loading ? 'Opening…' : (title ?? 'Drop CSV, Excel or JSON files')}
      hint={hint ?? 'CSV, TSV, XLSX, XLS, ODS, JSON and JSON Lines. Files are read in your browser and never uploaded.'}
      buttonLabel={multiple ? 'Choose files' : 'Choose a file'}
      className="flex-1"
    >
      <Button variant="ghost" icon={<FlaskConical aria-hidden />} onClick={sample}>
        Try sample data
      </Button>
    </Dropzone>
  )
}

/**
 * Compact picker: choose one of the loaded datasets, open another file, or
 * remove the current one.
 */
export function DatasetPicker({ value, onChange, label = 'Dataset', allowRemove = true }: { value: string | null; onChange: (id: string) => void; label?: string; allowRemove?: boolean }) {
  const datasets = useDatasets((s) => s.datasets)
  const remove = useDatasets((s) => s.remove)
  const { load, loading } = useLoadFiles()
  const pick = useFilePicker(async (files) => {
    const added = await load(files)
    if (added[0]) onChange(added[0].id)
  }, { accept: DATA_ACCEPT, multiple: true })
  const current = datasets.find((d) => d.id === value)
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Database className="size-4 shrink-0 text-fg-subtle" aria-hidden />
      <Select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className="h-8 w-auto max-w-72 min-w-40 text-[13px]">
        {!current && <option value="">Choose a dataset…</option>}
        {datasets.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name} · {formatNumber(d.rows.length)} × {d.columns.length}
          </option>
        ))}
      </Select>
      <Button size="sm" icon={<FileUp aria-hidden />} onClick={pick} loading={loading}>
        Open
      </Button>
      {allowRemove && current && (
        <IconButton size="sm" label={`Close ${current.name}`} onClick={() => remove(current.id)}>
          <Trash2 aria-hidden />
        </IconButton>
      )}
    </div>
  )
}
