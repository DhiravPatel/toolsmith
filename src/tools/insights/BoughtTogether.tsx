import { useMemo, useState, type ReactNode } from 'react'
import { ShoppingBasket } from 'lucide-react'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Input, Segmented, Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { findPairs } from './basket'
import { shopExample } from './insightSamples'
import { pct } from './say'
import { Answer, MiniTable, Studio, WithData } from './shell'
import { guessColumns } from './when'

const SHOWN = 100

export default function BoughtTogether() {
  return (
    <WithData hint="Open order lines, with an order number and a product on each row, to find items that sell together." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [basket, setBasket] = useState<number | null>(() => { const i = ds.columns.findIndex((c) => /order|basket|invoice|receipt|transaction/i.test(c) && !/date|time/i.test(c)); return i < 0 ? guess.person : i })
  const [item, setItem] = useState<number | null>(guess.item)
  const [least, setLeast] = useState(5)
  const [sort, setSort] = useState<'lift' | 'both'>('lift')
  const [query, setQuery] = useState('')
  const ready = basket !== null && item !== null && basket !== item
  const { value: r, busy, error } = useAsyncCompute(() => findPairs(ds, { basket: basket!, item: item!, least }), [ds, basket, item, least], ready)
  const q = query.trim().toLowerCase()
  const list = (r?.pairs ?? []).filter((p) => !q || p.a.toLowerCase().includes(q) || p.b.toLowerCase().includes(q))
  if (sort === 'both') list.sort((a, b) => b.both - a.both || b.lift - a.lift)
  const top = r?.pairs[0]
  const table = (): Table => ({ name: `${ds.name} pairs`, columns: ['item_a', 'item_b', 'together', 'a_buyers_who_buy_b', 'b_buyers_who_buy_a', 'times_more_than_chance'], rows: list.map((p) => [p.a, p.b, p.both, p.aToB, p.bToA, p.lift]) })
  return (
    <Studio
      picker={picker} title="Bought together" busy={busy} error={error} meta={r && <span>{pluralize(list.length, 'pair')}</span>} actions={list.length > 0 && <ExportMenu table={table} />}
      options={
        <>
          <OptionGroup label="Order or customer">
            <ColumnSelect label="Order or customer" columns={ds.columns} value={basket} onChange={setBasket} />
            <p className="text-xs text-fg-subtle">Use the customer to find items the same person buys over time.</p>
          </OptionGroup>
          <OptionGroup label="Item"><ColumnSelect label="Item" columns={ds.columns} value={item} onChange={setItem} /></OptionGroup>
          <OptionGroup label="Together at least">
            <Select aria-label="Together at least" value={least} onChange={(e) => setLeast(Number(e.target.value))} className="h-8 text-[13px]">{[2, 5, 10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} times</option>)}</Select>
          </OptionGroup>
          <OptionGroup label="Show first"><Segmented label="Show first" value={sort} onChange={setSort} options={[{ value: 'lift', label: 'Strongest' }, { value: 'both', label: 'Most often' }]} /></OptionGroup>
          <OptionGroup label="Find an item"><Input type="search" aria-label="Find an item" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 text-[13px]" /></OptionGroup>
        </>
      }
      notes={r ? [
        '“Times more than chance” compares with what you would see if the two items had nothing to do with each other. 1 means no link. Below 1 means people tend to pick one or the other.',
        r.huge > 0 && `${pluralize(r.huge, 'order')} with more than 100 different items ${r.huge === 1 ? 'was' : 'were'} left out.`,
        r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no order or item.`,
        list.length > SHOWN && `Showing the first ${SHOWN}. Export to get all of them.`,
      ] : []}
    >
      {r && top ? (
        <>
          <Answer detail={`${formatNumber(r.mixed)} of ${formatNumber(r.baskets)} have two or more different items.`}>
            {top.lift > 1 ? `${pct(top.aToB, 0)} of those with ${top.a} also have ${top.b}, ${top.lift.toFixed(1)} times more than chance.` : 'No two items go together more than chance would explain.'}
          </Answer>
          {list.length ? (
            <MiniTable
              label="Pairs" left={2} minWidth={640} head={['With this', 'They also have', 'How often', 'Together', 'Times more than chance']}
              rows={list.slice(0, SHOWN).map((p) => ({ key: `${p.a}\n${p.b}`, cells: [p.a, p.b, pct(p.aToB, 0), formatNumber(p.both), p.lift.toFixed(1)] }))}
            />
          ) : (
            <EmptyState title="No pairs include that item" />
          )}
        </>
      ) : (
        !busy && <EmptyState icon={<ShoppingBasket />} title={!ready ? 'Choose the order and the item' : r?.mixed ? 'No pair was bought together that often' : 'Every order has only one item'}>{ready && (r?.mixed ? 'Lower the “Together at least” number.' : 'Try the customer instead of the order, to look across all their purchases.')}</EmptyState>
      )}
    </Studio>
  )
}
