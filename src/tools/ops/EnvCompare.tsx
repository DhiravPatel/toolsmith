import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Notice, type Tone } from '@/components/ui/misc'
import { useHandoff } from '@/hooks/useHandoff'
import { pluralize } from '@/lib/format'
import { useToolState } from '@/hooks/useToolState'
import { compareEnv, envExample, parseEnv, quoteEnv, type EnvStatus } from './env'

const LEFT = `# .env.example
DATABASE_URL=postgres://localhost/orders
REDIS_URL=redis://localhost:6379
API_KEY=
LOG_LEVEL=info`
const RIGHT = `# production
DATABASE_URL=postgres://db.internal/orders
API_KEY=change-me
LOG_LEVEL=info
SENTRY_DSN=https://example.com/1`

const LABEL: Record<EnvStatus, [string, Tone]> = {
  'missing-right': ['Missing from second', 'danger'],
  'missing-left': ['Missing from first', 'warning'],
  changed: ['Different value', 'accent'],
  same: ['Same', 'neutral'],
}

export default function EnvCompare() {
  // Real .env files hold passwords, so nothing here is saved to the browser.
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [show, setShow] = useState(false)
  const [onlyDiff, setOnlyDiff] = useToolState('onlyDiff', true)
  useHandoff(setLeft)
  const l = useMemo(() => parseEnv(left), [left])
  const r = useMemo(() => parseEnv(right), [right])
  const rows = useMemo(() => compareEnv(l.entries, r.entries), [l, r])
  const both = l.entries.length > 0 && r.entries.length > 0
  const shown = onlyDiff ? rows.filter((x) => x.status !== 'same') : rows
  const issues = ([['First file', l], ['Second file', r]] as const).flatMap(([n, p]) => [...p.problems.map((x) => `${n}: ${x}`), ...p.duplicates.map((k) => `${n}: ${k} is set more than once. The last one wins.`)])
  const lines = (status: EnvStatus, side: 'left' | 'right') => rows.filter((x) => x.status === status).map((x) => `${x.key}=${quoteEnv(x[side] ?? '')}`).join('\n')
  const mask = (v: string | null) => (v === null ? '' : v === '' ? '(empty)' : show ? v : '••••••••')

  return (
    <ToolLayout>
      <Toolbar>
        <Switch label="Show values" checked={show} onCheckedChange={setShow} className="gap-2" />
        <Switch label="Only differences" checked={onlyDiff} onCheckedChange={setOnlyDiff} className="gap-2" />
        <span className="text-xs text-fg-subtle">These files are never saved in your browser.</span>
      </Toolbar>
      {issues.length > 0 && (
        <Notice tone="warning" icon={<AlertTriangle />}>
          {issues.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </Notice>
      )}
      <Panes minHeight="min-h-[260px]" className="flex-none [grid-auto-rows:260px] lg:[grid-auto-rows:260px]">
        <Pane title="First file" meta={l.entries.length > 0 && pluralize(l.entries.length, 'key')} actions={<InputActions value={left} onChange={setLeft} sample={LEFT} />}>
          <CodeEditor label="First .env file" value={left} onChange={setLeft} placeholder="Paste a .env file, such as .env.example…" />
        </Pane>
        <Pane title="Second file" meta={r.entries.length > 0 && pluralize(r.entries.length, 'key')} actions={<InputActions value={right} onChange={setRight} sample={RIGHT} />}>
          <CodeEditor label="Second .env file" value={right} onChange={setRight} placeholder="Paste the one to compare it with…" />
        </Pane>
      </Panes>
      <Pane
        title="Comparison"
        className="min-h-72 flex-1"
        fill={false}
        actions={
          left || right ? (
            <div className="flex gap-1.5 pr-1">
              {lines('missing-right', 'left') && <CopyButton withText size="xs" label="Copy missing" text={() => lines('missing-right', 'left')} />}
              <CopyButton withText size="xs" label=".env.example" text={() => envExample(`${left}\n${right}`)} />
            </div>
          ) : undefined
        }
      >
        {!both ? (
          <EmptyState title="Compare two .env files">Paste one on each side to see which keys are missing or different. Use the flask button to try an example.</EmptyState>
        ) : !shown.length ? (
          <EmptyState title="Both files match">Every key is in both files with the same value.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="border-b border-line bg-surface-2 text-xs text-fg-muted">
                <tr>
                  {['Key', 'Result', 'First file', 'Second file'].map((h) => (
                    <th key={h} scope="col" className="px-3.5 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((x) => (
                  <tr key={x.key} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-3.5 py-2 font-mono font-medium text-fg">
                      {x.key}
                    </th>
                    <td className="px-3.5 py-2">
                      <Badge tone={LABEL[x.status][1]}>{LABEL[x.status][0]}</Badge>
                    </td>
                    <td className="max-w-64 px-3.5 py-2 font-mono break-all text-fg-muted">{mask(x.left)}</td>
                    <td className="max-w-64 px-3.5 py-2 font-mono break-all text-fg-muted">{mask(x.right)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Pane>
    </ToolLayout>
  )
}
