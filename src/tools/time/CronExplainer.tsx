import { useMemo } from 'react'
import { AlertCircle, CalendarClock, History, ListOrdered, Power, Wand2 } from 'lucide-react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Field, Input, Segmented, Select, Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { cn } from '@/lib/cn'
import { Section, ZoneSelect } from './shared'
import { useNow } from './useNow'
import { localTimeZone } from './zones'
import { relativeTime } from './timestamp'
import {
  buildExpression,
  CHEAT_SHEET,
  cronRuns,
  DAY_NAMES,
  DEFAULT_BUILDER,
  describeCron,
  MONTH_NAMES,
  parseCron,
  PRESETS,
  type BuilderState,
  type Frequency,
  type ParsedCron,
} from './cronlib'

const FORMAT_LABEL = { '5-field': 'Standard (5 fields)', '6-field': 'With seconds (6 fields)', quartz: 'Quartz (Sunday = 1)', macro: 'Macro' } as const

export default function CronExplainer() {
  const [expr, setExpr] = useToolState('expression', '*/15 9-17 * * 1-5')
  const [use24, setUse24] = useToolState('use24Hour', true)
  const [tz, setTz] = useToolState('tz', localTimeZone())
  const [count, setCount] = useToolState('count', 10)
  const [direction, setDirection] = useToolState<'next' | 'prev'>('direction', 'next')
  useHandoff((t) => setExpr(t.trim().split('\n')[0]))

  const debounced = useDebounced(expr, 80)
  const parsed = useMemo(() => parseCron(debounced), [debounced])
  const description = useMemo(() => {
    try {
      return { text: describeCron(parsed, use24), error: null }
    } catch (e) {
      return { text: '', error: String(e).replace(/^Error:\s*/, '') }
    }
  }, [parsed, use24])

  return (
    <ToolLayout>
      <Toolbar className="items-end">
        <Field label="Cron expression" className="min-w-0 flex-1 basis-80" hint="5 fields, 6 with seconds, 7 Quartz with year, or @daily / @hourly / @weekly / @monthly / @yearly / @reboot.">
          {(p) => (
            <div className="flex items-center gap-1">
              <Input
                {...p}
                aria-invalid={!parsed.ok || undefined}
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                placeholder="*/5 * * * *"
                className="h-11 font-mono text-[15px] tracking-wide"
                spellCheck={false}
                autoComplete="off"
              />
              <InputActions value={expr} onChange={(v) => setExpr(v.trim().split('\n')[0])} sample="0 9 * * 1#1" />
              <CopyButton text={expr} label="Copy expression" disabled={!expr} />
            </div>
          )}
        </Field>
        <Switch label="24-hour" checked={use24} onCheckedChange={setUse24} className="mb-7 gap-2" />
      </Toolbar>

      {!parsed.ok && expr.trim() && (
        <Notice tone="danger" icon={<AlertCircle />} title="Invalid cron expression">
          {parsed.error}
        </Notice>
      )}
      {parsed.ok && description.error && (
        <Notice tone="warning" icon={<AlertCircle />} title="Couldn’t describe this expression">
          {description.error}
        </Notice>
      )}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <DescriptionCard parsed={parsed} description={description.text} />
          {parsed.ok && !parsed.reboot && <BreakdownTable parsed={parsed} />}
          <Builder onPick={setExpr} current={expr} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <RunsCard parsed={parsed} tz={tz} setTz={setTz} count={count} setCount={setCount} direction={direction} setDirection={setDirection} />
          <CheatSheet />
        </div>
      </div>
    </ToolLayout>
  )
}

function DescriptionCard({ parsed, description }: { parsed: ParsedCron; description: string }) {
  return (
    <Section title="In plain English" meta={parsed.ok && <Badge tone="accent">{FORMAT_LABEL[parsed.format]}</Badge>} actions={<CopyButton text={description} disabled={!description} label="Copy description" />}>
      <div className="px-3.5 py-4">
        {parsed.ok ? (
          <p className="flex items-start gap-2 text-lg leading-snug font-semibold text-fg">
            {parsed.reboot && <Power className="mt-1 size-4 shrink-0 text-accent" aria-hidden />}
            {description || '—'}
          </p>
        ) : (
          <p className="text-sm text-fg-subtle">Enter a valid expression to see what it means.</p>
        )}
        {parsed.ok && parsed.format === 'macro' && !parsed.reboot && (
          <p className="mt-1.5 font-mono text-xs text-fg-muted">
            {parsed.expression} = {parsed.expanded}
          </p>
        )}
      </div>
    </Section>
  )
}

