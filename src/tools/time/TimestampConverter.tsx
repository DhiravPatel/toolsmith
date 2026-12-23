import { useMemo, useState } from 'react'
import { AlertCircle, ArrowDownUp, CalendarClock, Clock, Pause, Play, Rows3 } from 'lucide-react'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton, DownloadButton, InputActions } from '@/components/tool/actions'
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Section, ValueList, ZoneSelect } from './shared'
import { useNow } from './useNow'
import { localTimeZone } from './zones'
import {
  addDuration,
  batchToCsv,
  convertBatch,
  describeDiff,
  diffDates,
  formatAll,
  isoInZone,
  parseTimestamp,
  ZERO_DURATION,
  type Duration,
  type UnitChoice,
} from './timestamp'

type View = 'convert' | 'batch' | 'diff'

const EXAMPLES = ['1773480413', '1773480413000', '2026-03-14T09:26:53Z', 'Sat, 14 Mar 2026 09:26:53 +0000', 'tomorrow +9h', '3 days ago', '+90m']

const BATCH_SAMPLE = `1773480413
1773480413123
1773480413123456
1773480413123456789
2026-03-14T09:26:53Z
2026-03-14 09:26:53
Sat, 14 Mar 2026 09:26:53 GMT
March 14, 2026 9:26 AM
not a date`

const MAX_TABLE_ROWS = 1000

export default function TimestampConverter() {
  const [view, setView] = useToolState<View>('view', 'convert')
  const [tz, setTz] = useToolState('tz', localTimeZone())
  const [unit, setUnit] = useToolState<UnitChoice>('unit', 'auto')
  const [input, setInput] = useToolState('input', '')
  const [batchInput, setBatchInput] = useToolState('batch', '')
  useHandoff((text) => {
    if (text.includes('\n')) {
      setView('batch')
      setBatchInput(text)
    } else {
      setView('convert')
      setInput(text.trim())
    }
  })

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<View>
          label="Mode"
          value={view}
          onChange={setView}
          options={[
            { value: 'convert', label: <><CalendarClock aria-hidden />Convert</> },
            { value: 'batch', label: <><Rows3 aria-hidden />Batch</> },
            { value: 'diff', label: <><ArrowDownUp aria-hidden />Difference</> },
          ]}
        />
        <ToolbarDivider />
        <ZoneSelect value={tz} onChange={setTz} className="w-full sm:w-72" />
        {view !== 'diff' && (
          <label className="flex items-center gap-2 text-xs text-fg-muted">
            <span className="whitespace-nowrap">Numeric unit</span>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as UnitChoice)} className="h-8 w-40 text-[13px]" aria-label="Numeric timestamp unit">
              <option value="auto">Auto-detect</option>
              <option value="s">Seconds</option>
              <option value="ms">Milliseconds</option>
              <option value="us">Microseconds</option>
              <option value="ns">Nanoseconds</option>
            </Select>
          </label>
        )}
      </Toolbar>

      <NowTicker tz={tz} onUse={(v) => { setView('convert'); setInput(v) }} />

      {view === 'convert' && <ConvertView input={input} setInput={setInput} tz={tz} unit={unit} />}
      {view === 'batch' && <BatchView input={batchInput} setInput={setBatchInput} tz={tz} unit={unit} />}
      {view === 'diff' && <DiffView tz={tz} />}
    </ToolLayout>
  )
}

function NowTicker({ tz, onUse }: { tz: string; onUse: (v: string) => void }) {
  const [running, setRunning] = useState(true)
  const now = useNow(250, running)
  const items = [
    { label: 'Unix seconds', value: String(Math.floor(now.getTime() / 1000)) },
    { label: 'Milliseconds', value: String(now.getTime()) },
    { label: 'ISO 8601', value: isoInZone(now, tz) },
  ]
  return (
    <div className="flex flex-wrap items-stretch gap-2 rounded-[var(--radius-card)] border border-line bg-surface p-2 shadow-card">
      <div className="flex items-center gap-2 pr-1 pl-1.5">
        <span className={cn('relative flex size-2', !running && 'opacity-40')} aria-hidden>
          {running && <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />}
          <span className="relative inline-flex size-2 rounded-full bg-success" />
        </span>
        <span className="text-[13px] font-semibold text-fg">Now</span>
      </div>
      {items.map((it) => (
        <div key={it.label} className="flex min-w-0 flex-1 basis-48 items-center gap-1 rounded-lg bg-surface-2 py-1 pr-1 pl-3 ring-1 ring-line ring-inset">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-medium tracking-wide text-fg-subtle uppercase">{it.label}</div>
            <div className="truncate font-mono text-[13px] text-fg tabular-nums" aria-live="off">{it.value}</div>
          </div>
          <CopyButton text={() => it.value} size="xs" label={`Copy ${it.label}`} />
        </div>
      ))}
      <div className="flex items-center gap-1">
        <IconButton size="sm" label={running ? 'Pause clock' : 'Resume clock'} onClick={() => setRunning((r) => !r)}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
        </IconButton>
        <Button size="sm" variant="secondary" icon={<Clock aria-hidden />} onClick={() => onUse(String(now.getTime()))}>
          Use now
        </Button>
      </div>
    </div>
  )
}

