import { useMemo, useState, type ReactNode } from 'react'
import { ArrowUpDown } from 'lucide-react'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Segmented, Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { cn } from '@/lib/cn'
import { ColumnSelect, FieldChips, OptionGroup } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { findDrivers, periodsIn, type Breakdown } from './drivers'
import { shopExample } from './insightSamples'
import { num, pct, signed } from './say'
import { Answer, MiniTable, Studio, useChartTheme, WithData } from './shell'
import { growth } from './trend'
import { guessColumns, NO_DATES, periodLabel, PERIODS, type Period } from './when'

export default function WhatChanged() {
  return (
    <WithData hint="Open sales or other dated records to find out which products, countries or channels caused a rise or fall." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [date, setDate] = useState<number | null>(guess.dates[0] ?? null)
  const [value, setValue] = useState<number | null>(guess.numbers[0] ?? null)
  const [period, setPeriod] = useState<Period>('month')
  const [cols, setCols] = useState<number[]>(() => guess.groups.filter((i) => i !== guess.person).slice(0, 5))
  const [picked, setPicked] = useState<{ before?: number; after?: number }>({})
  const known = useMemo(() => (date === null ? { starts: [], partial: false } : periodsIn(ds, date, period)), [ds, date, period])
  const { starts, partial } = known
  // Start with the newest finished period against the one before it.
  const after = starts.includes(picked.after ?? NaN) ? picked.after! : (starts[partial && starts.length > 2 ? 1 : 0] ?? null)
  const before = starts.includes(picked.before ?? NaN) ? picked.before! : (starts.find((s) => after !== null && s < after) ?? null)
  const ready = date !== null && after !== null && before !== null && after !== before && cols.length > 0
  const { value: r, busy, error } = useAsyncCompute(() => findDrivers(ds, { date: date!, value, period, before: before!, after: after!, columns: cols }), [ds, date, value, period, before, after, cols], ready)
  const change = r ? r.after - r.before : 0
  const rate = r ? growth(r.after, r.before) : null
  const what = value === null ? 'The number of rows' : `Total ${ds.columns[value]}`
  // The part that moved most in the direction of the whole.
  const top = r?.breakdowns[0]
  const lead = top?.parts.filter((p) => Math.sign(p.change) === Math.sign(change)).sort((a, b) => Math.abs(b.odd) - Math.abs(a.odd))[0]
  const names = [before, after].map((s) => (s === null ? '' : periodLabel(s, period)))
  const table = (): Table => ({ name: `${ds.name} changes`, columns: ['column', 'value', names[0] || 'before', names[1] || 'after', 'change'], rows: (r?.breakdowns ?? []).flatMap((b) => b.parts.map((p) => [ds.columns[b.column], p.name, p.before, p.after, p.change])) })
  const pickPeriod = (label: string, v: number | null, set: (n: number) => void) => (
    <Select aria-label={label} value={v ?? ''} onChange={(e) => set(Number(e.target.value))} className="h-8 text-[13px]">
      {starts.map((s) => <option key={s} value={s}>{periodLabel(s, period)}{partial && s === starts[0] ? ' (not finished)' : ''}</option>)}
    </Select>
  )
  return (
    <Studio
      picker={picker} title="What caused the change" busy={busy} error={error ?? (date === null ? NO_DATES : null)}
      actions={r && <ExportMenu table={table} />}
      options={
        <>
          <OptionGroup label="Date"><ColumnSelect label="Date" columns={ds.columns} value={date} onChange={setDate} /></OptionGroup>
          <OptionGroup label="Total of"><ColumnSelect label="Total of" columns={ds.columns} value={value} onChange={setValue} noneLabel="Number of rows" /></OptionGroup>
          <OptionGroup label="Compare"><Segmented<Period> label="Compare" value={period} onChange={(p) => { setPeriod(p); setPicked({}) }} options={PERIODS.slice(1).map((p) => ({ ...p, label: p.value === 'quarter' ? 'Qtr' : p.label }))} /></OptionGroup>
          <OptionGroup label="This">{pickPeriod('This period', after, (n) => setPicked({ after: n }))}</OptionGroup>
          <OptionGroup label="With">{pickPeriod('Compared with', before, (n) => setPicked({ ...picked, after: after ?? undefined, before: n }))}</OptionGroup>
          <OptionGroup label="Look for the cause in"><FieldChips label="Columns to check" columns={ds.columns} value={cols} onChange={setCols} exclude={date === null ? [] : [date]} max={8} /></OptionGroup>
        </>
      }
      notes={r ? ['This shows where the change happened, not why. Look at what was different there, such as a price, a delay or a campaign.', partial && (after === starts[0] || before === starts[0]) && `${periodLabel(starts[0], period)} has not finished, so it will look low.`] : []}
    >
      {r ? (
        <>
          <Answer
            detail={lead && top && change !== 0 && (top.score < 2 ? 'No single part stands out. The differences between parts are about what chance would give.' : `The most telling split is ${ds.columns[top.column]}: ${lead.name} went from ${num(lead.before)} to ${num(lead.after)} (${signed(lead.change)}).`)}
          >
            {what} {change === 0 ? 'stayed the same' : `went ${change > 0 ? 'up' : 'down'} by ${num(Math.abs(change))}`}
            {rate !== null && change !== 0 && ` (${pct(Math.abs(rate))})`} from {names[0]} to {names[1]}.
          </Answer>
          <div className="divide-y divide-line">
            {r.breakdowns.map((b) => <Split key={b.column} name={ds.columns[b.column]} b={b} names={names} />)}
          </div>
        </>
      ) : (
        !busy && <EmptyState icon={<ArrowUpDown />} title={starts.length < 2 ? 'There is only one period to look at' : 'Choose what to compare'}>{starts.length < 2 ? 'Try a shorter period, such as week.' : 'Pick two different periods and at least one column to look for the cause in.'}</EmptyState>
      )}
    </Studio>
  )
}

const TOP = 6
function Split({ name, b, names }: { name: string; b: Breakdown; names: string[] }) {
  const { colors } = useChartTheme()
  const [all, setAll] = useState(false)
  const most = Math.max(...b.parts.map((p) => Math.abs(p.change)), 1e-9)
  const shown = all ? b.parts.slice(0, 200) : b.parts.slice(0, TOP)
  return (
    <section className="py-3">
      <h3 className="px-4 pb-1.5 text-sm font-semibold">{name}</h3>
      <MiniTable
        label={`Change by ${name}`} left={2} minWidth={560}
        head={['', 'Change', '', names[0], names[1]]}
        rows={shown.map((p) => ({
          key: p.name,
          cells: [
            <span key="n" className="line-clamp-2 max-w-52 break-words">{p.name}</span>,
            // Falls grow left from the middle and rises grow right.
            <span key="b" className="grid w-40 grid-cols-2 gap-px" aria-hidden>
              <span className="flex justify-end border-r border-line-strong">{p.change < 0 && <span className="h-2 rounded-l-[4px]" style={{ background: colors[1], width: `${(-p.change / most) * 100}%` }} />}</span>
              <span>{p.change > 0 && <span className="block h-2 rounded-r-[4px] bg-accent" style={{ width: `${(p.change / most) * 100}%` }} />}</span>
            </span>,
            <span key="c" className={cn('font-medium', p.change === 0 && 'text-fg-subtle')}>{signed(p.change)}</span>,
            num(p.before), num(p.after),
          ],
        }))}
      />
      {b.parts.length > TOP && <button type="button" className="px-4 pt-2 text-[13px] text-accent hover:underline" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${Math.min(200, b.parts.length) - TOP} more`}</button>}
    </section>
  )
}
