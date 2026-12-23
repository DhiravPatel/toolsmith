import { useId, useMemo, type ReactNode } from 'react'
import { AlertCircle, ArrowDown, ArrowUp, CornerUpLeft, ListPlus, Plus, RefreshCw, Trash2, Workflow } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Checkbox, Input, Select, Switch } from '@/components/ui/Field'
import { Button, IconButton } from '@/components/ui/Button'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { applyStep, defaultStep, OP_LABELS, runPipeline, splitLines, type OpName, type SortMode, type Step } from './lineLib'

const SAMPLE = `banana
Apple
cherry

  date
apple
file10.txt
file2.txt
banana
elderberry
file1.txt`

type PipelineStep = Step & { id: string; enabled: boolean }

const ADDABLE: OpName[] = ['sort', 'unique', 'dedupeAdjacent', 'removeEmpty', 'trim', 'reverse', 'shuffle', 'filter', 'replace', 'affix', 'number', 'take', 'join', 'split', 'wrap']

const QUICK: { label: string; step: Step }[] = [
  { label: 'Sort A–Z', step: { op: 'sort', mode: 'alpha', descending: false, caseInsensitive: true } },
  { label: 'Sort Z–A', step: { op: 'sort', mode: 'alpha', descending: true, caseInsensitive: true } },
  { label: 'Natural sort', step: { op: 'sort', mode: 'natural', descending: false, caseInsensitive: true } },
  { label: 'Unique', step: { op: 'unique', caseInsensitive: false, keep: 'first', trimCompare: false } },
  { label: 'Trim', step: { op: 'trim', side: 'both' } },
  { label: 'Remove empty', step: { op: 'removeEmpty', whitespaceOnly: true } },
  { label: 'Reverse', step: { op: 'reverse' } },
  { label: 'Shuffle', step: { op: 'shuffle', nonce: 0 } },
]

const newId = () => crypto.randomUUID()

