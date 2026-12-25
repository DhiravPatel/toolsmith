import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Filter, X } from 'lucide-react'
import { ExportMenu } from '@/components/data/ExportMenu'
import { IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { eventsExample } from './insightSamples'
import { pct } from './say'
import { Answer, Meter, Studio, WithData } from './shell'
import { buildFunnel, duration, stepNames } from './steps'
import { guessColumns } from './when'

const MAX_STEPS = 10

export default function Funnel() {
  return (
    <WithData hint="Open a list of events, with a person and an event name on each row, to see where people drop out." example={eventsExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [person, setPerson] = useState<number | null>(guess.person)
  const [event, setEvent] = useState<number | null>(() => guess.groups.find((i) => /event|step|stage|action|page|status/i.test(ds.columns[i])) ?? guess.groups[0] ?? null)
  const [time, setTime] = useState<number | null>(guess.dates[0] ?? null)
  const names = useMemo(() => (person !== null && event !== null ? stepNames(ds, person, event) : []), [ds, person, event])
  const [own, setOwn] = useState<string[] | null>(null)
  const steps = own ?? names.slice(0, 6)
  const ready = person !== null && event !== null && steps.length > 1
  const { value: r, busy, error } = useAsyncCompute(() => buildFunnel(ds, { person: person!, event: event!, time, steps }), [ds, person, event, time, steps.join('\n')], ready)
  const worst = r?.steps.slice(1).reduce((a, b) => (b.ofPrevious < a.ofPrevious ? b : a))
  const at = worst && r ? r.steps.indexOf(worst) : 0
  const move = (i: number, by: number) => {
    const s = [...steps]
    ;[s[i], s[i + by]] = [s[i + by], s[i]]
    setOwn(s)
  }
  const table = (): Table => ({ name: `${ds.name} funnel`, columns: ['step', 'people', 'share_of_start', 'share_of_previous', 'typical_wait_seconds'], rows: (r?.steps ?? []).map((s) => [s.name, s.people, s.ofStart, s.ofPrevious, s.wait === null ? null : Math.round(s.wait / 1000)]) })
  const unused = names.filter((n) => !steps.includes(n))
  return (
    <Studio
      picker={picker} title="Where people drop out" busy={busy} error={error} actions={r && <ExportMenu table={table} />}
      options={
        <>
          <OptionGroup label="Person"><ColumnSelect label="Person" columns={ds.columns} value={person} onChange={setPerson} /></OptionGroup>
          <OptionGroup label="Event"><ColumnSelect label="Event" columns={ds.columns} value={event} onChange={(e) => { setEvent(e); setOwn(null) }} /></OptionGroup>
          <OptionGroup label="Time">
            <ColumnSelect label="Time" columns={ds.columns} value={time} onChange={setTime} noneLabel="Not used" />
            {time !== null && <p className="text-xs text-fg-subtle">Steps only count when they happen in this order.</p>}
          </OptionGroup>
          <OptionGroup label="Steps, in order">
            <ol className="divide-y divide-line rounded-md border border-line empty:hidden">
              {steps.map((s, i) => (
                <li key={s} className="flex items-center py-0.5 pr-0.5 pl-2.5 text-[13px]">
                  <span className="min-w-0 flex-1 truncate" title={s}>{i + 1}. {s}</span>
                  <IconButton size="xs" label={`Move ${s} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden /></IconButton>
                  <IconButton size="xs" label={`Move ${s} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden /></IconButton>
                  <IconButton size="xs" label={`Remove ${s}`} onClick={() => setOwn(steps.filter((x) => x !== s))}><X aria-hidden /></IconButton>
                </li>
              ))}
            </ol>
            {unused.length > 0 && steps.length < MAX_STEPS && (
              <Select aria-label="Add a step" value="" onChange={(e) => e.target.value && setOwn([...steps, e.target.value])} className="h-8 text-[13px]">
                <option value="">Add a step…</option>
                {unused.map((n) => <option key={n}>{n}</option>)}
              </Select>
            )}
          </OptionGroup>
        </>
      }
      notes={r ? [!own && 'The steps were guessed from how many people reached each one. Check that the order is right.', r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no person or usable time.`] : []}
    >
      {r && ready && r.steps[0]?.people > 0 ? (
        <>
          <Answer detail={worst && worst.ofPrevious < 1 && `The biggest loss is between ${r.steps[at - 1].name} and ${worst.name}: ${pct(1 - worst.ofPrevious)} of people stop there.`}>
            {pct(r.steps.at(-1)!.ofStart)} of people who start with {r.steps[0].name} get to {r.steps.at(-1)!.name}.
          </Answer>
          <ol className="space-y-1 p-4">
            {r.steps.map((s, i) => (
              <li key={s.name}>
                {i > 0 && (
                  <p className={`flex items-center gap-1.5 py-1.5 text-xs ${i === at ? 'font-medium text-warning' : 'text-fg-muted'}`}>
                    <ArrowDown className="size-3.5" aria-hidden />
                    {pct(s.ofPrevious)} go on, {formatNumber(r.steps[i - 1].people - s.people)} stop{s.wait !== null && `, typically after ${duration(s.wait)}`}
                  </p>
                )}
                <p className="flex justify-between gap-3 text-[13px]"><span className="font-medium">{s.name}</span><span className="tabular-nums"><strong>{formatNumber(s.people)}</strong> <span className="text-fg-muted">({pct(s.ofStart)})</span></span></p>
                <Meter share={s.ofStart} className="mt-1 h-5" />
              </li>
            ))}
          </ol>
        </>
      ) : (
        !busy && <EmptyState icon={<Filter />} title={steps.length < 2 ? 'Choose at least two steps' : 'Nobody reached the first step'}>Pick the person and event columns, then put the steps in order.</EmptyState>
      )}
    </Studio>
  )
}
