import { useMemo, useState, type ReactNode } from 'react'
import { CircleCheck, Radar } from 'lucide-react'
import { DataGrid } from '@/components/data/DataGrid'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { toNumber } from '../analysis/stats'
import { useAsyncCompute } from '../sheet/hooks'
import { shopExample } from './insightSamples'
import { num, pct } from './say'
import { Answer, Studio, WithData } from './shell'
import { findUnusual, MIN_VALUES } from './unusual'
import { guessColumns } from './when'

export default function Outliers() {
  return (
    <WithData hint="Open a file with a number column to find values that are far from the rest: typing mistakes, fraud, or simply big news." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [value, setValue] = useState<number | null>(guess.numbers[0] ?? null)
  const [group, setGroup] = useState<number | null>(null)
  const [reach, setReach] = useState(3)
  const { value: r, busy, error } = useAsyncCompute(() => {
    const res = findUnusual(ds, { value: value!, group, reach })
    const odd = new Set(res.found.map((f) => f.row))
    const list: Table = { name: `${ds.name} unusual`, columns: ['row', 'why', ...ds.columns], rows: res.found.map((f) => [f.row + 1, f.side === 'high' ? 'Very high' : 'Very low', ...ds.rows[f.row]]) }
    const all = ds.rows.map((x) => toNumber(x[value!] ?? null)).filter((v) => v !== null)
    return { res, odd, list, min: all.reduce((a, b) => Math.min(a, b), Infinity), max: all.reduce((a, b) => Math.max(a, b), -Infinity) }
  }, [ds, value, group, reach], value !== null)
  const res = r?.res
  const one = res?.ranges.length === 1 ? res.ranges[0] : null
  const [high, low] = [res?.found.filter((f) => f.side === 'high').length ?? 0, res?.found.filter((f) => f.side === 'low').length ?? 0]
  const col = value === null ? '' : ds.columns[value]
  return (
    <Studio
      picker={picker} title="Unusual values" busy={busy} error={error}
      actions={r && r.odd.size > 0 && <><SaveDatasetButton label="Save the rest" source="Unusual values removed" table={() => ({ name: `${ds.name} without unusual`, columns: ds.columns, rows: ds.rows.filter((_, i) => !r.odd.has(i)) })} /><ExportMenu table={r.list} /></>}
      options={
        <>
          <OptionGroup label="Number to check"><ColumnSelect label="Number to check" columns={ds.columns} value={value} onChange={setValue} /></OptionGroup>
          <OptionGroup label="Compare within">
            <ColumnSelect label="Compare within" columns={ds.columns} value={group} onChange={setGroup} noneLabel="The whole file" />
            <p className="text-xs text-fg-subtle">Choose a column such as product, so each price is compared with the same product.</p>
          </OptionGroup>
          <OptionGroup label="How far out">
            <Select aria-label="How far out" value={reach} onChange={(e) => setReach(Number(e.target.value))} className="h-8 text-[13px]">
              <option value={1.5}>A little unusual</option>
              <option value={3}>Very unusual</option>
              <option value={6}>Extreme only</option>
            </Select>
          </OptionGroup>
        </>
      }
      notes={res ? [
        'The usual range comes from the middle half of the values, so a few extreme ones can’t stretch it. An unusual value is not always wrong, so look before you remove it.',
        res.smallGroups > 0 && `${pluralize(res.smallGroups, 'group')} had fewer than ${MIN_VALUES} values, which is too few to say what is usual.`,
        res.flat > 0 && `${group === null ? 'At least half the values are the same' : `In ${pluralize(res.flat, 'group')}, at least half the values are the same`}, so there is no range to compare with.`,
      ] : []}
    >
      {r && res ? (
        <>
          <Answer detail={one ? `Usual values ${r.min >= one.low ? `go up to ${num(one.high)}` : r.max <= one.high ? `are ${num(one.low)} or more` : `are between ${num(one.low)} and ${num(one.high)}`}. The middle value is ${num(one.median)}.` : res.ranges.length ? `Each of ${pluralize(res.ranges.length, 'group')} has its own usual range.` : undefined}>
            {res.found.length ? `${high && low ? `${pluralize(res.found.length, 'unusual value')} in ${col}: ${high} high and ${low} low` : `${pluralize(res.found.length, `unusually ${high ? 'high' : 'low'} value`)} in ${col}`} (${pct(res.found.length / res.checked, 2)} of rows).` : `Nothing in ${col} looks unusual.`}
          </Answer>
          {res.found.length ? (
            <div className="relative h-[480px]"><DataGrid label="Rows with unusual values" columns={r.list.columns} rows={r.list.rows} cellClassName={(_, c) => (c === value! + 2 ? 'bg-warning-soft font-medium' : undefined)} /></div>
          ) : (
            <EmptyState icon={<CircleCheck />} title="No rows to show">Choose “A little unusual” to be stricter.</EmptyState>
          )}
        </>
      ) : (
        !busy && <EmptyState icon={<Radar />} title="Choose a number to check" />
      )}
    </Studio>
  )
}
