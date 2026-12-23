import { Fragment, useMemo, type ReactNode } from 'react'
import { createTwoFilesPatch } from 'diff'
import { AlertCircle, ArrowLeftRight, CheckCircle2, Diff, FlaskConical, Minus, Pencil, Plus } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { copyText } from '@/lib/clipboard'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { parseJson, stringify, type ParseResult } from './lib'
import { collapse, countChanges, diffJson, normalize, preview, sideBySide, unifiedLines, type ChangeType, type DiffEntry, type SideCell, type UnifiedLine } from './diff'

const LEFT_SAMPLE = JSON.stringify(
  {
    id: 'ord_8f2k1',
    status: 'pending',
    customer: { name: 'Ada Lovelace', email: 'ada@example.com', vip: false },
    items: [
      { sku: 'KB-01', name: 'Mechanical Keyboard', qty: 1, price: 129 },
      { sku: 'MS-02', name: 'Wireless Mouse', qty: 2, price: 39.5 },
      { sku: 'CB-07', name: 'USB-C Cable', qty: 3, price: 9.99 },
    ],
    tags: ['web', 'priority'],
    coupon: 'SPRING10',
  },
  null,
  2,
)

const RIGHT_SAMPLE = JSON.stringify(
  {
    status: 'shipped',
    id: 'ord_8f2k1',
    customer: {
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      vip: true,
      phone: '+44 20 7946 0958',
    },
    items: [
      { sku: 'KB-01', name: 'Mechanical Keyboard', qty: 1, price: 129 },
      { sku: 'MS-02', name: 'Wireless Mouse', qty: 2, price: 39.5 },
      { sku: 'CB-07', name: 'USB-C Cable', qty: 3, price: 7.99 },
    ],
    tags: ['priority', 'web', 'gift'],
    shippedAt: '2026-03-15T10:02:00Z',
  },
  null,
  2,
)

type View = 'changes' | 'split' | 'unified'

const MAX_CHANGES = 2000
const MAX_LINES = 5000

const TYPE_META: Record<
  ChangeType,
  {
    label: string
    icon: ReactNode
    text: string
    soft: string
    border: string
    sign: string
  }
> = {
  added: {
    label: 'Added',
    icon: <Plus aria-hidden />,
    text: 'text-success',
    soft: 'bg-success-soft',
    border: 'border-l-success',
    sign: '+',
  },
  removed: {
    label: 'Removed',
    icon: <Minus aria-hidden />,
    text: 'text-danger',
    soft: 'bg-danger-soft',
    border: 'border-l-danger',
    sign: '−',
  },
  changed: {
    label: 'Changed',
    icon: <Pencil aria-hidden />,
    text: 'text-warning',
    soft: 'bg-warning-soft',
    border: 'border-l-warning',
    sign: '~',
  },
}

const TYPES: ChangeType[] = ['added', 'removed', 'changed']

function reportText(entries: DiffEntry[]): string {
  return entries
    .map((e) => {
      if (e.type === 'added') return `+ ${e.path}: ${preview(e.newValue, 10_000)}`
      if (e.type === 'removed') return `- ${e.path}: ${preview(e.oldValue, 10_000)}`
      return `~ ${e.path}: ${preview(e.oldValue, 10_000)} → ${preview(e.newValue, 10_000)}`
    })
    .join('\n')
}