function ConvertView({ input, setInput, tz, unit }: { input: string; setInput: (v: string) => void; tz: string; unit: UnitChoice }) {
  const debounced = useDebounced(input, 60)
  const now = useNow(1000)
  const parsed = useMemo(() => (debounced.trim() ? parseTimestamp(debounced, { unit, tz }) : null), [debounced, unit, tz])
  // Relative output should tick, but the parsed instant should not drift for "now"-style input.
  const rows = useMemo(() => (parsed?.ok ? formatAll(parsed.date, tz, now) : []), [parsed, tz, now])

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Section title="Input" actions={<InputActions value={input} onChange={setInput} sample="1773480413" />} bodyClassName="space-y-4 p-3.5">
        <Field label="Timestamp or date" hint="Unix s/ms/µs/ns, ISO 8601, RFC 2822, most date strings, or relative: now, +2h, -3d, tomorrow, 3 days ago.">
          {(p) => (
            <Input
              {...p}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. 1773480413 or 2026-03-14T09:26:53Z"
              className="font-mono"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </Field>
        {parsed?.ok && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
            <span>Detected</span>
            <Badge tone="accent">{parsed.kind}</Badge>
          </div>
        )}
        {parsed && !parsed.ok && (
          <Notice tone="danger" icon={<AlertCircle />}>
            {parsed.error}
          </Notice>
        )}
        <div>
          <p className="mb-2 text-xs font-medium text-fg-muted">Try an example</p>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setInput(ex)}
                className="rounded-md bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-muted ring-1 ring-line ring-inset transition-colors hover:bg-surface-3 hover:text-fg"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      </Section>
      <Section
        title="Formats"
        meta={parsed?.ok && <span className="truncate">{tz}</span>}
        actions={parsed?.ok && <CopyButton text={() => rows.map((r) => `${r.label}: ${r.value}`).join('\n')} label="Copy all formats" />}
      >
        {parsed?.ok ? (
          <ValueList rows={rows} />
        ) : (
          <EmptyState icon={<CalendarClock />} title="Nothing to convert yet">
            Type a timestamp or date on the left, press “Use now”, or pick an example.
          </EmptyState>
        )}
      </Section>
    </div>
  )
}