/** Compact labelled control used inside step cards. */
function Ctl({ label, children, className }: { label: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <label htmlFor={id} className="block text-[11px] font-medium text-fg-muted">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

const small = 'h-8 text-[13px]'

function StepParams({ step, onChange }: { step: PipelineStep; onChange: (patch: Partial<Step>) => void }) {
  switch (step.op) {
    case 'sort':
      return (
        <div className="space-y-2">
          <Ctl label="Order by">
            {(id) => (
              <Select id={id} className={small} value={step.mode} onChange={(e) => onChange({ mode: e.target.value as SortMode })}>
                <option value="alpha">Alphabetical</option>
                <option value="natural">Natural (file2 before file10)</option>
                <option value="numeric">Numeric (leading number)</option>
                <option value="length">Line length</option>
              </Select>
            )}
          </Ctl>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Checkbox label="Descending" checked={step.descending} onChange={(e) => onChange({ descending: e.target.checked })} />
            {step.mode !== 'length' && <Checkbox label="Ignore case" checked={step.caseInsensitive} onChange={(e) => onChange({ caseInsensitive: e.target.checked })} />}
          </div>
        </div>
      )
    case 'shuffle':
      return (
        <Button size="xs" variant="secondary" icon={<RefreshCw aria-hidden />} onClick={() => onChange({ nonce: step.nonce + 1 })}>
          Reshuffle
        </Button>
      )
    case 'unique':
      return (
        <div className="space-y-2">
          <Ctl label="When duplicated, keep">
            {(id) => (
              <Select id={id} className={small} value={step.keep} onChange={(e) => onChange({ keep: e.target.value as 'first' | 'last' })}>
                <option value="first">First occurrence</option>
                <option value="last">Last occurrence</option>
              </Select>
            )}
          </Ctl>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Checkbox label="Ignore case" checked={step.caseInsensitive} onChange={(e) => onChange({ caseInsensitive: e.target.checked })} />
            <Checkbox label="Ignore surrounding spaces" checked={step.trimCompare} onChange={(e) => onChange({ trimCompare: e.target.checked })} />
          </div>
        </div>
      )
    case 'dedupeAdjacent':
      return <Checkbox label="Ignore case" checked={step.caseInsensitive} onChange={(e) => onChange({ caseInsensitive: e.target.checked })} />
    case 'removeEmpty':
      return <Checkbox label="Also remove whitespace-only lines" checked={step.whitespaceOnly} onChange={(e) => onChange({ whitespaceOnly: e.target.checked })} />
    case 'trim':
      return (
        <Ctl label="Trim">
          {(id) => (
            <Select id={id} className={small} value={step.side} onChange={(e) => onChange({ side: e.target.value as 'both' | 'start' | 'end' })}>
              <option value="both">Both ends</option>
              <option value="start">Start only</option>
              <option value="end">End only</option>
            </Select>
          )}
        </Ctl>
      )
    case 'affix':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Ctl label="Prefix">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.prefix} onChange={(e) => onChange({ prefix: e.target.value })} placeholder="e.g. - " />}</Ctl>
          <Ctl label="Suffix">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.suffix} onChange={(e) => onChange({ suffix: e.target.value })} placeholder="e.g. ," />}</Ctl>
        </div>
      )
    case 'number':
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_5rem] gap-2">
            <Ctl label="Format ({n} = number)">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.format} onChange={(e) => onChange({ format: e.target.value })} />}</Ctl>
            <Ctl label="Start at">{(id) => <Input id={id} type="number" className={small} value={step.start} onChange={(e) => onChange({ start: Number(e.target.value) })} />}</Ctl>
          </div>
          <Checkbox label="Pad with zeros" checked={step.pad} onChange={(e) => onChange({ pad: e.target.checked })} />
        </div>
      )
    case 'filter':
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-[minmax(0,9rem)_1fr] gap-2">
            <Ctl label="Keep lines that">
              {(id) => (
                <Select id={id} className={small} value={step.mode} onChange={(e) => onChange({ mode: e.target.value as typeof step.mode })}>
                  <option value="contains">contain</option>
                  <option value="notContains">don’t contain</option>
                  <option value="regex">match regex</option>
                  <option value="notRegex">don’t match regex</option>
                </Select>
              )}
            </Ctl>
            <Ctl label={step.mode.includes('egex') ? 'Pattern' : 'Text'}>{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.query} onChange={(e) => onChange({ query: e.target.value })} />}</Ctl>
          </div>
          <Checkbox label="Case sensitive" checked={step.caseSensitive} onChange={(e) => onChange({ caseSensitive: e.target.checked })} />
        </div>
      )
    case 'replace':
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Ctl label="Find">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.find} onChange={(e) => onChange({ find: e.target.value })} />}</Ctl>
            <Ctl label="Replace with">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.replace} onChange={(e) => onChange({ replace: e.target.value })} placeholder={step.regex ? '$1, $<name>, $&' : ''} />}</Ctl>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Checkbox label="Regular expression" checked={step.regex} onChange={(e) => onChange({ regex: e.target.checked })} />
            <Checkbox label="Case sensitive" checked={step.caseSensitive} onChange={(e) => onChange({ caseSensitive: e.target.checked })} />
          </div>
        </div>
      )
    case 'join':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Ctl label="Separator (\n, \t allowed)">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.separator} onChange={(e) => onChange({ separator: e.target.value })} />}</Ctl>
          <Ctl label="Wrap each in">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.quote} onChange={(e) => onChange({ quote: e.target.value })} placeholder={`e.g. ' or "`} />}</Ctl>
        </div>
      )
    case 'split':
      return (
        <div className="space-y-2">
          <Ctl label="Delimiter">{(id) => <Input id={id} className={cn(small, 'font-mono')} value={step.delimiter} onChange={(e) => onChange({ delimiter: e.target.value })} />}</Ctl>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Checkbox label="Regular expression" checked={step.regex} onChange={(e) => onChange({ regex: e.target.checked })} />
            <Checkbox label="Trim pieces" checked={step.trim} onChange={(e) => onChange({ trim: e.target.checked })} />
          </div>
        </div>
      )
    case 'take':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Ctl label="Keep">
            {(id) => (
              <Select id={id} className={small} value={step.from} onChange={(e) => onChange({ from: e.target.value as 'first' | 'last' })}>
                <option value="first">First</option>
                <option value="last">Last</option>
              </Select>
            )}
          </Ctl>
          <Ctl label="Lines">{(id) => <Input id={id} type="number" min={0} className={small} value={step.count} onChange={(e) => onChange({ count: Number(e.target.value) })} />}</Ctl>
        </div>
      )
    case 'wrap':
      return <Ctl label="Max line width (characters)">{(id) => <Input id={id} type="number" min={1} className={small} value={step.width} onChange={(e) => onChange({ width: Number(e.target.value) })} />}</Ctl>
    case 'reverse':
      return null
  }
}

function StepCard({ step, index, count, error, onChange, onMove, onRemove }: { step: PipelineStep; index: number; count: number; error?: string; onChange: (patch: Partial<PipelineStep>) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void }) {
  const params = <StepParams step={step} onChange={(p) => onChange(p as Partial<PipelineStep>)} />
  return (
    <li className={cn('rounded-xl border bg-surface shadow-sm', error ? 'border-danger/50' : 'border-line', !step.enabled && 'opacity-60')}>
      <div className="flex items-center gap-2 py-1.5 pr-1 pl-3">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold text-fg-muted tabular-nums">{index + 1}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-fg">{OP_LABELS[step.op]}</span>
        <Switch label={<span className="sr-only">Enable step {index + 1}</span>} checked={step.enabled} onCheckedChange={(v) => onChange({ enabled: v })} />
        <IconButton size="xs" label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp aria-hidden />
        </IconButton>
        <IconButton size="xs" label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown aria-hidden />
        </IconButton>
        <IconButton size="xs" label="Remove step" onClick={onRemove}>
          <Trash2 aria-hidden />
        </IconButton>
      </div>
      {(step.op !== 'reverse' || error) && (
        <div className="space-y-2 border-t border-line px-3 py-2.5">
          {step.op !== 'reverse' && params}
          {error && (
            <p className="flex items-start gap-1.5 text-xs font-medium text-danger" role="alert">
              <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden /> {error} — step skipped.
            </p>
          )}
        </div>
      )}
    </li>
  )
}

