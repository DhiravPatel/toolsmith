import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { toast } from 'sonner'
import { AreaChart as AreaIcon, BarChart3, BarChartHorizontal, ChartColumnStacked, ChartLine, ChartPie, ChartScatter, Donut, Download, Layers } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell as PieCell, Legend, Line, LineChart, Pie, PieChart, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { DataGrid } from '@/components/data/DataGrid'
import { Button } from '@/components/ui/Button'
import { Input, Segmented, Select, Switch } from '@/components/ui/Field'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadBlob, downloadText } from '@/lib/download'
import { errorMessage, formatNumber, sanitizeFileName } from '@/lib/format'
import { inferTypes } from '@/lib/data/infer'
import { toCsv } from '@/lib/data/export'
import type { Cell, Dataset } from '@/lib/data/types'
import { cn } from '@/lib/cn'
import { buildChartData, buildScatter, foldSlices, MAX_RAW_POINTS, OTHER, X_KEY, type ChartAgg, type ChartSort, type ChartType, type Datum } from './chart'
import { buildChartSvg, svgToPng } from './chartExport'
import { ColumnSelect, FieldChips, NoDataset, OptionGroup } from './common'
import { cssVar, OTHER_COLOR, PALETTE, remapColumns, useDatasetChoice, useIsDark } from './theme'

const TYPES: { value: ChartType; label: string; icon: ReactNode }[] = [
  { value: 'bar', label: 'Bar', icon: <BarChart3 /> },
  { value: 'hbar', label: 'Horizontal bar', icon: <BarChartHorizontal /> },
  { value: 'stacked', label: 'Stacked bar', icon: <ChartColumnStacked /> },
  { value: 'line', label: 'Line', icon: <ChartLine /> },
  { value: 'area', label: 'Area', icon: <AreaIcon /> },
  { value: 'stackedArea', label: 'Stacked area', icon: <Layers /> },
  { value: 'scatter', label: 'Scatter', icon: <ChartScatter /> },
  { value: 'pie', label: 'Pie', icon: <ChartPie /> },
  { value: 'donut', label: 'Donut', icon: <Donut /> },
]

const AGG_OPTIONS: { value: ChartAgg; label: string }[] = [
  { value: 'sum', label: 'Sum' },
  { value: 'count', label: 'Count' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'none', label: 'None (raw rows)' },
]

const MAX_CATEGORIES = 1000
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const tickNum = (v: unknown) => (typeof v === 'number' ? compact.format(v) : String(v))
const fullNum = (v: unknown) => (typeof v === 'number' ? full.format(v) : String(v ?? ''))
const truncate = (s: string, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

interface Options {
  type: ChartType
  x: string | null
  ys: string[]
  agg: ChartAgg
  series: string | null
  sort: ChartSort
  topN: number
  title: string
  xLabel: string
  yLabel: string
  legend: boolean
}

const DEFAULTS: Options = { type: 'bar', x: null, ys: [], agg: 'sum', series: null, sort: 'none', topN: 0, title: '', xLabel: '', yLabel: '', legend: true }

export default function ChartBuilder() {
  const [ds, choose] = useDatasetChoice()
  const [opts, setOpts] = useToolState<Options>('options', DEFAULTS)
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset />
      </ToolLayout>
    )
  return <ChartWorkspace ds={ds} choose={choose} opts={{ ...DEFAULTS, ...opts }} setOpts={(p) => setOpts((o) => ({ ...DEFAULTS, ...o, ...p }))} />
}

