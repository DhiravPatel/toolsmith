import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, ArrowDown, ArrowUp, Dices, Info, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { OutputActions } from '@/components/tool/actions'
import { Input, Segmented, Select } from '@/components/ui/Field'
import { Badge, Notice, Spinner } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, formatNumber } from '@/lib/format'
import { randomInt } from './random'
import { uuidV4 } from './ids'
import { FIELD_TYPES, MAX_ROWS, MOCK_EXT, fieldMeta, seedFrom, type Field, type FieldGroup, type FieldOptions, type FieldType, type MockFormat } from './mockLib'
import type { MockRequest, MockResponse } from './mock.worker'

const PREVIEW_CHARS = 200_000

const newField = (name: string, type: FieldType, options?: FieldOptions, nullPct = 0): Field => ({ id: uuidV4(), name, type, nullPct, options: { ...fieldMeta(type).defaults, ...options } })

const DEFAULT_FIELDS: Field[] = [
  newField('id', 'sequence'),
  newField('user_id', 'uuid'),
  newField('name', 'fullName'),
  newField('email', 'email'),
  newField('company', 'company', undefined, 10),
  newField('country', 'countryCode'),
  newField('plan', 'enum', { values: 'free, pro, team, enterprise' }),
  newField('mrr', 'price', { min: 0, max: 900 }),
  newField('active', 'boolean', { probability: 80 }),
  newField('created_at', 'datetime'),
]

const GROUPS = [...new Set(FIELD_TYPES.map((t) => t.group))] as FieldGroup[]

const SEND_TO: Record<MockFormat, string[]> = { json: ['json-formatter', 'json-csv', 'spreadsheet'], ndjson: [], csv: ['spreadsheet', 'profile', 'charts', 'pivot'], sql: ['sql-formatter'] }
const LANG = { json: 'json', ndjson: 'json', csv: 'text', sql: 'sql' } as const