function AddStepMenu({ onAdd, children }: { onAdd: (op: OpName) => void; children: ReactNode }) {
  return (
    <Menu trigger={children} align="end">
      <MenuLabel>Add a step</MenuLabel>
      {ADDABLE.map((op) => (
        <MenuItem key={op} onSelect={() => onAdd(op)}>
          {OP_LABELS[op]}
        </MenuItem>
      ))}
    </Menu>
  )
}

export default function LineTools() {
  const [input, setInput] = useToolState('input', '')
  const [steps, setSteps] = useToolState<PipelineStep[]>('steps', [])
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 500_000 ? 300 : 80)
  const inputLines = useMemo(() => splitLines(debounced).length, [debounced])
  // Shuffle steps stay stable until the input or a step changes ("Reshuffle" bumps a nonce).
  const result = useMemo(() => runPipeline(debounced, steps), [debounced, steps])
  const output = result.lines.join('\n')

  const update = (id: string, patch: Partial<PipelineStep>) => setSteps((s) => s.map((x) => (x.id === id ? ({ ...x, ...patch } as PipelineStep) : x)))
  const move = (i: number, dir: -1 | 1) =>
    setSteps((s) => {
      const next = [...s]
      const j = i + dir
      if (j < 0 || j >= next.length) return s
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  const add = (op: OpName) => setSteps((s) => [...s, { ...defaultStep(op), id: newId(), enabled: true }])
  // Quick actions have no user-supplied patterns, so they cannot throw.
  const applyOnce = (step: Step) => setInput(applyStep(splitLines(input), step).join('\n'))

  const activeSteps = steps.filter((s) => s.enabled).length

  return (
    <ToolLayout>
      <Toolbar>
        <span className="text-xs font-medium text-fg-muted">Apply to input:</span>
        {QUICK.map((q) => (
          <Button key={q.label} size="xs" variant="secondary" disabled={!input} onClick={() => applyOnce(q.step)}>
            {q.label}
          </Button>
        ))}
      </Toolbar>

      <Panes cols={3}>
        <Pane title="Input" meta={input && <span>{pluralize(inputLines, 'line')}</span>} actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".txt,.csv,.log,text/plain" />}>
          <CodeEditor label="Input lines" value={input} onChange={setInput} wrap={false} placeholder="Paste lines to sort, dedupe, filter…" />
        </Pane>

        <Pane
          title="Pipeline"
          meta={steps.length > 0 && <span>{activeSteps === steps.length ? pluralize(steps.length, 'step') : `${activeSteps} of ${steps.length} steps on`}</span>}
          fill={false}
          bodyClassName="bg-surface-2/40"
          actions={
            <>
              {steps.length > 0 && (
                <IconButton size="sm" label="Remove all steps" onClick={() => setSteps([])}>
                  <Trash2 aria-hidden />
                </IconButton>
              )}
              <AddStepMenu onAdd={add}>
                <IconButton size="sm" label="Add step">
                  <Plus aria-hidden />
                </IconButton>
              </AddStepMenu>
            </>
          }
        >
          {steps.length === 0 ? (
            <EmptyState
              icon={<Workflow />}
              title="Build a pipeline"
              actions={
                <AddStepMenu onAdd={add}>
                  <Button size="sm" variant="secondary" icon={<ListPlus aria-hidden />}>
                    Add step
                  </Button>
                </AddStepMenu>
              }
            >
              Chain operations — trim, dedupe, filter, sort, number… They run top to bottom, live. Use the buttons above for one-off changes.
            </EmptyState>
          ) : (
            <div className="space-y-2 p-3">
              <ol className="space-y-2">
                {steps.map((s, i) => (
                  <StepCard key={s.id} step={s} index={i} count={steps.length} error={result.errors[i]} onChange={(p) => update(s.id, p)} onMove={(d) => move(i, d)} onRemove={() => setSteps((all) => all.filter((x) => x.id !== s.id))} />
                ))}
              </ol>
              <AddStepMenu onAdd={add}>
                <Button size="sm" variant="ghost" className="w-full border border-dashed border-line-strong" icon={<Plus aria-hidden />}>
                  Add step
                </Button>
              </AddStepMenu>
            </div>
          )}
        </Pane>

        <Pane
          title="Output"
          meta={
            debounced && (
              <span>
                {formatNumber(inputLines)} → {pluralize(result.lines.length, 'line')}
              </span>
            )
          }
          actions={
            <>
              <IconButton size="sm" label="Use output as input" disabled={!output || output === input} onClick={() => setInput(output)}>
                <CornerUpLeft aria-hidden />
              </IconButton>
              <OutputActions text={output} fileName="lines.txt" sendTo={['text-diff', 'case-converter', 'regex', 'text-stats']} />
            </>
          }
        >
          <CodeEditor label="Output lines" value={output} readOnly wrap={false} placeholder="The result appears here." />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
