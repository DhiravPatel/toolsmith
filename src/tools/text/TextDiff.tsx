import { useMemo, useRef, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { createTwoFilesPatch } from 'diff'
import { ArrowLeftRight, CheckCircle2, Diff as DiffIcon, FileDiff, Info, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadText } from '@/lib/download'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { CHAR_DIFF_LIMIT, computeDiff, foldUnchanged, toUnified, type Folded, type Granularity, type Segment, type SideCell, type SideRow, type UnifiedRow } from './diffLib'

const SAMPLE_A = `# Deployment checklist
1. Run the test suite
2. Bump the version in package.json
3. Build the production bundle
4. Upload assets to the CDN
5. Notify the team in #releases

Owner: platform team
Rollback: redeploy the previous tag`

const SAMPLE_B = `# Deployment checklist
1. Run the full test suite
2. Bump the version in package.json
3. Build the production bundle with source maps
4. Notify the team in #releases
5. Monitor error rates for 30 minutes

Owner: platform team
Rollback: redeploy the previous tag
On-call: see the rota`

type View = 'split' | 'unified'

function Segments({ cell, tone }: { cell: { text: string; segments?: Segment[] }; tone: 'add' | 'del' }) {
  if (!cell.segments) return <>{cell.text || '\u00a0'}</>
  return (
    <>
      {cell.segments.map((s, i) =>
        s.changed ? (
          <mark key={i} className={cn('rounded-[3px] text-inherit', tone === 'add' ? 'bg-success/25' : 'bg-danger/25')}>
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
      {cell.text === '' && '\u00a0'}
    </>
  )
}

const lineNo = 'select-none px-2 text-right text-fg-subtle tabular-nums'
const code = 'min-w-0 px-2 break-all whitespace-pre-wrap'

function SideHalf({ cell, tone }: { cell?: SideCell; tone: 'add' | 'del' | 'none' }) {
  if (!cell) return <div className="col-span-2 bg-[repeating-linear-gradient(135deg,transparent,transparent_4px,var(--surface-2)_4px,var(--surface-2)_8px)]" aria-hidden />
  const bg = tone === 'add' ? 'bg-success-soft' : tone === 'del' ? 'bg-danger-soft' : ''
  return (
    <>
      <div className={cn(lineNo, bg)}>{cell.no}</div>
      <div className={cn(code, bg)}>{tone === 'none' ? cell.text || '\u00a0' : <Segments cell={cell} tone={tone} />}</div>
    </>
  )
}

function SideRowView({ row }: { row: SideRow }) {
  const changed = row.kind !== 'equal'
  return (
    <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_minmax(0,1fr)]">
      <SideHalf cell={row.left} tone={changed ? 'del' : 'none'} />
      <SideHalf cell={row.right} tone={changed ? 'add' : 'none'} />
    </div>
  )
}

function UnifiedRowView({ row }: { row: UnifiedRow }) {
  const tone = row.kind === 'added' ? 'add' : row.kind === 'removed' ? 'del' : 'none'
  const bg = tone === 'add' ? 'bg-success-soft' : tone === 'del' ? 'bg-danger-soft' : ''
  return (
    <div className={cn('grid grid-cols-[3.25rem_3.25rem_1.5rem_minmax(0,1fr)]', bg)}>
      <div className={lineNo}>{row.oldNo ?? ''}</div>
      <div className={lineNo}>{row.newNo ?? ''}</div>
      <div className={cn('text-center select-none', tone === 'add' ? 'text-success' : tone === 'del' ? 'text-danger' : 'text-fg-subtle')} aria-hidden>
        {tone === 'add' ? '+' : tone === 'del' ? '−' : ''}
      </div>
      <div className={code}>
        <span className="sr-only">{tone === 'add' ? 'Added: ' : tone === 'del' ? 'Removed: ' : ''}</span>
        {tone === 'none' ? row.text || '\u00a0' : <Segments cell={row} tone={tone} />}
      </div>
    </div>
  )
}

function DiffList<R extends { kind: string }>({ items, render }: { items: Folded<R>[]; render: (row: R) => ReactNode }) {
  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => parentRef.current, estimateSize: () => 22, overscan: 20 })
  return (
    <div ref={parentRef} className="h-full overflow-auto font-mono text-[12.5px] leading-[22px]" role="region" aria-label="Differences" tabIndex={0}>
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((v) => {
          const item = items[v.index]
          return (
            <div key={v.key} ref={virtualizer.measureElement} data-index={v.index} className="absolute top-0 left-0 w-full" style={{ transform: `translateY(${v.start}px)` }}>
              {item.type === 'fold' ? (
                <div className="border-y border-line bg-surface-2 px-3 text-center font-sans text-xs text-fg-subtle">⋯ {formatNumber(item.count)} unchanged lines ⋯</div>
              ) : (
                render(item.row)
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function TextDiff() {
  const [left, setLeft] = useToolState('left', '')
  const [right, setRight] = useToolState('right', '')
  const [view, setView] = useToolState<View>('view', 'split')
  const [granularity, setGranularity] = useToolState<Granularity>('granularity', 'words')
  const [ignoreWhitespace, setIgnoreWhitespace] = useToolState('ignoreWhitespace', false)
  const [ignoreCase, setIgnoreCase] = useToolState('ignoreCase', false)
  const [onlyChanges, setOnlyChanges] = useToolState('onlyChanges', false)
  useHandoff(setRight)

  const big = left.length + right.length > 300_000
  const a = useDebounced(left, big ? 600 : 250)
  const b = useDebounced(right, big ? 600 : 250)
  const charsTooBig = granularity === 'chars' && a.length + b.length > CHAR_DIFF_LIMIT
  const effective: Granularity = charsTooBig ? 'words' : granularity

  const model = useMemo(() => (a || b ? computeDiff(a, b, effective, { ignoreWhitespace, ignoreCase }) : null), [a, b, effective, ignoreWhitespace, ignoreCase])
  const sideItems = useMemo(() => (model ? (onlyChanges ? foldUnchanged(model.rows) : model.rows.map((row) => ({ type: 'row' as const, row }))) : []), [model, onlyChanges])
  const unifiedItems = useMemo(() => {
    if (!model || view !== 'unified') return []
    const rows = toUnified(model.rows)
    return onlyChanges ? foldUnchanged(rows) : rows.map((row) => ({ type: 'row' as const, row }))
  }, [model, view, onlyChanges])

  const identical = model && model.added === 0 && model.removed === 0
  const pending = a !== left || b !== right

  const downloadPatch = () => {
    const patch = createTwoFilesPatch('original.txt', 'changed.txt', left, right, undefined, undefined, { context: 3, ignoreWhitespace })
    if (!downloadText(patch, 'changes.patch')) toast.error('Your browser blocked the download.')
  }

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<View>
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'split', label: 'Side by side' },
            { value: 'unified', label: 'Unified' },
          ]}
        />
        <Segmented<Granularity>
          label="Highlight changes by"
          value={granularity}
          onChange={setGranularity}
          options={[
            { value: 'lines', label: 'Lines' },
            { value: 'words', label: 'Words' },
            { value: 'chars', label: 'Characters' },
          ]}
        />
        <ToolbarDivider />
        <Switch label="Ignore whitespace" checked={ignoreWhitespace} onCheckedChange={setIgnoreWhitespace} className="gap-2" />
        <Switch label="Ignore case" checked={ignoreCase} onCheckedChange={setIgnoreCase} className="gap-2" />
        <Switch label="Only changes" checked={onlyChanges} onCheckedChange={setOnlyChanges} className="gap-2" />
        <ToolbarDivider />
        <Button
          size="sm"
          variant="ghost"
          icon={<ArrowLeftRight aria-hidden />}
          disabled={!left && !right}
          onClick={() => {
            setLeft(right)
            setRight(left)
          }}
        >
          Swap
        </Button>
        <Button size="sm" variant="ghost" icon={<FileDiff aria-hidden />} disabled={!left && !right} onClick={downloadPatch}>
          .patch
        </Button>
      </Toolbar>

      {charsTooBig && (
        <Notice tone="info" icon={<Info />}>
          Character-level highlighting is turned off for inputs over {formatNumber(CHAR_DIFF_LIMIT)} characters to keep things responsive — showing word highlights instead.
        </Notice>
      )}
      {model?.gaveUp && (
        <Notice tone="warning" icon={<TriangleAlert />} title="These texts are too different to align quickly">
          Showing every original line as removed and every changed line as added.
        </Notice>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <Panes minHeight="min-h-[200px]" className="[grid-auto-rows:minmax(200px,1fr)] lg:max-h-[38%]">
          <Pane title="Original" actions={<InputActions value={left} onChange={setLeft} sample={SAMPLE_A} />}>
            <CodeEditor label="Original text" value={left} onChange={setLeft} placeholder="Paste the original text…" />
          </Pane>
          <Pane
            title="Changed"
            actions={
              <InputActions
                value={right}
                onChange={setRight}
                sample={() => {
                  if (!left) setLeft(SAMPLE_A)
                  return SAMPLE_B
                }}
              />
            }
          >
            <CodeEditor label="Changed text" value={right} onChange={setRight} placeholder="Paste the changed text…" />
          </Pane>
        </Panes>

        <Pane
          className="min-h-[360px] flex-1"
          title="Differences"
          meta={
            model && (
              <>
                {identical ? (
                  <Badge tone="success">
                    <CheckCircle2 className="size-3" aria-hidden /> Identical
                  </Badge>
                ) : (
                  <>
                    <Badge tone="success">+{formatNumber(model.added)}</Badge>
                    <Badge tone="danger">−{formatNumber(model.removed)}</Badge>
                  </>
                )}
                <span>{pending ? 'Updating…' : `${formatNumber(model.rows.length)} rows`}</span>
              </>
            )
          }
        >
          {!model ? (
            <EmptyState icon={<DiffIcon />} title="Compare two texts">
              Paste the original on the left and the changed version on the right. Differences appear here as you type.
            </EmptyState>
          ) : view === 'split' ? (
            <DiffList key="split" items={sideItems} render={(row) => <SideRowView row={row} />} />
          ) : (
            <DiffList key="unified" items={unifiedItems} render={(row) => <UnifiedRowView row={row} />} />
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}