function ChartWorkspace({ ds, choose, opts, setOpts }: { ds: Dataset; choose: (id: string) => void; opts: Options; setOpts: (p: Partial<Options>) => void }) {
  const dark = useIsDark()
  const chartRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useToolState<'chart' | 'table'>('view', 'chart')
  const cols = ds.columns
  const types = useMemo(() => inferTypes(ds), [ds])

  // Resolve stored names; fall back to sensible defaults for this dataset.
  const x = opts.x !== null && cols.includes(opts.x) ? cols.indexOf(opts.x) : Math.max(0, types.findIndex((t) => t === 'text'), types.findIndex((t) => t === 'date'))
  const ys = useMemo(() => {
    const stored = remapColumns(opts.ys, cols)
    if (stored.length) return stored
    // Default: the first numeric column that doesn't look like an identifier.
    const numeric = types.map((t, i) => (t === 'number' || t === 'integer' ? i : -1)).filter((i) => i >= 0 && i !== x)
    return numeric.filter((i) => !/(^|_|\s)(id|key|code|zip|year)$/i.test(cols[i])).slice(0, 1)
  }, [opts.ys, cols, types, x])
  const series = opts.series !== null && cols.includes(opts.series) ? cols.indexOf(opts.series) : null
  const isScatter = opts.type === 'scatter'
  const isPie = opts.type === 'pie' || opts.type === 'donut'
  const agg: ChartAgg = isScatter ? 'none' : opts.agg

  const spec = useDebounced({ ds, x, ys: ys.join(','), agg, series: isPie ? null : series, sort: opts.sort, topN: opts.topN, type: opts.type }, ds.rows.length > 200_000 ? 250 : 60)

  const built = useMemo(() => {
    const yList = spec.ys ? spec.ys.split(',').map(Number) : []
    try {
      if (spec.type === 'scatter') {
        if (yList.length === 0) return { error: 'Choose a numeric Y field for the scatter plot.' }
        const s = buildScatter(spec.ds, spec.x, yList[0], spec.series)
        if (!s.total) return { error: `“${spec.ds.columns[spec.x]}” and “${spec.ds.columns[yList[0]]}” need numeric values for a scatter plot.` }
        return { scatter: s }
      }
      if (spec.agg !== 'count' && yList.length === 0) return { error: 'Choose a Y field, or use the Count aggregation.' }
      const isPieSpec = spec.type === 'pie' || spec.type === 'donut'
      const res = buildChartData(spec.ds, { x: spec.x, ys: isPieSpec ? yList.slice(0, 1) : yList, agg: spec.agg, series: spec.series, sort: spec.sort, topN: spec.topN })
      let data = res.data
      let cut = 0
      if (isPieSpec) data = foldSlices(data.filter((d) => typeof d[res.keys[0]] === 'number' && (d[res.keys[0]] as number) > 0), res.keys[0])
      else if (data.length > MAX_CATEGORIES) {
        cut = data.length - MAX_CATEGORIES
        data = data.slice(0, MAX_CATEGORIES)
      }
      return { chart: { ...res, data, cut } }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [spec])

  const theme = useMemo(() => {
    void dark
    return {
      palette: dark ? PALETTE.dark : PALETTE.light,
      other: dark ? OTHER_COLOR.dark : OTHER_COLOR.light,
      surface: cssVar('--surface', dark ? '#111114' : '#ffffff'),
      fg: cssVar('--fg', dark ? '#f4f4f5' : '#18181b'),
      muted: cssVar('--fg-subtle', '#71717a'),
      grid: cssVar('--line', dark ? '#232327' : '#e4e4e7'),
      axis: cssVar('--line-strong', dark ? '#34343a' : '#d4d4d8'),
    }
  }, [dark])

  const keys = built.chart ? (isPie ? built.chart.data.map((d) => String(d[X_KEY])) : built.chart.keys) : built.scatter ? built.scatter.series.map((s) => s.key) : []
  const colorOf = (key: string, i: number) => (key === OTHER ? theme.other : theme.palette[i % theme.palette.length])

  const tableData = useMemo(() => {
    if (built.chart) {
      const k = isPie ? [built.chart.keys[0]] : built.chart.keys
      return { columns: [cols[x] ?? 'x', ...k], rows: built.chart.data.map((d) => [d[X_KEY], ...k.map((kk) => d[kk])] as Cell[]) }
    }
    if (built.scatter) return { columns: ['series', cols[x], cols[ys[0]]], rows: built.scatter.series.flatMap((s) => s.points.map((p) => [s.key, p.x, p.y] as Cell[])) }
    return { columns: [], rows: [] }
  }, [built, isPie, cols, x, ys])

  const tsv = () => [tableData.columns.join('\t'), ...tableData.rows.map((r) => r.map((v) => (v === null ? '' : String(v))).join('\t'))].join('\n')
  const fileBase = sanitizeFileName(opts.title || `${ds.name} chart`)
  const legendItems = keys.map((k, i) => ({ label: k, color: colorOf(k, i) }))

  const exportAs = async (format: 'png' | 'svg') => {
    if (view !== 'chart' || !chartRef.current) {
      toast.error('Switch to the chart view to export an image.')
      return
    }
    const out = buildChartSvg(chartRef.current, { title: opts.title, legend: opts.legend && (keys.length > 1 || isPie) ? legendItems : [], background: theme.surface, foreground: theme.fg, muted: theme.muted })
    if (!out) return toast.error('Nothing to export yet.')
    try {
      const ok = format === 'svg' ? downloadText(out.svg, `${fileBase}.svg`) : downloadBlob(await svgToPng(out.svg, out.width, out.height, theme.surface, 2), `${fileBase}.png`)
      if (!ok) toast.error('Your browser blocked the download.')
    } catch (e) {
      toast.error('Export failed', { description: errorMessage(e) })
    }
  }

  const notes: string[] = []
  if (built.chart?.hidden) notes.push(`Top ${formatNumber(opts.topN)} shown; ${formatNumber(built.chart.hidden)} smaller categories hidden.`)
  if (built.chart?.cut) notes.push(`Showing the first ${formatNumber(MAX_CATEGORIES)} categories — use Top N to focus.`)
  if (built.chart?.capped) notes.push(`Without aggregation, ${formatNumber(MAX_RAW_POINTS)} evenly sampled rows of ${formatNumber(ds.rows.length)} are plotted.`)
  if (built.chart?.folded) notes.push(`${formatNumber(built.chart.folded)} smaller series grouped into “Other”.`)
  if (built.scatter?.sampled) notes.push(`Sampled ${formatNumber(MAX_RAW_POINTS)} of ${formatNumber(built.scatter.total)} points for speed.`)
  if (built.scatter?.folded) notes.push(`Scatter shows up to 3 series; ${formatNumber(built.scatter.folded)} grouped into “Other”.`)

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <div className="ml-auto flex items-center gap-2">
          <CopyButton text={tsv} label="Copy data" withText disabled={!tableData.rows.length} />
          <Menu
            trigger={
              <Button size="sm" variant="primary" icon={<Download aria-hidden />} disabled={!keys.length}>
                Export
              </Button>
            }
          >
            <MenuLabel>Download chart</MenuLabel>
            <MenuItem onSelect={() => void exportAs('png')} hint="2×">
              PNG image
            </MenuItem>
            <MenuItem onSelect={() => void exportAs('svg')}>SVG vector</MenuItem>
            <MenuItem onSelect={() => downloadText(toCsv({ name: fileBase, ...tableData }), `${fileBase}.csv`)} disabled={!tableData.rows.length}>
              Data as CSV
            </MenuItem>
          </Menu>
        </div>
      </Toolbar>

      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-15rem)] lg:min-h-[560px] lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]">
        <Pane title="Chart setup" fill={false} bodyClassName="p-3.5">
          <div className="space-y-5">
            <OptionGroup label="Chart type">
              <div role="radiogroup" aria-label="Chart type" className="grid grid-cols-3 gap-1.5">
                {TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={opts.type === t.value}
                    onClick={() => setOpts({ type: t.value })}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium ring-1 transition-colors ring-inset [&_svg]:size-4',
                      opts.type === t.value ? 'bg-accent-soft text-accent-soft-fg ring-accent/30' : 'text-fg-muted ring-line hover:bg-surface-2 hover:text-fg',
                    )}
                  >
                    {t.icon}
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            </OptionGroup>

            <OptionGroup label={isScatter ? 'X axis (numeric)' : isPie ? 'Slices (category)' : 'X axis (group by)'}>
              <ColumnSelect label="X field" columns={cols} value={x} onChange={(v) => setOpts({ x: v === null ? null : cols[v] })} />
            </OptionGroup>

            <OptionGroup label={isScatter ? 'Y axis (numeric)' : isPie ? 'Value' : 'Y values'}>
              <FieldChips label="Y fields" columns={cols} value={ys} onChange={(v) => setOpts({ ys: v.map((i) => cols[i]) })} max={isScatter || isPie || series !== null ? 1 : 8} exclude={[x]} />
              {!isScatter && (
                <Select aria-label="Aggregation" value={agg} onChange={(e) => setOpts({ agg: e.target.value as ChartAgg })} className="mt-1.5 h-8 text-[13px]">
                  {AGG_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      Aggregate: {a.label}
                    </option>
                  ))}
                </Select>
              )}
            </OptionGroup>

            {!isPie && (
              <OptionGroup label="Series / colour by">
                <ColumnSelect label="Series field" columns={cols} value={series} onChange={(v) => setOpts({ series: v === null ? null : cols[v] })} noneLabel="None" />
              </OptionGroup>
            )}

            {!isScatter && (
              <OptionGroup label="Order & limit">
                <div className="flex gap-1.5">
                  <Select aria-label="Sort" value={opts.sort} onChange={(e) => setOpts({ sort: e.target.value as ChartSort })} className="h-8 min-w-0 flex-1 text-[13px]">
                    <option value="none">Original order</option>
                    <option value="x-asc">X ascending</option>
                    <option value="x-desc">X descending</option>
                    <option value="y-desc">Value, high → low</option>
                    <option value="y-asc">Value, low → high</option>
                  </Select>
                  <Input
                    type="number"
                    min={0}
                    aria-label="Top N categories (0 for all)"
                    title="Top N categories (0 = all)"
                    placeholder="Top N"
                    value={opts.topN || ''}
                    onChange={(e) => setOpts({ topN: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                    className="h-8 w-20 text-[13px]"
                  />
                </div>
              </OptionGroup>
            )}

            <OptionGroup label="Labels">
              <div className="space-y-1.5">
                <Input aria-label="Chart title" placeholder="Chart title" value={opts.title} onChange={(e) => setOpts({ title: e.target.value })} className="h-8 text-[13px]" />
                {!isPie && (
                  <div className="flex gap-1.5">
                    <Input aria-label="X axis label" placeholder="X axis label" value={opts.xLabel} onChange={(e) => setOpts({ xLabel: e.target.value })} className="h-8 min-w-0 text-[13px]" />
                    <Input aria-label="Y axis label" placeholder="Y axis label" value={opts.yLabel} onChange={(e) => setOpts({ yLabel: e.target.value })} className="h-8 min-w-0 text-[13px]" />
                  </div>
                )}
                <Switch label="Legend" checked={opts.legend} onCheckedChange={(v) => setOpts({ legend: v })} className="pt-1.5" />
              </div>
            </OptionGroup>
          </div>
        </Pane>

        <Pane
          title={opts.title || 'Chart'}
          meta={built.chart ? <Badge>{formatNumber(built.chart.data.length)} points</Badge> : built.scatter ? <Badge>{formatNumber(built.scatter.series.reduce((n, s) => n + s.points.length, 0))} points</Badge> : null}
          actions={
            <Segmented<'chart' | 'table'>
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'chart', label: 'Chart' },
                { value: 'table', label: 'Table' },
              ]}
            />
          }
          footer={notes.length > 0 && <span className="flex flex-col gap-0.5">{notes.map((n) => <span key={n}>{n}</span>)}</span>}
        >
          {built.error ? (
            <div className="p-4">
              <Notice tone="warning">{built.error}</Notice>
            </div>
          ) : !keys.length ? (
            <EmptyState icon={<BarChart3 />} title="Nothing to plot">
              The chosen fields have no values to chart. Try another field or aggregation.
            </EmptyState>
          ) : view === 'table' ? (
            <DataGrid label="Chart data" columns={tableData.columns} rows={tableData.rows} />
          ) : (
            <div ref={chartRef} className="h-full min-h-[320px] p-3 pr-5" role="img" aria-label={`${TYPES.find((t) => t.value === opts.type)?.label} chart of ${keys.slice(0, 8).join(', ')} by ${cols[x]}`}>
              <SizedChart>{(size) => renderChart({ type: opts.type, built, keys, colorOf, theme, opts, xName: cols[x] ?? 'x', size })}</SizedChart>
            </div>
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

interface Theme {
  palette: string[]
  other: string
  surface: string
  fg: string
  muted: string
  grid: string
  axis: string
}

function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const next = { width: Math.floor(r.width), height: Math.floor(r.height) }
      setSize((s) => (s && s.width === next.width && s.height === next.height ? s : next))
    }
    measure()
    const obs = new ResizeObserver(measure)
    obs.observe(el)
    return () => obs.disconnect()
  }, [ref])
  return size
}

