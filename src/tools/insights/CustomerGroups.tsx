import { useMemo, useState, type ReactNode } from 'react'
import { Users } from 'lucide-react'
import { DataGrid } from '@/components/data/DataGrid'
import { ExportMenu } from '@/components/data/ExportMenu'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset } from '@/lib/data/types'
import { cn } from '@/lib/cn'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { shopExample } from './insightSamples'
import { customerTable, groupCustomers, SEGMENTS, type SegmentId } from './rfm'
import { num, pct } from './say'
import { Answer, Meter, Studio, WithData } from './shell'
import { guessColumns, NO_DATES, periodLabel } from './when'

export default function CustomerGroups() {
  return (
    <WithData hint="Open a list of orders, with a customer and a date on each row, to find your best customers and the ones you are losing." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [person, setPerson] = useState<number | null>(guess.person)
  const [date, setDate] = useState<number | null>(guess.dates[0] ?? null)
  const [amount, setAmount] = useState<number | null>(guess.numbers[0] ?? null)
  const [order, setOrder] = useState<number | null>(() => { const i = ds.columns.findIndex((c) => /order|invoice|receipt|transaction/i.test(c) && /id|no|number/i.test(c)); return i < 0 ? null : i })
  const [pick, setPick] = useState<SegmentId | null>(null)
  const ready = person !== null && date !== null && person !== date
  const { value: r, busy, error } = useAsyncCompute(() => groupCustomers(ds, { person: person!, date: date!, amount, order }), [ds, person, date, amount, order], ready)
  const total = r?.customers.reduce((a, c) => a + c.spent, 0) ?? 0
  const groups = useMemo(() => SEGMENTS.map((s) => {
    const list = r?.customers.filter((c) => c.segment === s.id) ?? []
    return { ...s, list, spent: list.reduce((a, c) => a + c.spent, 0) }
  }), [r])
  const table = useMemo(() => (r ? customerTable(pick ? groups.find((g) => g.id === pick)!.list : r.customers, `${ds.name} customers`) : null), [r, pick, groups, ds.name])
  const best = groups[0]
  const risk = groups[3]
  return (
    <Studio
      picker={picker} title="Customer groups" busy={busy} error={error ?? (guess.dates.length ? null : NO_DATES)}
      actions={table && table.rows.length > 0 && <><SaveDatasetButton table={() => table} source="Customer groups" /><ExportMenu table={table} /></>}
      options={
        <>
          <OptionGroup label="Customer"><ColumnSelect label="Customer" columns={ds.columns} value={person} onChange={setPerson} /></OptionGroup>
          <OptionGroup label="Order date"><ColumnSelect label="Order date" columns={ds.columns} value={date} onChange={setDate} /></OptionGroup>
          <OptionGroup label="Amount"><ColumnSelect label="Amount" columns={ds.columns} value={amount} onChange={setAmount} noneLabel="Not used" /></OptionGroup>
          <OptionGroup label="Order number">
            <ColumnSelect label="Order number" columns={ds.columns} value={order} onChange={setOrder} noneLabel="Each row is one order" />
            <p className="text-xs text-fg-subtle">Choose this when one order takes several rows.</p>
          </OptionGroup>
        </>
      }
      notes={r ? [
        `Days are counted back from ${periodLabel(r.until, 'day')}, the last date in the file.`,
        'Customers are scored 1 to 5 against each other on how recently they bought, how often, and how much they spent. The groups use the first two. This is known as RFM analysis.',
        r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no customer or date.`,
      ] : []}
    >
      {r && r.customers.length > 0 && table ? (
        <>
          <Answer detail={risk.list.length > 0 && `${pluralize(risk.list.length, 'customer')} who used to buy often ${risk.list.length === 1 ? 'is' : 'are'} slipping away${amount !== null ? `. Together they have spent ${num(risk.spent)}` : ''}.`}>
            {amount !== null && total > 0 ? `Your best ${pluralize(best.list.length, 'customer')} (${pct(best.list.length / r.customers.length)}) bring in ${pct(best.spent / total)} of the money.` : `${pluralize(r.customers.length, 'customer')}, of which ${formatNumber(best.list.length)} buy often and recently.`}
          </Answer>
          <ul className="divide-y divide-line border-b border-line">
            {groups.map((g) => (
              <li key={g.id}>
                <button type="button" aria-pressed={pick === g.id} onClick={() => setPick(pick === g.id ? null : g.id)} className={cn('grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-2.5 text-left text-[13px] hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_10rem_7rem_7rem]', pick === g.id && 'bg-accent-soft hover:bg-accent-soft')}>
                  <span><span className="font-semibold">{g.name}</span><span className="block text-xs text-fg-muted">{g.about} {g.idea}</span></span>
                  <span className="hidden self-center sm:block"><Meter share={g.list.length / Math.max(...groups.map((x) => x.list.length))} /></span>
                  <span className="self-center text-right tabular-nums">{formatNumber(g.list.length)}<span className="block text-xs text-fg-muted">{pct(g.list.length / r.customers.length)} of people</span></span>
                  {amount !== null && <span className="hidden self-center text-right tabular-nums sm:block">{num(g.spent)}<span className="block text-xs text-fg-muted">{total > 0 ? pct(g.spent / total) : '0%'} of money</span></span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="px-4 pt-3 pb-2 text-[13px] text-fg-muted">{pick ? <>Showing {groups.find((g) => g.id === pick)!.name.toLowerCase()}. <button type="button" className="text-accent hover:underline" onClick={() => setPick(null)}>Show everyone</button></> : 'Showing everyone. Choose a group above to see only its customers.'}</p>
          <div className="relative h-96 border-t border-line"><DataGrid label="Customers" columns={table.columns} rows={table.rows} /></div>
        </>
      ) : (
        !busy && <EmptyState icon={<Users />} title={ready ? 'No rows have both a customer and a date' : 'Choose a customer and a date column'} />
      )}
    </Studio>
  )
}