export default function MockData() {
  const [fields, setFields] = useToolState<Field[]>('fields', DEFAULT_FIELDS)
  const [rows, setRows] = useToolState('rows', 100)
  const [format, setFormat] = useToolState<MockFormat>('format', 'json')
  const [table, setTable] = useToolState('table', 'users')
  const [initialSeed] = useState(() => String(randomInt(1_000_000)))
  const [seed, setSeed] = useToolState('seed', initialSeed)

  const update = (id: string, patch: Partial<Field>) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)))
  const updateOptions = (id: string, patch: FieldOptions) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, options: { ...f.options, ...patch } } : f)))
  const move = (index: number, delta: number) =>
    setFields((fs) => {
      const next = [...fs]
      const [item] = next.splice(index, 1)
      next.splice(index + delta, 0, item)
      return next
    })

  const safeRows = Math.max(1, Math.min(MAX_ROWS, Math.floor(rows) || 1))
  const request = useMemo(() => {
    const s = seed.trim()
    return { fields, rows: safeRows, seed: /^\d+$/.test(s) ? Number(s) >>> 0 : seedFrom(s), format, table }
  }, [fields, safeRows, seed, format, table])
  const debounced = useDebounced(request, safeRows > 10_000 ? 400 : 150)
  const result = useMockWorker(debounced)

  const preview = result.text.length > PREVIEW_CHARS ? `${result.text.slice(0, PREVIEW_CHARS)}\n…` : result.text

  return (
    <ToolLayout>
      <Toolbar>
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Rows
          <Input type="number" min={1} max={MAX_ROWS} value={rows} onChange={(e) => setRows(Number(e.target.value))} className="h-8 w-28" aria-label={`Row count (1–${formatNumber(MAX_ROWS)})`} />
        </label>
        <Segmented<MockFormat>
          label="Output format"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'json', label: 'JSON' },
            { value: 'ndjson', label: 'NDJSON' },
            { value: 'csv', label: 'CSV' },
            { value: 'sql', label: 'SQL INSERT' },
          ]}
        />
        {format === 'sql' && (
          <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
            Table
            <Input value={table} onChange={(e) => setTable(e.target.value)} className="h-8 w-36 font-mono text-[13px]" aria-label="SQL table name" spellCheck={false} />
          </label>
        )}
        <ToolbarDivider />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg" title="The same seed and schema always produce the same data">
          Seed
          <Input value={seed} onChange={(e) => setSeed(e.target.value)} className="h-8 w-28 font-mono text-[13px]" aria-label="Random seed (same seed gives the same data)" spellCheck={false} />
        </label>
        <Button size="sm" icon={<Dices aria-hidden />} onClick={() => setSeed(String(randomInt(1_000_000)))}>
          New seed
        </Button>
      </Toolbar>

      <Panes className="grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Pane
          title="Schema"
          meta={<span>{fields.length} fields</span>}
          actions={
            <>
              <IconButton size="sm" label="Reset to the example schema" onClick={() => setFields(DEFAULT_FIELDS.map((f) => ({ ...f, id: uuidV4() })))}>
                <RotateCcw aria-hidden />
              </IconButton>
              <Button size="xs" variant="subtle" icon={<Plus aria-hidden />} onClick={() => setFields((fs) => [...fs, newField(`field_${fs.length + 1}`, 'words')])}>
                Add field
              </Button>
            </>
          }
          fill={false}
          bodyClassName="p-3"
        >
          {fields.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-fg-muted">
              <p>No fields yet. Add one to start building your schema.</p>
              <Button size="sm" variant="primary" icon={<Plus aria-hidden />} onClick={() => setFields([newField('id', 'sequence')])}>
                Add a field
              </Button>
            </div>
          ) : (
            <ol className="space-y-2">
              {fields.map((f, i) => (
                <li key={f.id} className="rounded-xl border border-line bg-surface-2/40 p-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-5 text-center font-mono text-[11px] text-fg-subtle" aria-hidden>
                      {i + 1}
                    </span>
                    <Input value={f.name} onChange={(e) => update(f.id, { name: e.target.value })} className="h-8 min-w-0 flex-1 basis-28 font-mono text-[13px]" aria-label={`Field ${i + 1} name`} spellCheck={false} />
                    <Select value={f.type} onChange={(e) => update(f.id, { type: e.target.value as FieldType, options: { ...fieldMeta(e.target.value as FieldType).defaults } })} className="h-8 w-auto min-w-0 flex-1 basis-36 text-[13px]" aria-label={`Field ${i + 1} type`}>
                      {GROUPS.map((g) => (
                        <optgroup key={g} label={g}>
                          {FIELD_TYPES.filter((t) => t.group === g).map((t) => (
                            <option key={t.type} value={t.type}>
                              {t.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </Select>
                    <label className="flex items-center gap-1 text-xs text-fg-muted" title="Percentage of rows where this field is null">
                      <Input type="number" min={0} max={100} value={f.nullPct} onChange={(e) => update(f.id, { nullPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="h-8 w-16 text-[13px]" aria-label={`Field ${i + 1} null percentage`} />
                      % null
                    </label>
                    <div className="flex items-center">
                      <IconButton size="xs" label={`Move ${f.name || 'field'} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp aria-hidden />
                      </IconButton>
                      <IconButton size="xs" label={`Move ${f.name || 'field'} down`} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown aria-hidden />
                      </IconButton>
                      <IconButton size="xs" label={`Remove ${f.name || 'field'}`} onClick={() => setFields((fs) => fs.filter((x) => x.id !== f.id))}>
                        <Trash2 aria-hidden />
                      </IconButton>
                    </div>
                  </div>
                  <FieldOptionsRow field={f} index={i} onChange={(patch) => updateOptions(f.id, patch)} />
                </li>
              ))}
            </ol>
          )}
        </Pane>

        <Pane
          title="Output"
          meta={
            result.busy ? (
              <span className="flex items-center gap-1.5">
                <Spinner className="size-3.5" /> Generating…
              </span>
            ) : (
              result.text && (
                <>
                  <span>{formatNumber(result.rows)} rows</span>
                  <span>{formatBytes(result.bytes)}</span>
                  <Badge>{Math.max(1, Math.round(result.ms))} ms</Badge>
                </>
              )
            )
          }
          actions={<OutputActions text={result.text} fileName={`${(format === 'sql' && table.trim()) || 'mock-data'}.${MOCK_EXT[format]}`} sendTo={SEND_TO[format].length ? SEND_TO[format] : undefined} />}
          footer={
            result.text.length > PREVIEW_CHARS && (
              <span className="flex items-center gap-1.5">
                <Info className="size-3.5" aria-hidden /> Preview shows the first {formatBytes(PREVIEW_CHARS)}. Copy or download to get all {formatNumber(result.rows)} rows.
              </span>
            )
          }
        >
          {result.error ? (
            <div className="p-4">
              <Notice tone="danger" icon={<AlertCircle />} title="Could not generate data">
                {result.error}
              </Notice>
            </div>
          ) : (
            <CodeEditor label="Generated mock data" language={LANG[format]} value={fields.length ? preview : ''} readOnly placeholder="Add fields to generate data." />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function FieldOptionsRow({ field, index, onChange }: { field: Field; index: number; onChange: (patch: FieldOptions) => void }) {
  const o = field.options
  const num = (key: keyof FieldOptions, label: string, props: { min?: number; max?: number; step?: number } = {}) => (
    <label className="flex items-center gap-1.5 text-xs text-fg-muted">
      {label}
      <Input type="number" value={(o[key] as number | undefined) ?? ''} onChange={(e) => onChange({ [key]: e.target.value === '' ? undefined : Number(e.target.value) })} className="h-7 w-24 text-[13px]" aria-label={`Field ${index + 1} ${label.toLowerCase()}`} {...props} />
    </label>
  )
  const date = (key: 'from' | 'to', label: string) => (
    <label className="flex items-center gap-1.5 text-xs text-fg-muted">
      {label}
      <Input type="date" value={o[key] ?? ''} onChange={(e) => onChange({ [key]: e.target.value })} className="h-7 w-auto text-[13px]" aria-label={`Field ${index + 1} ${label.toLowerCase()} date`} />
    </label>
  )
  let content: ReactNode = null
  switch (field.type) {
    case 'sequence':
      content = num('start', 'Start at')
      break
    case 'integer':
    case 'price':
      content = (
        <>
          {num('min', 'Min')}
          {num('max', 'Max')}
        </>
      )
      break
    case 'float':
      content = (
        <>
          {num('min', 'Min')}
          {num('max', 'Max')}
          {num('decimals', 'Decimals', { min: 0, max: 10 })}
        </>
      )
      break
    case 'boolean':
      content = num('probability', '% true', { min: 0, max: 100 })
      break
    case 'date':
    case 'datetime':
      content = (
        <>
          {date('from', 'From')}
          {date('to', 'To')}
        </>
      )
      break
    case 'words':
      content = num('words', 'Words', { min: 1, max: 50 })
      break
    case 'enum':
      content = (
        <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-fg-muted">
          Values
          <Input value={o.values ?? ''} onChange={(e) => onChange({ values: e.target.value })} placeholder="comma, separated, values" className="h-7 min-w-0 flex-1 font-mono text-[13px]" aria-label={`Field ${index + 1} enum values`} spellCheck={false} />
        </label>
      )
      break
    case 'creditCard':
      content = <span className="text-xs text-fg-subtle">Luhn-valid numbers on well-known test BINs (e.g. 4242…) — not real cards.</span>
      break
  }
  if (!content) return null
  return <div className="mt-2 flex flex-wrap items-center gap-3 pl-7">{content}</div>
}

interface WorkerResult {
  text: string
  rows: number
  bytes: number
  ms: number
  busy: boolean
  error: string | null
}

function useMockWorker(req: Omit<MockRequest, 'id'>): WorkerResult {
  const worker = useRef<Worker | null>(null)
  const sent = useRef<{ id: number; req: Omit<MockRequest, 'id'> } | null>(null)
  const [state, setState] = useState<Omit<WorkerResult, 'busy'> & { req: Omit<MockRequest, 'id'> | null }>({ text: '', rows: 0, bytes: 0, ms: 0, error: null, req: null })

  useEffect(() => {
    const w = new Worker(new URL('./mock.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<MockResponse>) => {
      const res = e.data
      const current = sent.current
      if (!current || res.id !== current.id) return
      if (res.ok) setState({ text: res.text, rows: res.rows, bytes: new Blob([res.text]).size, ms: res.ms, error: null, req: current.req })
      else setState((s) => ({ ...s, error: res.error, req: current.req }))
    }
    w.onerror = (e) => setState((s) => ({ ...s, error: e.message || 'The generator crashed. Try fewer rows.', req: sent.current?.req ?? null }))
    worker.current = w
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [])

  useEffect(() => {
    const id = (sent.current?.id ?? 0) + 1
    sent.current = { id, req }
    worker.current?.postMessage({ ...req, id } satisfies MockRequest)
  }, [req])

  return { ...state, busy: state.req !== req }
}
