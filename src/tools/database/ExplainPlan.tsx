import { useMemo, useState } from 'react'
import { AlertCircle, CircleCheck, Timer } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { EmptyState, Notice, Stat } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage, formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { parsePlan, walk, type Plan, type PlanNode } from './plan'
import { PLAN_SAMPLE } from './samples'

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${n.toFixed(n < 10 ? 2 : 0)} ms`)

const flat = (n: PlanNode, depth = 0): { node: PlanNode; depth: number }[] => [{ node: n, depth }, ...n.children.flatMap((c) => flat(c, depth + 1))]

export default function ExplainPlan() {
  const [input, setInput] = useToolState('input', '')
  useHandoff(setInput)
  const text = useDebounced(input, 200)
  const result = useMemo((): { plan: Plan } | { error: string } | null => {
    if (!text.trim()) return null
    try {
      return { plan: parsePlan(text) }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [text])
  const plan = result && 'plan' in result ? result.plan : null
  return (
    <ToolLayout>
      {result && 'error' in result && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {result.error}
        </Notice>
      )}
      <Panes className="lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Pane title="EXPLAIN output" actions={<InputActions value={input} onChange={setInput} sample={PLAN_SAMPLE} accept=".txt,.json,.sql" />} footer="Run EXPLAIN (ANALYZE, BUFFERS) before your query. ANALYZE really runs it, so take care with INSERT, UPDATE and DELETE.">
          <CodeEditor label="EXPLAIN output" value={input} onChange={setInput} placeholder="Paste what PostgreSQL prints, as text or JSON" />
        </Pane>
        <Pane title="Where the time goes" fill={false}>
          {plan ? (
            <PlanView key={text} plan={plan} />
          ) : (
            <EmptyState icon={<Timer />} title="Paste a query plan">
              You’ll see which steps are slow, why, and what to try.
            </EmptyState>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function PlanView({ plan }: { plan: Plan }) {
  const [open, setOpen] = useState<PlanNode | null>(null)
  const nodes = useMemo(() => flat(plan.root), [plan])
  const timed = plan.root.total !== null
  // Without timings, use the planner's own estimate of the work in each step.
  const weight = (n: PlanNode) => (timed ? (n.self ?? 0) : Math.max(0, (n.cost ?? 0) - n.children.reduce((a, c) => a + (c.cost ?? 0), 0)))
  const whole = nodes.reduce((a, { node }) => a + weight(node), 0) || 1
  const slowest = nodes.reduce((a, b) => (weight(b.node) > weight(a.node) ? b : a)).node
  const flagged = new Set(plan.findings.map((f) => f.node))
  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {timed ? <Stat label="Run time" value={ms(plan.execution ?? plan.root.total!)} /> : <Stat label="Estimated cost" value={formatNumber(plan.root.cost ?? 0)} />}
        {plan.planning !== null && <Stat label="Planning time" value={ms(plan.planning)} />}
        <Stat label={plan.analyzed ? 'Rows returned' : 'Rows expected'} value={formatNumber(plan.root.rows ?? plan.root.estRows ?? 0)} />
        <Stat label="Slowest step" value={slowest.type} />
      </div>
      {!timed && <Notice tone="info">This plan has only estimates. Add ANALYZE to see real times and row counts.</Notice>}
      <section>
        <h3 className="text-sm font-semibold text-fg">What to look at</h3>
        {plan.findings.length ? (
          <ol className="mt-1.5 divide-y divide-line border-y border-line">
            {plan.findings.map((f) => (
              <li key={f.title} className="py-2.5 text-[13px]">
                <button type="button" className="text-left font-medium text-fg hover:text-accent" onClick={() => setOpen(f.node)}>
                  {f.title}
                </button>
                <p className="mt-0.5 break-words text-fg-muted">{f.advice}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fg-muted">
            <CircleCheck className="size-4 text-success" aria-hidden /> {plan.analyzed ? 'No common problems found.' : 'Run it with ANALYZE to check for problems.'}
          </p>
        )}
      </section>
      <section>
        <h3 className="mb-1.5 text-sm font-semibold text-fg">Steps</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-[13px]">
            <thead>
              <tr className="border-b border-line-strong text-left text-xs text-fg-muted">
                <th className="py-1.5 font-medium">Step</th>
                <th className="w-52 py-1.5 font-medium">{timed ? 'Time in this step' : 'Estimated work'}</th>
                <th className="w-24 py-1.5 text-right font-medium">Rows</th>
                <th className="w-24 py-1.5 text-right font-medium">Expected</th>
                <th className="w-20 py-1.5 text-right font-medium">Runs</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map(({ node, depth }, i) => {
                const share = weight(node) / whole
                const isOpen = open === node
                return (
                  <NodeRows key={i} node={node} depth={depth} share={share} label={timed ? ms(node.self ?? 0) : null} open={isOpen} flagged={flagged.has(node)} onToggle={() => setOpen(isOpen ? null : node)} />
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-fg-subtle">Steps run from the inside out: the most indented ones come first. {walk(plan.root).length} steps in all. Select one for its details.</p>
      </section>
    </div>
  )
}

function NodeRows({ node, depth, share, label, open, flagged, onToggle }: { node: PlanNode; depth: number; share: number; label: string | null; open: boolean; flagged: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className={cn('border-b border-line align-top', open && 'bg-surface-2')}>
        <td className="py-1.5 pr-3" style={{ paddingLeft: Math.min(depth, 12) * 14 }}>
          <button type="button" aria-expanded={open} onClick={onToggle} className="text-left hover:text-accent">
            <span className="font-medium text-fg">{node.type}</span>
            {flagged && <AlertCircle className="ml-1 inline size-3.5 text-warning" aria-label="Worth a look" />}
            {node.target && <span className="block font-mono text-xs break-all text-fg-muted">{node.target}</span>}
          </button>
        </td>
        <td className="py-1.5 pr-3">
          <div className="flex items-center gap-2">
            <div className="h-2 w-24 shrink-0 bg-surface-3">
              <div className={cn('h-full', share > 0.3 ? 'bg-warning' : 'bg-accent')} style={{ width: `${Math.max(share * 100, share > 0 ? 1 : 0)}%` }} />
            </div>
            <span className="text-xs whitespace-nowrap text-fg-muted tabular-nums">{label ?? `${Math.round(share * 100)}%`}</span>
          </div>
        </td>
        <td className="py-1.5 text-right tabular-nums">{node.rows === null ? '–' : formatNumber(node.rows)}</td>
        <td className="py-1.5 text-right text-fg-muted tabular-nums">{node.estRows === null ? '–' : formatNumber(node.estRows * Math.max(1, node.loops))}</td>
        <td className="py-1.5 text-right text-fg-muted tabular-nums">{formatNumber(node.loops)}</td>
      </tr>
      {open && (
        <tr className="border-b border-line bg-surface-2">
          <td colSpan={5} className="px-3 py-2">
            {node.details.length ? (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
                {node.details.map(([k, v], i) => (
                  <div key={i} className="contents">
                    <dt className="text-fg-muted">{k}</dt>
                    <dd className="font-mono break-words text-fg">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <span className="text-xs text-fg-muted">PostgreSQL gave no more details for this step.</span>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