export default function JsonDiff() {
  const [left, setLeft] = useToolState('left', '')
  const [right, setRight] = useToolState('right', '')
  const [ignoreArrayOrder, setIgnoreArrayOrder] = useToolState('ignoreArrayOrder', false)
  const [view, setView] = useToolState<View>('view', 'changes')
  const [onlyChanges, setOnlyChanges] = useToolState('onlyChanges', true)
  const [hidden, setHidden] = useToolState<ChangeType[]>('hiddenTypes', [])
  useHandoff((text) => (left.trim() ? setRight(text) : setLeft(text)))

  const dl = useDebounced(left, left.length > 200_000 ? 300 : 120)
  const dr = useDebounced(right, right.length > 200_000 ? 300 : 120)
  const pl = useMemo(() => (dl.trim() ? parseJson(dl) : null), [dl])
  const pr = useMemo(() => (dr.trim() ? parseJson(dr) : null), [dr])
  const ready = useMemo(() => (pl?.ok && pr?.ok ? { a: pl.value, b: pr.value } : null), [pl, pr])

  const entries = useMemo(() => (ready ? diffJson(ready.a, ready.b, { ignoreArrayOrder }) : null), [ready, ignoreArrayOrder])
  const counts = useMemo(() => (entries ? countChanges(entries) : null), [entries])
  const visible = useMemo(() => entries?.filter((e) => !hidden.includes(e.type)) ?? [], [entries, hidden])

  const docs = useMemo(() => {
    if (!ready || view === 'changes') return null
    return {
      a: stringify(normalize(ready.a, ignoreArrayOrder), 2) + '\n',
      b: stringify(normalize(ready.b, ignoreArrayOrder), 2) + '\n',
    }
  }, [ready, ignoreArrayOrder, view])
  const lines = useMemo(() => (docs ? unifiedLines(docs.a, docs.b) : null), [docs])

  const copyValue = useMemo(() => {
    if (!entries) return ''
    if (view === 'changes') return reportText(visible)
    return docs
      ? createTwoFilesPatch('left.json', 'right.json', docs.a, docs.b, '', '', {
          context: 3,
        })
      : ''
  }, [entries, view, visible, docs])

  const toggleType = (t: ChangeType) => setHidden((h) => (h.includes(t) ? h.filter((x) => x !== t) : [...h, t]))
  const loadSample = () => {
    setLeft(LEFT_SAMPLE)
    setRight(RIGHT_SAMPLE)
  }

  return (
    <ToolLayout>
      <Toolbar>
        <Button
          size="sm"
          variant="secondary"
          icon={<ArrowLeftRight aria-hidden />}
          onClick={() => {
            setLeft(right)
            setRight(left)
          }}
          disabled={!left && !right}
        >
          Swap sides
        </Button>
        <ToolbarDivider />
        <Switch label="Ignore array order" checked={ignoreArrayOrder} onCheckedChange={setIgnoreArrayOrder} className="gap-2" />
        <span className="text-xs text-fg-subtle">Object key order is always ignored.</span>
      </Toolbar>

      <Panes minHeight="min-h-[720px]" className="lg:[grid-template-rows:minmax(200px,0.85fr)_minmax(300px,1.15fr)]">
        <SidePane title="Original" side="left" value={left} onChange={setLeft} parsed={pl} sample={LEFT_SAMPLE} />
        <SidePane title="Modified" side="right" value={right} onChange={setRight} parsed={pr} sample={RIGHT_SAMPLE} />

        <Pane
          className="lg:col-span-2"
          title="Differences"
          meta={
            entries &&
            entries.length > 0 && (
              <span>
                {formatNumber(entries.length)} {entries.length === 1 ? 'difference' : 'differences'}
              </span>
            )
          }
          actions={
            <>
              <Segmented<View>
                label="Result view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'changes', label: 'Changes' },
                  { value: 'split', label: 'Split', title: 'Side by side' },
                  { value: 'unified', label: 'Unified' },
                ]}
              />
              <OutputActions text={copyValue} fileName={view === 'changes' ? 'json-changes.txt' : 'json.diff'} />
            </>
          }
        >
          {!left.trim() && !right.trim() ? (
            <EmptyState
              icon={<Diff />}
              title="Compare two JSON documents"
              actions={
                <Button size="sm" icon={<FlaskConical aria-hidden />} onClick={loadSample}>
                  Load sample
                </Button>
              }
            >
              Paste the original on the left and the modified version on the right. Every added, removed and changed path is listed here.
            </EmptyState>
          ) : !entries ? (
            <EmptyState icon={<Diff />} title={pl?.ok === false || pr?.ok === false ? 'Fix the invalid JSON to see differences' : 'Waiting for both documents'}>
              {pl?.ok === false || pr?.ok === false ? 'The error is shown under the editor.' : 'Paste JSON into both editors.'}
            </EmptyState>
          ) : entries.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="text-success" />} title="No differences">
              The documents are structurally identical
              {ignoreArrayOrder ? ' (ignoring array order)' : ''}.
            </EmptyState>
          ) : (
            <>
              <div className="sticky top-0 left-0 z-10 flex flex-wrap items-center gap-1.5 border-b border-line bg-surface px-3.5 py-2" role="group" aria-label="Filter by change type">
                {TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={!hidden.includes(t)}
                    onClick={() => toggleType(t)}
                    disabled={view !== 'changes'}
                    title={view === 'changes' ? `${hidden.includes(t) ? 'Show' : 'Hide'} ${TYPE_META[t].label.toLowerCase()}` : undefined}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-current/20 transition-opacity ring-inset disabled:cursor-default [&_svg]:size-3',
                      TYPE_META[t].soft,
                      TYPE_META[t].text,
                      view === 'changes' && hidden.includes(t) && 'opacity-40',
                    )}
                  >
                    {TYPE_META[t].icon}
                    {formatNumber(counts![t])} {TYPE_META[t].label.toLowerCase()}
                  </button>
                ))}
                {view === 'changes' ? (
                  <span className="ml-1 hidden text-[11px] text-fg-subtle sm:inline">Click a counter to filter</span>
                ) : (
                  <Switch label="Only changes" checked={onlyChanges} onCheckedChange={setOnlyChanges} className="ml-auto gap-2 [&_label]:text-xs" />
                )}
              </div>
              {view === 'changes' ? (
                <ChangeList entries={visible} total={entries.length} />
              ) : lines ? (
                view === 'split' ? (
                  <SplitView lines={lines} onlyChanges={onlyChanges} onExpand={() => setOnlyChanges(false)} />
                ) : (
                  <UnifiedView lines={lines} onlyChanges={onlyChanges} onExpand={() => setOnlyChanges(false)} />
                )
              ) : null}
            </>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function SidePane({ title, side, value, onChange, parsed, sample }: { title: string; side: 'left' | 'right'; value: string; onChange: (v: string) => void; parsed: ParseResult | null; sample: string }) {
  const err = parsed && !parsed.ok ? parsed.error : null
  return (
    <Pane
      title={title}
      meta={parsed?.ok && <CheckCircle2 className="size-3.5 text-success" aria-label="Valid JSON" />}
      actions={<InputActions value={value} onChange={onChange} sample={sample} accept=".json,.txt,application/json" />}
      footer={
        err && (
          <span role="alert" className="flex items-start gap-1.5 text-danger">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="font-semibold">
                Invalid JSON
                {err.line ? ` at line ${err.line}, column ${err.column}` : ''}:
              </span>{' '}
              {err.message}
            </span>
          </span>
        )
      }
    >
      <CodeEditor label={`${title} JSON (${side})`} language="json" value={value} onChange={onChange} placeholder={side === 'left' ? 'Paste the original JSON…' : 'Paste the modified JSON…'} />
    </Pane>
  )
}

