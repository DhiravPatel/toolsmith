import { useMemo, useState, type ReactNode } from 'react'
import { ChartNoAxesColumnDecreasing } from 'lucide-react'
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { ExportMenu } from '@/components/data/ExportMenu'
import { EmptyState } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { shopExample } from './insightSamples'
import { rankItems } from './ranking'
import { cut, num, pct } from './say'
import { Answer, ChartBox, Key, MiniTable, Studio, useChartTheme, WithData } from './shell'
import { guessColumns } from './when'

const BARS = 30
const ROWS = 200

export default function Pareto() {
  return (
    <WithData hint="Open sales, costs or complaints to find the few items that make up most of the total." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [item, setItem] = useState<number | null>(guess.item)
  const [value, setValue] = useState<number | null>(guess.numbers[0] ?? null)
  const { value: r, busy, error } = useAsyncCompute(() => rankItems(ds, { item: item!, value }), [ds, item, value], item !== null)
  const t = useChartTheme()
  const a = r?.items.filter((i) => i.grade === 'A').length ?? 0
  const table = (): Table => ({ name: `${ds.name} ranking`, columns: [item === null ? 'item' : ds.columns[item], 'value', 'share', 'running_share', 'group'], rows: (r?.items ?? []).map((i) => [i.name, i.value, i.share, i.running, i.grade]) })
  const bars = r?.items.slice(0, BARS).map((i) => ({ ...i, short: cut(i.name, 14) })) ?? []
  return (
    <Studio
      picker={picker} title="What matters most" busy={busy} error={error} meta={r && <span>{pluralize(r.items.length, 'item')}</span>}
      actions={r && r.items.length > 0 && <><SaveDatasetButton table={table} source="Ranking" /><ExportMenu table={table} /></>}
      options={
        <>
          <OptionGroup label="Rank these"><ColumnSelect label="Rank these" columns={ds.columns} value={item} onChange={setItem} /></OptionGroup>
          <OptionGroup label="By total of"><ColumnSelect label="By total of" columns={ds.columns} value={value} onChange={setValue} noneLabel="Number of rows" /></OptionGroup>
        </>
      }
      notes={r ? [
        'Group A makes the first 80% of the total, B the next 15%, and C the last 5%. Spend your time on A.',
        r.dropped > 0 && `${pluralize(r.dropped, 'item')} with a total of zero or less ${r.dropped === 1 ? 'is' : 'are'} left out.`,
        r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no usable number.`,
        r.items.length > ROWS && `The table shows the first ${ROWS}. Export to get all of them.`,
      ] : []}
    >
      {r && r.items.length > 0 ? (
        <>
          <Answer detail={`The largest is ${r.items[0].name}, with ${pct(r.items[0].share)} of ${num(r.total)}.`}>
            {formatNumber(a)} of {pluralize(r.items.length, 'item')} ({pct(a / r.items.length, 0)}) {a === 1 ? 'makes' : 'make'} up {pct(r.items[a - 1].running, 0)} of the total.
          </Answer>
          <Key items={[{ color: t.colors[0], label: 'Share of the total', bar: true }, { color: t.colors[1], label: 'Running share' }]} />
          <div className="p-3 pt-2">
            <ChartBox height={320} label="Share of the total for each item, largest first">
              {(width, height) => (
                <ComposedChart width={width} height={height} data={bars} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="20%">
                  <CartesianGrid stroke={t.grid} vertical={false} />
                  <XAxis dataKey="short" tick={t.tick} stroke={t.axis} interval="preserveStartEnd" minTickGap={6} />
                  <YAxis tick={t.tick} tickFormatter={(v) => `${Math.round(v * 100)}%`} stroke={t.axis} width={44} domain={[0, 1]} />
                  <Tooltip
                    cursor={{ fill: t.grid, fillOpacity: 0.5 }}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as (typeof bars)[number] | undefined
                      return active && p ? <div style={t.tip}><p className="font-semibold">{p.name}</p><p>{num(p.value)} ({pct(p.share)})</p><p>Running share: {pct(p.running)}</p></div> : null
                    }}
                  />
                  <ReferenceLine y={0.8} stroke={t.axis} label={{ value: '80%', position: 'insideTopRight', fill: 'var(--fg-muted)', fontSize: 11 }} />
                  <Bar dataKey="share" fill={t.colors[0]} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />
                  <Line dataKey="running" stroke={t.colors[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </ComposedChart>
              )}
            </ChartBox>
            {r.items.length > BARS && <p className="px-2 text-xs text-fg-muted">The chart shows the largest {BARS}.</p>}
          </div>
          <MiniTable label="Ranking" head={['Item', 'Total', 'Share', 'Running share', 'Group']} rows={r.items.slice(0, ROWS).map((i) => ({ key: i.name, cells: [i.name, num(i.value), pct(i.share), pct(i.running), i.grade] }))} />
        </>
      ) : (
        !busy && <EmptyState icon={<ChartNoAxesColumnDecreasing />} title={item === null ? 'Choose what to rank' : 'There is nothing above zero to rank'} />
      )}
    </Studio>
  )
}