function BatchView({ input, setInput, tz, unit }: { input: string; setInput: (v: string) => void; tz: string; unit: UnitChoice }) {
  const debounced = useDebounced(input, input.length > 100_000 ? 300 : 120)
  const now = useNow(60_000)
  const result = useMemo(() => (debounced.trim() ? convertBatch(debounced, { unit, tz, now }) : null), [debounced, unit, tz, now])
  const csv = () => (result ? batchToCsv(result.rows, tz) : '')
  const failed = result?.rows.filter((r) => !r.ok).length ?? 0

  return (
    <Panes>
      <Pane title="Timestamps" meta={result && <span>{pluralize(result.rows.length, 'line')}</span>} actions={<InputActions value={input} onChange={setInput} sample={BATCH_SAMPLE} accept=".txt,.csv,.log" />}>
        <Textarea
          aria-label="Timestamps, one per line"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={'One timestamp or date per line…\n1773480413\n2026-03-14T09:26:53Z'}
          className="h-full min-h-full resize-none rounded-none border-0 shadow-none focus:ring-0"
        />
      </Pane>
      <Pane
        title="Converted"
        meta={
          result && (
            <>
              <Badge tone="success">{formatNumber(result.rows.length - failed)} ok</Badge>
              {failed > 0 && <Badge tone="danger">{formatNumber(failed)} failed</Badge>}
            </>
          )
        }
        actions={
          <>
            <DownloadButton text={csv} fileName="timestamps.csv" disabled={!result?.rows.length} />
            <CopyButton text={csv} label="Copy as CSV" disabled={!result?.rows.length} />
          </>
        }
        footer={
          result &&
          (result.truncated || result.rows.length > MAX_TABLE_ROWS) && (
            <span>
              {result.truncated ? 'Only the first 10,000 lines are converted. ' : ''}
              {result.rows.length > MAX_TABLE_ROWS ? `Showing the first ${formatNumber(MAX_TABLE_ROWS)} rows; the CSV contains all of them.` : ''}
            </span>
          )
        }
      >
        {result?.rows.length ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-surface-2 text-fg-muted">
              <tr>
                {['#', 'Input', 'Unix s', 'ISO 8601 (UTC)', `In ${tz}`].map((h) => (
                  <th key={h} scope="col" className="border-b border-line px-2.5 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono">
              {result.rows.slice(0, MAX_TABLE_ROWS).map((r) => (
                <tr key={r.line} className="border-b border-line last:border-0 hover:bg-surface-2/60">
                  <td className="px-2.5 py-1.5 text-fg-subtle tabular-nums">{r.line}</td>
                  <td className="max-w-48 truncate px-2.5 py-1.5 text-fg" title={r.input}>
                    {r.input}
                  </td>
                  {r.ok ? (
                    <>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-fg tabular-nums">{r.unixS}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-fg">{r.isoUtc}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-fg">{r.zoned}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="px-2.5 py-1.5 font-sans text-danger">
                      Couldn’t read this as a date
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState icon={<Rows3 />} title="Paste timestamps to convert in bulk">
            One per line — any mix of Unix values, ISO dates and date strings. Download the result as CSV.
          </EmptyState>
        )}
      </Pane>
    </Panes>
  )
}

const DURATION_FIELDS: { key: keyof Duration; label: string }[] = [
  { key: 'years', label: 'Years' },
  { key: 'months', label: 'Months' },
  { key: 'weeks', label: 'Weeks' },
  { key: 'days', label: 'Days' },
  { key: 'hours', label: 'Hours' },
  { key: 'minutes', label: 'Minutes' },
  { key: 'seconds', label: 'Seconds' },
]

const fmtTotal = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: Math.abs(n) < 1000 ? 4 : 2 }).format(n)

function DateInput({ label, value, onChange, tz }: { label: string; value: string; onChange: (v: string) => void; tz: string }) {
  const parsed = useMemo(() => (value.trim() ? parseTimestamp(value, { tz }) : null), [value, tz])
  return (
    <Field label={label} error={parsed && !parsed.ok ? 'Not a recognised date or timestamp.' : null} hint={parsed?.ok ? isoInZone(parsed.date, tz, false) : 'Any date, timestamp or relative expression.'}>
      {(p) => <Input {...p} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" />}
    </Field>
  )
}

function DiffView({ tz }: { tz: string }) {
  const [from, setFrom] = useToolState('diffFrom', 'today')
  const [to, setTo] = useToolState('diffTo', '2027-01-01T00:00:00Z')
  const [base, setBase] = useToolState('addBase', 'now')
  const [dur, setDur] = useToolState<Duration>('addDuration', { ...ZERO_DURATION, days: 30 })
  const [op, setOp] = useToolState<'add' | 'sub'>('addOp', 'add')
  const now = useNow(1000)

  const diff = useMemo(() => {
    const a = parseTimestamp(from, { tz, now })
    const b = parseTimestamp(to, { tz, now })
    if (!a.ok || !b.ok) return null
    return diffDates(a.date, b.date, tz)
  }, [from, to, tz, now])

  const added = useMemo(() => {
    const b = parseTimestamp(base, { tz, now })
    if (!b.ok) return null
    try {
      const d = addDuration(b.date, dur, op === 'add' ? 1 : -1, tz)
      return Number.isNaN(d.getTime()) ? null : formatAll(d, tz, now).filter((r) => ['iso-zone', 'iso-utc', 'unix-s', 'human', 'relative'].includes(r.id))
    } catch {
      return null
    }
  }, [base, dur, op, tz, now])

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Section title="Difference between two dates" bodyClassName="space-y-4 p-3.5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
          <DateInput label="From" value={from} onChange={setFrom} tz={tz} />
          <IconButton
            size="sm"
            label="Swap dates"
            className="sm:mt-7"
            onClick={() => {
              setFrom(to)
              setTo(from)
            }}
          >
            <ArrowDownUp aria-hidden />
          </IconButton>
          <DateInput label="To" value={to} onChange={setTo} tz={tz} />
        </div>
        {diff ? (
          <>
            <div className="rounded-xl bg-surface-2 px-3.5 py-3 ring-1 ring-line ring-inset">
              <div className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{diff.sign < 0 ? 'Before (negative)' : 'Difference'}</div>
              <div className="mt-0.5 text-[15px] font-semibold text-fg">{describeDiff(diff)}</div>
            </div>
            <ValueList
              labelWidth="sm:w-32"
              rows={(['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds', 'milliseconds'] as const).map((k) => ({
                id: k,
                label: `Total ${k}`,
                value: fmtTotal(diff.totals[k] * diff.sign),
                mono: true,
              }))}
            />
          </>
        ) : (
          <p className="text-sm text-fg-subtle">Enter two valid dates to see the difference.</p>
        )}
      </Section>

      <Section title="Add or subtract a duration" bodyClassName="space-y-4 p-3.5">
        <DateInput label="Start date" value={base} onChange={setBase} tz={tz} />
        <Segmented<'add' | 'sub'>
          label="Operation"
          value={op}
          onChange={setOp}
          options={[
            { value: 'add', label: 'Add' },
            { value: 'sub', label: 'Subtract' },
          ]}
        />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {DURATION_FIELDS.map((f) => (
            <Field key={f.key} label={<span className="text-xs">{f.label}</span>}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={dur[f.key] || ''}
                  placeholder="0"
                  onChange={(e) => setDur((d) => ({ ...d, [f.key]: Math.max(0, Number(e.target.value) || 0) }))}
                  className="font-mono"
                />
              )}
            </Field>
          ))}
        </div>
        {added ? <div className="-mx-3.5 border-t border-line"><ValueList labelWidth="sm:w-40" rows={added} /></div> : <p className="text-sm text-fg-subtle">Enter a valid start date.</p>}
      </Section>
    </div>
  )
}
