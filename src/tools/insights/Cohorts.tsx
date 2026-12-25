import { useMemo, useState, type ReactNode } from 'react'
import { Grid3x3 } from 'lucide-react'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Segmented } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup } from '../analysis/common'
import { heatColor, useIsDark } from '../analysis/theme'
import { useAsyncCompute } from '../sheet/hooks'
import { shopExample } from './insightSamples'
import { pct } from './say'
import { Answer, Studio, WithData } from './shell'
import { buildRetention, MAX_COHORTS } from './retention'
import { guessColumns, NO_DATES, PERIODS, type Period } from './when'

export default function Cohorts() {
  return (
    <WithData hint="Open orders, logins or visits, with a customer and a date on each row, to see how many people come back." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const dark = useIsDark()
  const [person, setPerson] = useState<number | null>(guess.person)
  const [date, setDate] = useState<number | null>(guess.dates[0] ?? null)
  const [period, setPeriod] = useState<Period>('month')
  const [show, setShow] = useState<'share' | 'people'>('share')
  const ready = person !== null && date !== null && person !== date
  const { value: got, busy, error } = useAsyncCompute(() => ({ ...buildRetention(ds, { person: person!, date: date!, period }), period }), [ds, person, date, period], ready)
  const r = got && got.cohorts.length ? got : null
  const width = r ? Math.max(...r.cohorts.map((c) => c.active.length)) : 0
  // The first column is always 100%, so colours are scaled to the rest.
  const most = r ? Math.max(0.0001, ...r.cohorts.flatMap((c) => c.active.slice(1).map((a) => a / c.size))) : 1
  const next = r?.average[1]
  const later = r?.average[3]
  const unit = got?.period ?? period
  const table = (): Table => ({ name: `${ds.name} retention`, columns: ['first_seen', 'people', ...Array.from({ length: width }, (_, i) => `${unit}_${i}`)], rows: (r?.cohorts ?? []).map((c) => [c.label, c.size, ...Array.from({ length: width }, (_, i) => (i < c.active.length ? (show === 'share' ? c.active[i] / c.size : c.active[i]) : null))]) })
  return (
    <Studio
      picker={picker} title="Who comes back" busy={busy} error={error ?? (guess.dates.length ? null : NO_DATES)} actions={r && <ExportMenu table={table} />}
      options={
        <>
          <OptionGroup label="Person"><ColumnSelect label="Person" columns={ds.columns} value={person} onChange={setPerson} /></OptionGroup>
          <OptionGroup label="Date"><ColumnSelect label="Date" columns={ds.columns} value={date} onChange={setDate} /></OptionGroup>
          <OptionGroup label="Group people by first"><Segmented<Period> label="Group people by first" value={period} onChange={setPeriod} options={PERIODS.slice(0, 4).map((p) => ({ ...p, label: p.value === 'quarter' ? 'Qtr' : p.label }))} /></OptionGroup>
          <OptionGroup label="Show"><Segmented label="Show" value={show} onChange={setShow} options={[{ value: 'share', label: 'Share' }, { value: 'people', label: 'People' }]} /></OptionGroup>
        </>
      }
      notes={r ? [
        `Each row is the people who first appeared in that ${unit}. Reading across shows how many of them were active again 1, 2, 3 ${unit}s later.`,
        r.partial && `The last ${unit} has not finished, so the final box in each row will still go up. The average leaves those boxes out.`,
        r.hidden > 0 && `Showing the latest ${MAX_COHORTS} groups. ${pluralize(r.hidden, 'older group')} left out.`,
        r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no person or date.`,
      ] : []}
    >
      {r ? (
        <>
          <Answer detail={later !== null && later !== undefined ? `Three ${unit}s later, ${pct(later)} are active.` : undefined}>
            {next === null || next === undefined ? `${pluralize(r.people, 'person', 'people')}, but not enough time has passed to see who comes back.` : `${pct(next)} of new people are active again one ${unit} later.`}
          </Answer>
          <div className="overflow-x-auto p-3">
            <table aria-label="Retention" className="border-separate border-spacing-0.5 text-xs tabular-nums">
              <thead className="text-fg-muted">
                <tr>
                  <th className="sticky left-0 bg-surface px-2 py-1 text-left font-medium whitespace-nowrap">First seen</th>
                  <th className="px-2 py-1 text-right font-medium">People</th>
                  {Array.from({ length: width }, (_, i) => <th key={i} className="min-w-12 px-1 py-1 font-medium">{i === 0 ? 'Start' : `+${i}`}</th>)}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th className="sticky left-0 bg-surface px-2 py-1 text-left font-semibold">Average</th>
                  <td className="px-2 text-right font-semibold">{formatNumber(r.cohorts.reduce((a, c) => a + c.size, 0))}</td>
                  {r.average.map((a, i) => <td key={i} className="px-1 py-1 text-center font-semibold">{a === null ? '' : pct(a, 0)}</td>)}
                </tr>
                {r.cohorts.map((c) => (
                  <tr key={c.start}>
                    <th className="sticky left-0 bg-surface px-2 py-1 text-left font-normal whitespace-nowrap">{c.label}</th>
                    <td className="px-2 text-right text-fg-muted">{formatNumber(c.size)}</td>
                    {c.active.map((a, i) => {
                      const s = a / c.size
                      const h = i === 0 || !a ? null : heatColor(s / most, dark)
                      return <td key={i} title={`${c.label}, ${i} ${unit}${i === 1 ? '' : 's'} later: ${a} of ${c.size} (${pct(s)})`} className={`rounded-sm px-1 py-1 text-center ${h ? '' : 'bg-surface-2 text-fg-muted'}`} style={h ? { background: h.bg, color: h.fg } : undefined}>{show === 'share' ? pct(s, 0) : formatNumber(a)}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        !busy && <EmptyState icon={<Grid3x3 />} title={ready ? 'No rows have both a person and a date' : 'Choose a person and a date column'}>The person can be a customer number, a user name or an email address.</EmptyState>
      )}
    </Studio>
  )
}
