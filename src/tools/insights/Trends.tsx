import { useMemo, useState, type ReactNode } from 'react'
import { LineChart as Icon } from 'lucide-react'
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from 'recharts'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Segmented, Select } from '@/components/ui/Field'
import { EmptyState, Stat } from '@/components/ui/misc'
import type { Dataset, Table } from '@/lib/data/types'
import { pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { shopExample } from './insightSamples'
import { num, pct, short, signed } from './say'
import { Answer, ChartBox, Key, Studio, useChartTheme, WithData } from './shell'
import { buildTrend, forecast, growth, SEASON, type TrendAgg } from './trend'
import { guessColumns, inPeriod, isoDay, NO_DATES, PERIODS, type Period } from './when'

export default function Trends() {
  return (
    <WithData hint="Open sales, visits or anything else with a date column to see how it changes and where it is heading." example={shopExample}>
      {(ds, picker) => <Tool ds={ds} picker={picker} />}
    </WithData>
  )
}

function Tool({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [date, setDate] = useState<number | null>(guess.dates[0] ?? null)
  const [value, setValue] = useState<number | null>(guess.numbers[0] ?? null)
  const [agg, setAgg] = useState<TrendAgg>(guess.numbers.length ? 'sum' : 'count')
  const [period, setPeriod] = useState<Period>('month')
  const [smooth, setSmooth] = useState(3)
  const [ahead, setAhead] = useState(3)
  const ready = date !== null && (agg === 'count' || value !== null)
  const { value: r, busy, error } = useAsyncCompute(() => {
    const trend = buildTrend(ds, { date: date!, value, agg, period, smooth })
    const whole = trend.partial ? trend.points.slice(0, -1) : trend.points
    return { trend, whole, next: ahead ? forecast(whole, period, ahead) : null, period, agg }
  }, [ds, date, value, agg, period, smooth, ahead], ready)
  const t = useChartTheme()
  const what = agg === 'count' ? 'Rows' : `${agg === 'avg' ? 'Average' : 'Total'} ${value === null ? '' : ds.columns[value]}`
  const unit = period
  const last = r?.whole.at(-1)
  const before = r?.whole.at(-2)
  const year = r && SEASON[r.period] && r.period !== 'day' ? r.whole.at(-1 - SEASON[r.period]) : undefined
  const change = growth(last?.value, before?.value)
  const overYear = growth(last?.value, year?.value)
  const high = r?.whole.reduce((a, b) => ((b.value ?? -Infinity) > (a.value ?? -Infinity) ? b : a), r.whole[0])

  const data = useMemo(() => {
    if (!r) return []
    const { points, partial } = r.trend
    const rows = points.map((p, i) => ({ label: p.label, value: partial && i === points.length - 1 ? null : p.value, average: p.average, next: null as number | null, range: null as [number, number] | null }))
    if (!r.next) return rows
    const joined = partial ? rows.slice(0, -1) : rows
    const end = joined.at(-1)
    // Join the forecast to the last real point, so the line has no gap.
    if (end && end.value !== null) Object.assign(end, { next: end.value, range: [end.value, end.value] })
    return [...joined, ...r.next.points.map((p) => ({ label: p.label, value: null, average: null, next: p.value, range: [p.low, p.high] as [number, number] }))]
  }, [r])
  const table = (): Table => ({
    name: `${ds.name} by ${period}`, columns: ['period_start', 'value', 'average', 'expected', 'expected_low', 'expected_high'],
    rows: [...(r?.trend.points ?? []).map((p) => [isoDay(p.start), p.value, p.average, null, null, null]), ...(r?.next?.points ?? []).map((p) => [isoDay(p.start), null, null, p.value, p.low, p.high])],
  })

  return (
    <Studio
      picker={picker} title="Over time" busy={busy} error={error ?? (date === null ? NO_DATES : null)}
      actions={r && r.trend.points.length > 0 && <><SaveDatasetButton table={table} source="Trend" /><ExportMenu table={table} /></>}
      options={
        <>
          <OptionGroup label="Date"><ColumnSelect label="Date" columns={ds.columns} value={date} onChange={setDate} /></OptionGroup>
          <OptionGroup label="Show">
            <Select aria-label="Show" value={agg} onChange={(e) => setAgg(e.target.value as TrendAgg)} className="h-8 text-[13px]">
              <option value="sum">Total of a column</option>
              <option value="avg">Average of a column</option>
              <option value="count">Number of rows</option>
            </Select>
            {agg !== 'count' && <ColumnSelect label="Number column" columns={ds.columns} value={value} onChange={setValue} />}
          </OptionGroup>
          <OptionGroup label="For each"><Segmented<Period> label="For each" value={period} onChange={setPeriod} options={PERIODS.slice(0, 4).map((p) => ({ ...p, label: p.value === 'quarter' ? 'Qtr' : p.label }))} /></OptionGroup>
          <OptionGroup label="Smooth out bumps">
            <Select aria-label="Smooth out bumps" value={smooth} onChange={(e) => setSmooth(Number(e.target.value))} className="h-8 text-[13px]">
              <option value={1}>Off</option>
              {[3, 7, 12, 30].map((n) => <option key={n} value={n}>Average of the last {n}</option>)}
            </Select>
          </OptionGroup>
          <OptionGroup label="Look ahead">
            <Select aria-label="Look ahead" value={ahead} onChange={(e) => setAhead(Number(e.target.value))} className="h-8 text-[13px]">
              <option value={0}>Off</option>
              {[3, 6, 12, 30].map((n) => <option key={n} value={n}>Next {n} {unit}s</option>)}
            </Select>
          </OptionGroup>
        </>
      }
      notes={r ? [
        r.trend.partial && `${r.trend.points.at(-1)!.label} has not finished (${num(r.trend.points.at(-1)!.value)} so far), so it is left out of the chart and the comparisons.`,
        r.trend.skipped > 0 && `${pluralize(r.trend.skipped, 'row')} had no usable date or number.`,
        r.next && `The forecast continues the recent trend${r.next.seasonal ? ' and the pattern that repeats through the seasons' : ''}. The shaded range should hold about 8 times in 10, as long as nothing new happens.`,
        ahead > 0 && !r.next && 'A forecast needs at least 8 finished periods. Try a shorter one, such as week.',
      ] : []}
    >
      {r && last ? (
        <>
          <Answer detail={r.next && `Expected ${inPeriod(r.next.points[0].label, r.period)}: about ${num(r.next.points[0].value)}, probably between ${num(r.next.points[0].low)} and ${num(r.next.points[0].high)}.`}>
            {what} {agg === 'count' ? 'were' : 'was'} {num(last.value)} {inPeriod(last.label, r.period)}
            {change !== null && before && `, ${change === 0 ? 'the same as' : `${pct(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than`} ${r.period === 'week' ? 'the week before' : r.period === 'day' ? 'the day before' : before.label}`}.
          </Answer>
          <div className="grid grid-cols-2 gap-2 p-4 pb-0 sm:grid-cols-4">
            <Stat label={`Change on the last ${unit}`} value={change === null ? 'Not known' : signed(change, pct)} />
            <Stat label="Change on a year before" value={overYear === null ? 'Not known' : signed(overYear, pct)} />
            <Stat label={`Best ${unit}${high ? ` (${high.label})` : ''}`} value={num(high?.value)} />
            <Stat label={`Typical ${unit}`} value={num(r.whole.reduce((a, p) => a + (p.value ?? 0), 0) / Math.max(1, r.whole.filter((p) => p.value !== null).length))} />
          </div>
          <Key items={[{ color: t.colors[0], label: what }, ...(smooth > 1 ? [{ color: t.colors[1], label: `Average of ${smooth} ${unit}s` }] : []), ...(r.next ? [{ color: t.colors[0], label: 'Forecast', dashed: true }, { color: t.colors[0], label: 'Likely range', band: true }] : [])]} />
          <div className="p-3 pt-2">
            <ChartBox height={340} label={`${what} by ${period}`}>
              {(width, height) => (
                <ComposedChart width={width} height={height} data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={t.grid} vertical={false} />
                  <XAxis dataKey="label" tick={t.tick} stroke={t.axis} minTickGap={28} />
                  <YAxis tick={t.tick} tickFormatter={short} stroke={t.axis} width={52} />
                  <Tooltip
                    cursor={{ stroke: t.axis }}
                    content={({ active, payload, label }) => {
                      const p = payload?.[0]?.payload as (typeof data)[number] | undefined
                      if (!active || !p) return null
                      return (
                        <div style={t.tip}>
                          <p className="font-semibold">{label}</p>
                          {p.value !== null && <p>{what}: {num(p.value)}</p>}
                          {p.average !== null && <p>Average: {num(p.average)}</p>}
                          {p.next !== null && p.value === null && <p>Expected: {num(p.next)}</p>}
                          {p.range && p.value === null && <p>Likely: {num(p.range[0])} to {num(p.range[1])}</p>}
                        </div>
                      )
                    }}
                  />
                  <Area dataKey="range" stroke="none" fill={t.colors[0]} fillOpacity={0.16} isAnimationActive={false} activeDot={false} />
                  <Line dataKey="value" stroke={t.colors[0]} strokeWidth={2} dot={data.length === 1} connectNulls isAnimationActive={false} />
                  {smooth > 1 && <Line dataKey="average" stroke={t.colors[1]} strokeWidth={2} dot={false} isAnimationActive={false} />}
                  <Line dataKey="next" stroke={t.colors[0]} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                </ComposedChart>
              )}
            </ChartBox>
          </div>
        </>
      ) : (
        !busy && <EmptyState icon={<Icon />} title={ready ? 'No rows have a usable date and number' : 'Choose a date column and a number'} />
      )}
    </Studio>
  )
}