function BreakdownTable({ parsed }: { parsed: Extract<ParsedCron, { ok: true; reboot?: false }> }) {
  return (
    <Section title="Fields">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-surface-2 text-xs text-fg-muted">
            <tr>
              <th scope="col" className="px-3.5 py-2 font-medium">Field</th>
              <th scope="col" className="px-3 py-2 font-medium">Value</th>
              <th scope="col" className="px-3 py-2 font-medium">Meaning</th>
              <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">Allowed</th>
            </tr>
          </thead>
          <tbody>
            {parsed.fields.map((f) => (
              <tr key={f.key} className="border-t border-line">
                <td className="px-3.5 py-2 whitespace-nowrap text-fg-muted">{f.spec.label}</td>
                <td className="px-3 py-2">
                  <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-[var(--syn-number)] ring-1 ring-line ring-inset">{f.raw}</code>
                </td>
                <td className="min-w-40 px-3 py-2 text-fg">{f.meaning}</td>
                <td className="hidden px-3 py-2 font-mono text-[11px] whitespace-nowrap text-fg-subtle sm:table-cell">
                  {f.key === 'dayOfWeek' && parsed.quartz ? '1–7 (1 = Sun) or SUN–SAT  * , - / ? L #' : f.spec.allowed}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  )
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function formatRun(d: Date, tz: string, seconds: boolean) {
  const key = `${tz}|${seconds}`
  let f = fmtCache.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hourCycle: 'h23', timeZoneName: 'short' })
    fmtCache.set(key, f)
  }
  return f.format(d)
}

function RunsCard({
  parsed,
  tz,
  setTz,
  count,
  setCount,
  direction,
  setDirection,
}: {
  parsed: ParsedCron
  tz: string
  setTz: (v: string) => void
  count: number
  setCount: (v: number) => void
  direction: 'next' | 'prev'
  setDirection: (v: 'next' | 'prev') => void
}) {
  const now = useNow(30_000)
  const minuteNow = Math.floor(now.getTime() / 60000)
  const runs = useMemo(() => cronRuns(parsed, { tz, count, from: new Date(minuteNow * 60000), direction }), [parsed, tz, count, direction, minuteNow])
  const hasSeconds = parsed.ok && !parsed.reboot && parsed.fields[0].key === 'second'
  const text = runs.dates.map((d) => formatRun(d, tz, hasSeconds)).join('\n')

  return (
    <Section
      title={direction === 'next' ? 'Next runs' : 'Previous runs'}
      actions={<CopyButton text={text} disabled={!text} label="Copy run times" />}
      bodyClassName="flex flex-col"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5">
        <Segmented<'next' | 'prev'>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'next', label: <><CalendarClock aria-hidden />Next</> },
            { value: 'prev', label: <><History aria-hidden />Previous</> },
          ]}
        />
        <Select value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Number of runs" className="h-8 w-28 text-[13px]">
          {[5, 10, 20, 30, 50].map((n) => (
            <option key={n} value={n}>
              {n} runs
            </option>
          ))}
        </Select>
        <ZoneSelect value={tz} onChange={setTz} className="min-w-48 flex-1" triggerClassName="h-8 text-[13px]" />
      </div>
      {parsed.ok && parsed.reboot ? (
        <EmptyState icon={<Power />} title="Runs at startup">
          @reboot has no schedule — it runs once each time cron starts.
        </EmptyState>
      ) : runs.error ? (
        <div className="p-3.5">
          <Notice tone="warning" icon={<AlertCircle />}>
            {runs.error}
          </Notice>
        </div>
      ) : runs.dates.length ? (
        <ol className="max-h-[520px] divide-y divide-line overflow-y-auto">
          {runs.dates.map((d, i) => (
            <li key={d.getTime()} className="flex items-center gap-3 px-3.5 py-1.5 text-[13px]">
              <span className="w-6 text-right font-mono text-[11px] text-fg-subtle tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-fg tabular-nums">{formatRun(d, tz, hasSeconds)}</span>
              <span className="shrink-0 text-xs text-fg-subtle">{relativeTime(d, now)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={<ListOrdered />} title={parsed.ok ? 'No matching times' : 'No schedule yet'}>
          {parsed.ok ? 'This expression never matches (e.g. 31st of February).' : 'Enter a valid cron expression to preview its run times.'}
        </EmptyState>
      )}
    </Section>
  )
}

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'minutes', label: 'Every N minutes' },
  { value: 'hourly', label: 'Every N hours' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly (day)' },
  { value: 'nth-weekday', label: 'Monthly (nth weekday)' },
  { value: 'yearly', label: 'Yearly' },
]

function NumberSelect({ label, value, onChange, options }: { label: string; value: string | number; onChange: (v: string) => void; options: { value: string | number; label: string }[] }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
      {label}
      <Select value={value} onChange={(e) => onChange(e.target.value)} className="h-8 text-[13px]">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  )
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const p2 = (n: number) => String(n).padStart(2, '0')

function Builder({ onPick, current }: { onPick: (e: string) => void; current: string }) {
  const [b, setB] = useToolState<BuilderState>('builder', DEFAULT_BUILDER)
  const set = (patch: Partial<BuilderState>) => {
    const next = { ...b, ...patch }
    setB(next)
    onPick(buildExpression(next))
  }
  const f = b.frequency
  const showTime = !['minutes', 'hourly'].includes(f)

  return (
    <Section title="Builder" meta={<span className="hidden sm:inline">Presets and dropdowns write the expression</span>} actions={<Wand2 className="mr-2 size-4 text-fg-subtle" aria-hidden />}>
      <div className="space-y-4 p-3.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onPick(p.expression)}
              aria-pressed={current.trim() === p.expression}
              className={cn(
                'rounded-md px-2 py-1 text-xs ring-1 ring-inset transition-colors',
                current.trim() === p.expression ? 'bg-accent-soft text-accent-soft-fg ring-accent/30' : 'bg-surface-2 text-fg-muted ring-line hover:bg-surface-3 hover:text-fg',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberSelect label="Frequency" value={f} onChange={(v) => set({ frequency: v as Frequency })} options={FREQUENCIES} />
          {f === 'minutes' && <NumberSelect label="Every" value={b.interval} onChange={(v) => set({ interval: Number(v) })} options={[1, 2, 3, 5, 10, 15, 20, 30].map((n) => ({ value: n, label: `${n} min` }))} />}
          {f === 'hourly' && (
            <>
              <NumberSelect label="Every" value={b.interval} onChange={(v) => set({ interval: Number(v) })} options={[1, 2, 3, 4, 6, 8, 12].map((n) => ({ value: n, label: `${n} h` }))} />
              <NumberSelect label="At minute" value={b.minute} onChange={(v) => set({ minute: Number(v) })} options={range(0, 59).map((n) => ({ value: n, label: `:${p2(n)}` }))} />
            </>
          )}
          {showTime && (
            <>
              <NumberSelect label="Hour" value={b.hour} onChange={(v) => set({ hour: Number(v) })} options={range(0, 23).map((n) => ({ value: n, label: p2(n) }))} />
              <NumberSelect label="Minute" value={b.minute} onChange={(v) => set({ minute: Number(v) })} options={range(0, 59).map((n) => ({ value: n, label: p2(n) }))} />
            </>
          )}
          {(f === 'monthly' || f === 'yearly') && (
            <NumberSelect
              label="Day of month"
              value={b.dayOfMonth}
              onChange={(v) => set({ dayOfMonth: v === 'L' ? 'L' : Number(v) })}
              options={[...range(1, 31).map((n) => ({ value: n, label: String(n) })), ...(f === 'monthly' ? [{ value: 'L', label: 'Last day' }] : [])]}
            />
          )}
          {f === 'yearly' && <NumberSelect label="Month" value={b.month} onChange={(v) => set({ month: Number(v) })} options={MONTH_NAMES.map((m, i) => ({ value: i + 1, label: m }))} />}
          {f === 'nth-weekday' && (
            <>
              <NumberSelect
                label="Which"
                value={b.nth}
                onChange={(v) => set({ nth: v === 'L' ? 'L' : Number(v) })}
                options={[
                  { value: 1, label: 'First' },
                  { value: 2, label: 'Second' },
                  { value: 3, label: 'Third' },
                  { value: 4, label: 'Fourth' },
                  { value: 'L', label: 'Last' },
                ]}
              />
              <NumberSelect label="Weekday" value={b.weekday} onChange={(v) => set({ weekday: Number(v) })} options={DAY_NAMES.map((d, i) => ({ value: i, label: d }))} />
            </>
          )}
        </div>
        {f === 'weekly' && (
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-fg-muted">Days</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES.map((d, i) => {
                const on = b.weekdays.includes(i)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ weekdays: on ? b.weekdays.filter((x) => x !== i) : [...b.weekdays, i] })}
                    className={cn('h-8 w-12 rounded-md text-xs font-medium ring-1 ring-inset transition-colors', on ? 'bg-accent text-accent-fg ring-accent' : 'bg-surface-2 text-fg-muted ring-line hover:text-fg')}
                  >
                    {d.slice(0, 3)}
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}
      </div>
    </Section>
  )
}

function CheatSheet() {
  return (
    <Section title="Syntax cheat sheet">
      <div className="px-3.5 pt-3 font-mono text-[11px] text-fg-muted">
        <pre className="overflow-x-auto rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line ring-inset">{`┌──────── minute (0–59)
│ ┌────── hour (0–23)
│ │ ┌──── day of month (1–31)
│ │ │ ┌── month (1–12 or JAN–DEC)
│ │ │ │ ┌ day of week (0–6, Sun = 0 or 7)
* * * * *`}</pre>
      </div>
      <table className="mt-2 w-full text-left text-[13px]">
        <tbody>
          {CHEAT_SHEET.map((row) => (
            <tr key={row.symbol} className="border-t border-line">
              <td className="w-12 px-3.5 py-2 align-top">
                <code className="font-mono text-[13px] font-semibold text-accent">{row.symbol}</code>
              </td>
              <td className="px-2 py-2 align-top text-fg">
                {row.meaning}
                <div className="mt-0.5 font-mono text-[11px] text-fg-subtle">{row.example}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-3.5 py-2 text-xs text-fg-subtle">
        6 fields add seconds at the start. Quartz uses 7 fields (seconds … year), requires “?” in one day field, and numbers weekdays 1–7 from Sunday.
      </p>
    </Section>
  )
}
