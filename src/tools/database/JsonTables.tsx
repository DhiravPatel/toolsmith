import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertCircle, DatabaseZap, FileSpreadsheet, TableProperties } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { DataGrid } from '@/components/data/DataGrid'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { useDatasets } from '@/store/datasets'
import { downloadBlob } from '@/lib/download'
import { toXlsx } from '@/lib/data/export'
import { errorMessage, formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { jsonToTables, type JsonTable } from './splitJson'

const SAMPLE = JSON.stringify(
  {
    orders: [
      { id: 1001, placed: '2026-03-02', customer: { name: 'Ada Lovelace', city: 'London' }, items: [{ sku: 'KB-1', qty: 1, price: 129 }, { sku: 'MS-2', qty: 2, price: 39 }], tags: ['gift', 'express'] },
      { id: 1002, placed: '2026-03-03', customer: { name: 'Alan Turing', city: 'Manchester' }, items: [{ sku: 'MN-4', qty: 1, price: 549, discounts: [{ code: 'SPRING', percent: 10 }] }], tags: [] },
      { id: 1003, placed: '2026-03-05', customer: { name: 'Grace Hopper', city: 'New York' }, items: [{ sku: 'KB-1', qty: 3, price: 129 }], tags: ['bulk'] },
    ],
  },
  null,
  2,
)

export default function JsonTables() {
  const [input, setInput] = useToolState('input', '')
  const [active, setActive] = useState('')
  const add = useDatasets((s) => s.add)
  useHandoff(setInput)
  const text = useDebounced(input, 200)
  const result = useMemo((): { tables: JsonTable[] } | { error: string } | null => {
    const t = text.trim()
    if (!t) return null
    try {
      let value: unknown
      try {
        value = JSON.parse(t)
      } catch (e) {
        // One JSON object per line is common in logs and exports.
        const lines = t.split(/\r?\n/).filter((l) => l.trim())
        if (lines.length < 2 || !lines.every((l) => /^\s*\{.*\}\s*$/.test(l))) throw e
        value = lines.map((l) => JSON.parse(l) as unknown)
      }
      return { tables: jsonToTables(value) }
    } catch (e) {
      return { error: e instanceof SyntaxError ? `This is not valid JSON. ${e.message}` : errorMessage(e) }
    }
  }, [text])
  const tables = result && 'tables' in result ? result.tables : []
  const table = tables.find((t) => t.name === active) ?? tables[0]

  return (
    <ToolLayout>
      {result && 'error' in result && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {result.error}
        </Notice>
      )}
      <Panes className="lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Pane title="JSON" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".json,.jsonl,.ndjson,.txt" />}>
          <CodeEditor label="JSON" language="json" value={input} onChange={setInput} placeholder="Paste JSON with lists inside lists, such as an API response" />
        </Pane>
        <Pane title="Tables" meta={tables.length > 0 && <span>{tables.length}</span>} actions={table && <ExportMenu table={table} label="Export this one" />}>
          {!table ? (
            <EmptyState icon={<TableProperties />} title="One table for each list">
              Lists inside your data become their own tables, with an id that links back to the parent.
            </EmptyState>
          ) : (
            <div className="absolute inset-0 flex flex-col">
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line p-2" role="group" aria-label="Tables">
                {tables.map((t) => (
                  <button key={t.name} type="button" aria-pressed={t === table} onClick={() => setActive(t.name)} className={cn('rounded-md border px-2.5 py-1 font-mono text-xs', t === table ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-muted hover:bg-surface-2')}>
                    {t.name} <span className="text-fg-subtle tabular-nums">{formatNumber(t.rows.length)}</span>
                  </button>
                ))}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-xs text-fg-muted">
                <span className="mr-auto">{table.parent ? <><code className="font-mono text-fg">{table.parent.column}</code> points to the first column of <code className="font-mono text-fg">{table.parent.table}</code></> : 'The main table'}</span>
                <Button
                  size="xs"
                  icon={<DatabaseZap aria-hidden />}
                  onClick={() => {
                    for (const t of tables) add({ name: t.name, columns: t.columns, rows: t.rows }, 'JSON to tables')
                    toast.success(`Saved ${pluralize(tables.length, 'table')}`, { description: 'Join them in SQL on files, or open them in any data tool.' })
                  }}
                >
                  Save all as datasets
                </Button>
                <Button size="xs" icon={<FileSpreadsheet aria-hidden />} onClick={() => void toXlsx(tables).then((b) => downloadBlob(b, 'tables.xlsx')).catch((e: unknown) => toast.error('Could not make the Excel file', { description: errorMessage(e) }))}>
                  All to Excel
                </Button>
              </div>
              <div className="relative min-h-0 flex-1">
                <DataGrid key={table.name} label={table.name} columns={table.columns} rows={table.rows} />
              </div>
            </div>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