/** Measures its box and renders the chart at that exact size (deterministic, also for export). */
function SizedChart({ children }: { children: (size: { width: number; height: number }) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const size = useSize(ref)
  return (
    <div ref={ref} className="relative h-full w-full overflow-hidden">
      {size && size.width > 0 && size.height > 0 && children(size)}
    </div>
  )
}

interface RenderArgs {
  type: ChartType
  built: { chart?: { data: Datum[]; keys: string[] }; scatter?: ReturnType<typeof buildScatter> }
  keys: string[]
  colorOf: (key: string, i: number) => string
  theme: Theme
  opts: Options
  xName: string
  size: { width: number; height: number }
}

function renderChart({ type, built, keys, colorOf, theme, opts, xName, size }: RenderArgs) {
  const dims = { width: size.width, height: size.height }
  const tick = { fill: theme.muted, fontSize: 11 }
  const tooltip = (
    <Tooltip
      formatter={(v) => fullNum(v)}
      cursor={{ fill: theme.grid, fillOpacity: 0.5, stroke: theme.axis }}
      contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--shadow-lift)', fontSize: 12, color: 'var(--fg)' }}
      labelStyle={{ color: 'var(--fg)', fontWeight: 600, marginBottom: 4 }}
      itemStyle={{ color: 'var(--fg-muted)', padding: 0 }}
    />
  )
  const showLegend = opts.legend && (keys.length > 1 || type === 'pie' || type === 'donut')
  const legend = showLegend ? <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} formatter={(v) => <span style={{ color: theme.muted }}>{String(v)}</span>} /> : null
  const xLabel = opts.xLabel ? { value: opts.xLabel, position: 'insideBottom' as const, offset: -2, fill: theme.muted, fontSize: 12 } : undefined
  const yLabel = opts.yLabel ? { value: opts.yLabel, angle: -90, position: 'insideLeft' as const, fill: theme.muted, fontSize: 12, style: { textAnchor: 'middle' as const } } : undefined
  const margin = { top: 8, right: 8, bottom: opts.xLabel ? 18 : 4, left: opts.yLabel ? 12 : 0 }
  const grid = <CartesianGrid stroke={theme.grid} strokeDasharray="0" vertical={false} />
  const data = built.chart?.data ?? []
  const many = data.length > 60

  if (type === 'scatter' && built.scatter) {
    return (
      <ScatterChart {...dims} margin={margin}>
        <CartesianGrid stroke={theme.grid} />
        <XAxis type="number" dataKey="x" name={xName} tick={tick} tickFormatter={tickNum} stroke={theme.axis} label={xLabel} domain={['auto', 'auto']} />
        <YAxis type="number" dataKey="y" name={keys[0]} tick={tick} tickFormatter={tickNum} stroke={theme.axis} label={yLabel} width={56} domain={['auto', 'auto']} />
        {tooltip}
        {legend}
        {built.scatter.series.map((s, i) => (
          <Scatter key={s.key} name={s.key} data={s.points} fill={colorOf(s.key, i)} fillOpacity={0.75} stroke={theme.surface} strokeWidth={1} isAnimationActive={false} />
        ))}
      </ScatterChart>
    )
  }

  if (type === 'pie' || type === 'donut') {
    const key = built.chart?.keys[0] ?? ''
    return (
      <PieChart {...dims}>
        {tooltip}
        {legend}
        <Pie data={data} dataKey={key} nameKey={X_KEY} innerRadius={type === 'donut' ? '55%' : 0} outerRadius="80%" paddingAngle={data.length > 1 ? 1 : 0} stroke={theme.surface} strokeWidth={2} isAnimationActive={false} label={
            data.length <= 8
              ? ({ x, y, percent, textAnchor }: { x?: number; y?: number; percent?: number; textAnchor?: string }) => (
                  <text x={x} y={y} fill={theme.muted} fontSize={12} textAnchor={textAnchor as 'start' | 'middle' | 'end'} dominantBaseline="central">
                    {`${Math.round((percent ?? 0) * 100)}%`}
                  </text>
                )
              : false
          } labelLine={false}>
          {data.map((d, i) => (
            <PieCell key={String(d[X_KEY])} fill={colorOf(String(d[X_KEY]), i)} />
          ))}
        </Pie>
      </PieChart>
    )
  }

  const xAxis = (
    <XAxis dataKey={X_KEY} tick={tick} tickFormatter={(v) => truncate(String(v))} stroke={theme.axis} label={xLabel} interval="preserveStartEnd" minTickGap={8} />
  )
  const yAxis = <YAxis tick={tick} tickFormatter={tickNum} stroke={theme.axis} label={yLabel} width={56} />

  if (type === 'hbar') {
    return (
      <BarChart {...dims} data={data} layout="vertical" margin={margin} barCategoryGap="20%">
        <CartesianGrid stroke={theme.grid} horizontal={false} />
        <XAxis type="number" tick={tick} tickFormatter={tickNum} stroke={theme.axis} label={xLabel} />
        <YAxis type="category" dataKey={X_KEY} tick={tick} tickFormatter={(v) => truncate(String(v), 16)} stroke={theme.axis} width={110} label={yLabel} interval={data.length > 40 ? 'preserveStartEnd' : 0} />
        {tooltip}
        {legend}
        {keys.map((k, i) => (
          <Bar key={k} dataKey={k} fill={colorOf(k, i)} radius={[0, 4, 4, 0]} maxBarSize={36} isAnimationActive={false} />
        ))}
      </BarChart>
    )
  }

  if (type === 'bar' || type === 'stacked') {
    const stacked = type === 'stacked'
    return (
      <BarChart {...dims} data={data} margin={margin} barCategoryGap="20%" barGap={2}>
        {grid}
        {xAxis}
        {yAxis}
        {tooltip}
        {legend}
        {keys.map((k, i) => (
          <Bar
            key={k}
            dataKey={k}
            fill={colorOf(k, i)}
            stackId={stacked ? 'a' : undefined}
            radius={stacked ? (i === keys.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0]}
            stroke={stacked ? theme.surface : undefined}
            strokeWidth={stacked ? 1 : 0}
            maxBarSize={48}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    )
  }

  if (type === 'line') {
    return (
      <LineChart {...dims} data={data} margin={margin}>
        {grid}
        {xAxis}
        {yAxis}
        {tooltip}
        {legend}
        {keys.map((k, i) => (
          <Line key={k} type="monotone" dataKey={k} stroke={colorOf(k, i)} strokeWidth={2} dot={many ? false : { r: 3, strokeWidth: 0, fill: colorOf(k, i) }} activeDot={{ r: 5, stroke: theme.surface, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
        ))}
      </LineChart>
    )
  }

  const stacked = type === 'stackedArea'
  return (
    <AreaChart {...dims} data={data} margin={margin}>
      {grid}
      {xAxis}
      {yAxis}
      {tooltip}
      {legend}
      {keys.map((k, i) => (
        <Area key={k} type="monotone" dataKey={k} stackId={stacked ? 'a' : undefined} stroke={colorOf(k, i)} strokeWidth={2} fill={colorOf(k, i)} fillOpacity={stacked ? 0.55 : 0.18} connectNulls isAnimationActive={false} />
      ))}
    </AreaChart>
  )
}
