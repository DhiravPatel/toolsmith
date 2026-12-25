import { useMemo, useState, type ReactNode } from 'react'
import { ChartScatter } from 'lucide-react'
import { CartesianGrid, ReferenceLine, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Segmented } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import type { Dataset, Table } from '@/lib/data/types'
import { formatNumber } from '@/lib/format'
import { FieldChips, OptionGroup } from '../analysis/common'
import { toNumber } from '../analysis/stats'
import { useAsyncCompute } from '../sheet/hooks'
import { bestLine, correlate, SAMPLE_ROWS, spread, strength, type Link } from './correlate'
import { shopExample } from './insightSamples'
import { num, short } from './say'
import { Answer, ChartBox, MiniTable, Studio, useChartTheme, WithData } from './shell'
import { guessColumns } from './when'

const DOTS = 1500

export default function Relationships() {
  return (
    <WithData hint="Open a file with a few number columns to see which ones move together, such as delivery time and rating." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [cols, setCols] = useState<number[]>(() => guess.numbers.slice(0, 8))
  const [byRank, setByRank] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const { value: links, busy, error } = useAsyncCompute(() => correlate(ds, cols, byRank), [ds, cols, byRank], cols.length > 1)
  const current = links?.find((l) => `${l.a}:${l.b}` === pick) ?? links?.[0]
  const text = guess.types.map((t, i) => (t === 'number' || t === 'integer' ? -1 : i)).filter((i) => i >= 0)
  const table = (): Table => ({ name: `${ds.name} relationships`, columns: ['column_a', 'column_b', 'correlation', 'rows', 'meaning'], rows: (links ?? []).map((l) => [ds.columns[l.a], ds.columns[l.b], l.r, l.n, strength(l)]) })
  return (
    <Studio
      picker={picker} title="Relationships" busy={busy} error={error} actions={links && links.length > 0 && <ExportMenu table={table} />}
      options={
        <>
          <OptionGroup label="Number columns"><FieldChips label="Number columns" columns={ds.columns} value={cols} onChange={setCols} exclude={text} max={12} /></OptionGroup>
          <OptionGroup label="Measure">
            <Segmented label="Measure" value={byRank ? 'rank' : 'line'} onChange={(v) => setByRank(v === 'rank')} options={[{ value: 'line', label: 'Straight line' }, { value: 'rank', label: 'Any steady rise' }]} />
            <p className="text-xs text-fg-subtle">“Any steady rise” also finds curved links, and extreme values affect it less.</p>
          </OptionGroup>
        </>
      }
      notes={current ? ['A link does not mean that one causes the other. Something else may drive both.', '1 means they rise together perfectly, −1 that one falls as the other rises, and 0 that there is no link.', ds.rows.length > SAMPLE_ROWS && `Worked out from ${formatNumber(SAMPLE_ROWS)} rows spread evenly through the file.`] : []}
    >
      {current && links ? (
        <>
          <Answer>{ds.columns[current.a]} and {ds.columns[current.b]}: {strength(current)}.</Answer>
          <Dots ds={ds} link={current} />
          <MiniTable
            label="All pairs" left={2} minWidth={520} head={['Columns', 'What it means', 'Strength']}
            rows={links.map((l) => ({
              key: `${l.a}:${l.b}`,
              cells: [
                <button key="b" type="button" aria-pressed={l === current} onClick={() => setPick(`${l.a}:${l.b}`)} className={cn('text-left hover:underline', l === current ? 'font-semibold text-fg' : 'text-accent')}>{ds.columns[l.a]} and {ds.columns[l.b]}</button>,
                <span key="s" className="text-fg-muted">{strength(l).replace(/^./, (c) => c.toUpperCase())}</span>,
                l.r === null ? 'None' : l.r.toFixed(2).replace('-', '−'),
              ],
            }))}
          />
        </>
      ) : (
        !busy && <EmptyState icon={<ChartScatter />} title="Choose at least two number columns">Each pair is checked for a link.</EmptyState>
      )}
    </Studio>
  )
}

function Dots({ ds, link }: { ds: Dataset; link: Link }) {
  const t = useChartTheme()
  const { points, most, total, line } = useMemo(() => {
    const all = ds.rows.map((r) => [toNumber(r[link.a] ?? null), toNumber(r[link.b] ?? null)]).filter((p): p is [number, number] => p[0] !== null && p[1] !== null)
    // Rows on the same spot become one larger dot, so a crowd doesn't look like a single row.
    const spots = new Map<string, { x: number; y: number; rows: number }>()
    for (const [x, y] of spread(all, DOTS)) {
      const s = spots.get(`${x}:${y}`)
      if (s) s.rows++
      else spots.set(`${x}:${y}`, { x, y, rows: 1 })
    }
    const list = [...spots.values()]
    return { points: list, most: Math.max(1, ...list.map((s) => s.rows)), total: all.length, line: bestLine(all) }
  }, [ds, link])
  const [lo, hi] = points.reduce(([a, b], p) => [Math.min(a, p.x), Math.max(b, p.x)], [Infinity, -Infinity])
  return (
    <div className="border-b border-line p-3">
      <p className="px-1 pb-1 text-xs text-fg-muted">
        {ds.columns[link.b]} (up) against {ds.columns[link.a]} (across), with the line of best fit{most > 1 && '. Bigger dots stand for more rows'}{total > DOTS && `. Showing ${formatNumber(DOTS)} of ${formatNumber(total)} rows`}
      </p>
      <ChartBox height={300} label={`${ds.columns[link.b]} against ${ds.columns[link.a]}`}>
        {(width, height) => (
          <ScatterChart width={width} height={height} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={t.grid} />
            <XAxis type="number" dataKey="x" name={ds.columns[link.a]} tick={t.tick} tickFormatter={short} stroke={t.axis} domain={['auto', 'auto']} />
            <YAxis type="number" dataKey="y" name={ds.columns[link.b]} tick={t.tick} tickFormatter={short} stroke={t.axis} width={52} domain={['auto', 'auto']} />
            <ZAxis type="number" dataKey="rows" name="Rows" domain={[1, Math.max(2, most)]} range={[36, most > 1 ? 420 : 36]} />
            <Tooltip contentStyle={t.tip} formatter={(v) => num(Number(v))} cursor={{ stroke: t.axis }} />
            <Scatter data={points} fill={t.colors[0]} fillOpacity={0.5} isAnimationActive={false} />
            {line && lo < hi && <ReferenceLine segment={[{ x: lo, y: line.at0 + line.slope * lo }, { x: hi, y: line.at0 + line.slope * hi }]} stroke={t.colors[1]} strokeWidth={2} ifOverflow="hidden" />}
          </ScatterChart>
        )}
      </ChartBox>
    </div>
  )
}
