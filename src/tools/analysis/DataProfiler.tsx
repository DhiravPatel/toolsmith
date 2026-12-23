import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CalendarRange, Download, Hash, Info, Search, ToggleLeft, Type as TypeIcon, CircleSlash } from 'lucide-react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { Button } from '@/components/ui/Button'
import { Input, Segmented } from '@/components/ui/Field'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { Badge, Card, Spinner, Stat } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { downloadText } from '@/lib/download'
import { errorMessage, formatBytes, formatNumber, pluralize, sanitizeFileName } from '@/lib/format'
import type { ColumnType, Dataset } from '@/lib/data/types'
import { cn } from '@/lib/cn'
import { profileTable, profileToJson, profileToMarkdown, type ColumnProfile, type DatasetProfile } from './profile'
import { NoDataset, ProgressBar } from './common'
import { fmtNum, useDatasetChoice } from './theme'

const TYPE_META: Record<ColumnType, { label: string; icon: ReactNode; tone: 'accent' | 'info' | 'success' | 'warning' | 'neutral' }> = {
  integer: { label: 'Integer', icon: <Hash />, tone: 'info' },
  number: { label: 'Decimal', icon: <Hash />, tone: 'info' },
  text: { label: 'Text', icon: <TypeIcon />, tone: 'neutral' },
  date: { label: 'Date', icon: <CalendarRange />, tone: 'success' },
  boolean: { label: 'Boolean', icon: <ToggleLeft />, tone: 'accent' },
  empty: { label: 'Empty', icon: <CircleSlash />, tone: 'warning' },
}

type Filter = 'all' | 'issues'

export default function DataProfiler() {
  const [ds, choose] = useDatasetChoice()
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a CSV, Excel or JSON file to see types, nulls, distinct values and distributions for every column. Nothing leaves your browser." />
      </ToolLayout>
    )
  return <Profiler ds={ds} choose={choose} />
}

function Profiler({ ds, choose }: { ds: Dataset; choose: (id: string) => void }) {
  const [state, setState] = useState<{ ds: Dataset; profile: DatasetProfile } | null>(null)
  const [progress, setProgress] = useState(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useToolState<Filter>('filter', 'all')
  const run = useRef(0)

  useEffect(() => {
    const id = ++run.current
    profileTable(ds, (p) => id === run.current && setProgress(p), () => id !== run.current)
      .then((profile) => {
        if (profile && id === run.current) setState({ ds, profile })
      })
      .catch((e) => toast.error('Profiling failed', { description: errorMessage(e) }))
  }, [ds])

  const profile = state?.ds === ds ? state.profile : null
  const flagged = useMemo(() => new Set(profile?.warnings.map((w) => w.column).filter(Boolean)), [profile])
  const shown = useMemo(() => {
    if (!profile) return []
    const q = query.trim().toLowerCase()
    return profile.profiles.filter((p) => (!q || p.name.toLowerCase().includes(q)) && (filter === 'all' || flagged.has(p.name)))
  }, [profile, query, filter, flagged])

  const base = sanitizeFileName(`${ds.name} profile`)

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <ToolbarDivider />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Input aria-label="Filter columns" placeholder="Filter columns…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 w-48 pl-8 text-[13px]" />
        </div>
        <Segmented<Filter>
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All columns' },
            { value: 'issues', label: 'With issues' },
          ]}
        />
        <div className="ml-auto">
          <Menu
            trigger={
              <Button size="sm" variant="primary" icon={<Download aria-hidden />} disabled={!profile}>
                Export profile
              </Button>
            }
          >
            <MenuLabel>Download as</MenuLabel>
            <MenuItem onSelect={() => profile && downloadText(profileToJson(profile), `${base}.json`)}>JSON</MenuItem>
            <MenuItem onSelect={() => profile && downloadText(profileToMarkdown(profile), `${base}.md`)}>Markdown report</MenuItem>
          </Menu>
        </div>
      </Toolbar>

      {!profile ? (
        <Card className="flex flex-1 flex-col items-center justify-center gap-4 p-10">
          <Spinner />
          <p className="text-sm text-fg-muted">
            Profiling {formatNumber(ds.rows.length)} rows × {ds.columns.length} columns…
          </p>
          <div className="w-64">
            <ProgressBar value={progress} label="Profiling progress" />
          </div>
        </Card>
      ) : (
        <div className="space-y-3 pb-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Rows" value={formatNumber(profile.rows)} />
            <Stat label="Columns" value={formatNumber(profile.columns)} />
            <Stat label="Duplicate rows" value={<span className={profile.duplicateRows ? 'text-warning' : undefined}>{formatNumber(profile.duplicateRows)}</span>} />
            <Stat label="Missing cells" value={profile.missingCells ? `${profile.missingPct < 0.05 ? '<0.1' : profile.missingPct.toFixed(1)}% · ${formatNumber(profile.missingCells)}` : 'None'} />
            <Stat label="Memory (est.)" value={formatBytes(profile.memoryBytes)} className="col-span-2 sm:col-span-1" />
          </div>

          <Warnings profile={profile} />

          {shown.length === 0 ? (
            <Card className="p-8 text-center text-sm text-fg-muted">{filter === 'issues' && !query ? 'No column has data-quality warnings.' : 'No columns match the filter.'}</Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {shown.map((p) => (
                <ColumnCard key={p.index} p={p} rows={profile.rows} warned={flagged.has(p.name)} />
              ))}
            </div>
          )}
        </div>
      )}
    </ToolLayout>
  )
}