function ChangeList({ entries, total }: { entries: DiffEntry[]; total: number }) {
  if (!entries.length) return <EmptyState title="All changes are filtered out">Use the coloured counters above to show change types again.</EmptyState>
  return (
    <div className="text-[12.5px]">
      <ul className="divide-y divide-line">
        {entries.slice(0, MAX_CHANGES).map((e, i) => {
          const m = TYPE_META[e.type]
          return (
            <li key={i} className={cn('flex flex-col gap-1 border-l-[3px] px-3.5 py-2 sm:flex-row sm:items-baseline sm:gap-4', m.border)}>
              <div className="flex min-w-0 items-center gap-2 sm:w-[38%] sm:shrink-0">
                <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-md [&_svg]:size-3', m.soft, m.text)} aria-label={m.label} title={m.label}>
                  {m.icon}
                </span>
                <button type="button" onClick={() => copyText(e.path, `Copied ${e.path}`)} className="min-w-0 truncate text-left font-mono text-[var(--syn-property)] hover:underline" title={`Copy path ${e.path}`}>
                  {e.path}
                </button>
              </div>
              <div className="min-w-0 font-mono break-all">
                {e.type === 'added' && <span className="text-success">{preview(e.newValue, 300)}</span>}
                {e.type === 'removed' && <span className="text-danger line-through decoration-danger/40">{preview(e.oldValue, 300)}</span>}
                {e.type === 'changed' && (
                  <>
                    <span className="text-danger line-through decoration-danger/40">{preview(e.oldValue, 200)}</span>
                    <span className="mx-2 text-fg-subtle" aria-label="changed to">
                      →
                    </span>
                    <span className="text-success">{preview(e.newValue, 200)}</span>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {entries.length > MAX_CHANGES && (
        <p className="px-3.5 py-2 text-xs text-fg-subtle">
          Showing {formatNumber(MAX_CHANGES)} of {formatNumber(entries.length)} changes ({formatNumber(total)} in total). Copy or download the report for all of them.
        </p>
      )}
    </div>
  )
}

const lineBg = {
  same: '',
  add: 'bg-success-soft',
  del: 'bg-danger-soft',
} as const
const lineSign = { same: ' ', add: '+', del: '−' } as const
const lineText = {
  same: 'text-fg',
  add: 'text-success',
  del: 'text-danger',
} as const

function Gap({ count, onExpand, cols }: { count: number; onExpand: () => void; cols: string }) {
  return (
    <button type="button" onClick={onExpand} className={cn('block w-full border-y border-line bg-surface-2 px-3 py-1 text-left font-sans text-[11px] text-fg-muted hover:text-fg', cols)}>
      ⋯ {formatNumber(count)} unchanged {count === 1 ? 'line' : 'lines'} — show all
    </button>
  )
}

function Truncated({ shown, total }: { shown: number; total: number }) {
  if (total <= shown) return null
  return (
    <p className="px-3.5 py-2 font-sans text-xs text-fg-subtle">
      Showing the first {formatNumber(shown)} of {formatNumber(total)} lines. Download the diff for everything.
    </p>
  )
}

function UnifiedView({ lines, onlyChanges, onExpand }: { lines: UnifiedLine[]; onlyChanges: boolean; onExpand: () => void }) {
  const items = useMemo(() => (onlyChanges ? collapse(lines, (l) => l.kind === 'same') : lines.map((row) => ({ type: 'row' as const, row }))), [lines, onlyChanges])
  const shown = items.slice(0, MAX_LINES)
  return (
    <div className="min-w-max py-1 font-mono text-[12px] leading-[1.6]">
      {shown.map((it, i) =>
        it.type === 'gap' ? (
          <Gap key={i} count={it.count} onExpand={onExpand} cols="" />
        ) : (
          <div key={i} className={cn('flex', lineBg[it.row.kind])}>
            <span className="w-10 shrink-0 pr-2 text-right text-fg-subtle select-none">{it.row.oldNo ?? ''}</span>
            <span className="w-10 shrink-0 pr-2 text-right text-fg-subtle select-none">{it.row.newNo ?? ''}</span>
            <span className={cn('w-4 shrink-0 select-none', lineText[it.row.kind])}>{lineSign[it.row.kind]}</span>
            <span className={cn('pr-4 whitespace-pre', lineText[it.row.kind])}>{it.row.text}</span>
          </div>
        ),
      )}
      <Truncated shown={shown.length} total={items.length} />
    </div>
  )
}

function SideCellView({ cell }: { cell?: SideCell }) {
  if (!cell) return <div className="min-w-0 bg-surface-2/60" aria-hidden />
  return (
    <div className={cn('flex min-w-0', lineBg[cell.kind])}>
      <span className="w-10 shrink-0 pr-2 text-right text-fg-subtle select-none">{cell.no}</span>
      <span className={cn('w-4 shrink-0 select-none', lineText[cell.kind])}>{lineSign[cell.kind]}</span>
      <span className={cn('min-w-0 pr-3 break-all whitespace-pre-wrap', lineText[cell.kind])}>{cell.text}</span>
    </div>
  )
}

function SplitView({ lines, onlyChanges, onExpand }: { lines: UnifiedLine[]; onlyChanges: boolean; onExpand: () => void }) {
  const rows = useMemo(() => sideBySide(lines), [lines])
  const items = useMemo(() => (onlyChanges ? collapse(rows, (r) => r.left?.kind === 'same') : rows.map((row) => ({ type: 'row' as const, row }))), [rows, onlyChanges])
  const shown = items.slice(0, MAX_LINES)
  return (
    <div className="py-1 font-mono text-[12px] leading-[1.6]">
      <div className="grid grid-cols-2 divide-x divide-line">
        {shown.map((it, i) =>
          it.type === 'gap' ? (
            <Gap key={i} count={it.count} onExpand={onExpand} cols="col-span-2" />
          ) : (
            <Fragment key={i}>
              <SideCellView cell={it.row.left} />
              <SideCellView cell={it.row.right} />
            </Fragment>
          ),
        )}
      </div>
      <Truncated shown={shown.length} total={items.length} />
    </div>
  )
}