function Warnings({ profile }: { profile: DatasetProfile }) {
  const [open, setOpen] = useState(true)
  if (!profile.warnings.length)
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl bg-success-soft px-3.5 py-2.5 text-[13px] text-success ring-1 ring-success/20 ring-inset">
        <Info className="size-4" aria-hidden /> No data-quality issues found.
      </div>
    )
  const warnings = profile.warnings.filter((w) => w.severity === 'warning').length
  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[13px] font-semibold text-fg hover:bg-surface-2">
        <AlertTriangle className="size-4 text-warning" aria-hidden />
        Data quality
        {warnings > 0 && <Badge tone="warning">{pluralize(warnings, 'warning')}</Badge>}
        {profile.warnings.length - warnings > 0 && <Badge tone="info">{pluralize(profile.warnings.length - warnings, 'note')}</Badge>}
        <span className="ml-auto text-xs font-normal text-fg-subtle">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <ul className="max-h-56 divide-y divide-line overflow-auto border-t border-line">
          {profile.warnings.map((w, i) => (
            <li key={i} className="flex items-start gap-2.5 px-3.5 py-2 text-[13px]">
              {w.severity === 'warning' ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-label="Warning" /> : <Info className="mt-0.5 size-3.5 shrink-0 text-info" aria-label="Note" />}
              <span className="min-w-0">
                {w.column && <span className="mr-1.5 font-mono text-[12px] font-semibold text-fg">{w.column}</span>}
                <span className="text-fg-muted">{w.message}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Meter({ value, tone = 'accent', label }: { value: number; tone?: 'accent' | 'warning' | 'danger' | 'muted'; label: string }) {
  const color = { accent: 'bg-accent', warning: 'bg-warning', danger: 'bg-danger', muted: 'bg-fg-subtle/60' }[tone]
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className={cn('h-full rounded-full', color)} style={{ width: `${Math.min(100, value * 100)}%` }} />
    </div>
  )
}

function KV({ k, v, warn }: { k: string; v: ReactNode; warn?: boolean }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2 py-0.5">
      <dt className="shrink-0 text-fg-subtle">{k}</dt>
      <dd className={cn('truncate text-right font-mono tabular-nums', warn ? 'text-warning' : 'text-fg')}>{v}</dd>
    </div>
  )
}

function ColumnCard({ p, rows, warned }: { p: ColumnProfile; rows: number; warned: boolean }) {
  const meta = TYPE_META[p.type]
  const nullPct = rows ? p.nulls / rows : 0
  const topMax = p.top[0]?.count ?? 1
  return (
    <Card className={cn('flex min-w-0 flex-col p-3.5', warned && 'ring-1 ring-warning/30')}>
      <header className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-mono text-[13px] font-semibold text-fg" title={p.name}>
          {p.name}
        </h3>
        {p.mixed && <Badge tone="warning">Mixed</Badge>}
        <Badge tone={meta.tone}>
          <span className="[&_svg]:size-3" aria-hidden>
            {meta.icon}
          </span>
          {meta.label}
        </Badge>
      </header>

      <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
        <div>
          <div className="text-fg-subtle">Values</div>
          <div className="font-mono font-semibold text-fg tabular-nums">{formatNumber(p.count)}</div>
        </div>
        <div>
          <div className="text-fg-subtle">Distinct</div>
          <div className="font-mono font-semibold text-fg tabular-nums" title={p.distinctExact ? undefined : 'Approximate (HyperLogLog estimate)'}>
            {p.distinctExact ? '' : '≈'}
            {formatNumber(p.distinct)}
          </div>
        </div>
        <div>
          <div className="text-fg-subtle">Nulls</div>
          <div className={cn('font-mono font-semibold tabular-nums', nullPct >= 0.5 ? 'text-warning' : 'text-fg')}>
            {formatNumber(p.nulls)} <span className="font-normal text-fg-subtle">({(nullPct * 100).toFixed(nullPct > 0 && nullPct < 0.1 ? 1 : 0)}%)</span>
          </div>
        </div>
      </div>
      <div className="mt-1.5">
        <Meter value={nullPct} tone={nullPct >= 0.5 ? 'warning' : 'muted'} label={`${p.name}: ${(nullPct * 100).toFixed(1)}% null`} />
      </div>
      {!p.distinctExact && <p className="mt-1.5 text-[11px] text-fg-subtle">Over {formatNumber(100_000)} distinct values: count is estimated, top values are approximate.</p>}

      {p.numeric && (
        <div className="mt-3">
          <Histogram bins={p.numeric.histogram.bins} min={p.numeric.histogram.min} width={p.numeric.histogram.width} label={p.name} />
          <dl className="mt-2 grid grid-cols-2 gap-x-4 text-[12px]">
            <KV k="Min" v={fmtNum(p.numeric.min)} />
            <KV k="Max" v={fmtNum(p.numeric.max)} />
            <KV k="Mean" v={fmtNum(p.numeric.mean)} />
            <KV k="Median" v={fmtNum(p.numeric.median)} />
            <KV k="P25" v={fmtNum(p.numeric.p25)} />
            <KV k="P75" v={fmtNum(p.numeric.p75)} />
            <KV k="Std dev" v={fmtNum(p.numeric.std)} />
            <KV k="Zeros" v={formatNumber(p.numeric.zeros)} />
            <KV k="Negatives" v={formatNumber(p.numeric.negatives)} />
          </dl>
        </div>
      )}

      {p.date && (
        <dl className="mt-3 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12px]">
          <KV k="Earliest" v={p.date.min} />
          <KV k="Latest" v={p.date.max} />
          <KV k="Span" v={`${formatNumber(p.date.spanDays)} days`} />
        </dl>
      )}

      {p.text && (
        <div className="mt-3">
          <dl className="grid grid-cols-2 gap-x-4 text-[12px]">
            <KV k="Min length" v={formatNumber(p.text.minLength)} />
            <KV k="Max length" v={formatNumber(p.text.maxLength)} />
            <KV k="Avg length" v={fmtNum(p.text.avgLength, 1)} />
            <KV k="Empty" v={formatNumber(p.text.empty)} warn={p.text.empty > 0} />
            <KV k="Whitespace" v={formatNumber(p.text.whitespace)} warn={p.text.whitespace > 0} />
          </dl>
          {p.text.patterns.length > 0 && (
            <div className="mt-2">
              <div className="mb-1 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">Patterns</div>
              <ul className="space-y-0.5 text-[12px]">
                {p.text.patterns.slice(0, 3).map((pt) => (
                  <li key={pt.pattern} className="flex min-w-0 items-center gap-2">
                    <code className="shrink-0 rounded bg-surface-2 px-1.5 font-mono text-[11px] text-[var(--syn-property)]">{pt.pattern}</code>
                    <span className="min-w-0 truncate text-fg-muted" title={pt.example}>
                      e.g. {pt.example}
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-fg-subtle tabular-nums">{formatNumber(pt.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {p.top.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">Top values</div>
          <ul className="space-y-1">
            {p.top.map((t) => (
              <li key={t.value} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[12px]">
                <span className="truncate text-fg" title={t.value}>
                  {t.value === '' ? <em className="text-fg-subtle">(empty)</em> : t.value}
                </span>
                <span className="font-mono text-fg-subtle tabular-nums">
                  {formatNumber(t.count)} · {((t.count / Math.max(1, p.count)) * 100).toFixed(1)}%
                </span>
                <div className="col-span-2 h-1 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-accent/70" style={{ width: `${(t.count / topMax) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function Histogram({ bins, min, width, label }: { bins: number[]; min: number; width: number; label: string }) {
  const max = Math.max(1, ...bins)
  const W = 200
  const H = 44
  const bw = W / bins.length
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-12 w-full" role="img" aria-label={`Distribution of ${label}`}>
        <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--line-strong)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {bins.map((c, i) => {
          const h = c ? Math.max(1.5, (c / max) * (H - 2)) : 0
          const lo = min + i * width
          return (
            <rect key={i} x={i * bw + 0.6} y={H - 1 - h} width={Math.max(0.5, bw - 1.2)} height={h} rx={1} fill="var(--accent)" fillOpacity={0.75}>
              <title>{width ? `${fmtNum(lo)} – ${fmtNum(lo + width)}: ${formatNumber(c)}` : `${fmtNum(min)}: ${formatNumber(c)}`}</title>
            </rect>
          )
        })}
      </svg>
      <figcaption className="mt-0.5 flex justify-between font-mono text-[10px] text-fg-subtle tabular-nums">
        <span>{fmtNum(min)}</span>
        <span>{fmtNum(min + width * bins.length)}</span>
      </figcaption>
    </figure>
  )
}
