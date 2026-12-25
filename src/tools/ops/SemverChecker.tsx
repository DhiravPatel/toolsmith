import { useMemo } from 'react'
import { Check, X } from 'lucide-react'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Checkbox, Field, Input, Textarea } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { SectionTitle } from '../encode/shared'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/cn'
import { checkRange, explainRange, nextVersions } from './semver'

export default function SemverChecker() {
  const [range, setRange] = useToolState('range', '^1.4.0')
  const [versions, setVersions] = useToolState('versions', '1.3.9\n1.4.0\n1.9.2\n2.0.0-beta.1\n2.0.0')
  const [pre, setPre] = useToolState('prerelease', false)
  useHandoff((t) => setRange(t.trim()))
  const result = useMemo(() => {
    if (!range.trim()) return null
    try {
      return { ...checkRange(range, versions, pre), error: null }
    } catch (e) {
      return { error: errorMessage(e), rows: [], best: null, normalized: '' }
    }
  }, [range, versions, pre])
  const next = result?.best ? nextVersions(result.best) : []
  const matched = result?.rows.filter((r) => r.matches).length ?? 0
  return (
    <ToolLayout>
      <Panes>
        <Pane title="Range and versions" fill={false} bodyClassName="space-y-5 p-4">
          <Field label="Version range" hint={(result && !result.error && (explainRange(range) ?? `Same as ${result.normalized}`)) || 'As written in package.json, like ^1.4.0'} error={result?.error}>
            {(p) => <Input {...p} value={range} onChange={(e) => setRange(e.target.value)} className="font-mono" spellCheck={false} />}
          </Field>
          <Field label="Versions to check" hint="One per line, or separated by commas. The output of “npm view react versions” works too.">
            {(p) => <Textarea {...p} value={versions} onChange={(e) => setVersions(e.target.value)} rows={12} />}
          </Field>
          <Checkbox label="Include pre-releases" description="Such as 2.0.0-beta.1. npm leaves these out by default." checked={pre} onChange={(e) => setPre(e.target.checked)} />
        </Pane>
        <Pane title="Result" meta={result && result.rows.length > 0 && `${matched} of ${result.rows.length} match`} fill={false}>
          {!result?.rows.length ? (
            <EmptyState title={result?.error ? 'Fix the range to see matches' : 'Add some versions to check'} />
          ) : (
            <>
              <p className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm text-fg-muted">
                {result.best ? (
                  <>
                    The newest match is <strong className="font-mono font-semibold text-fg">{result.best}</strong>
                    <CopyButton size="xs" text={result.best} label="Copy version" />
                  </>
                ) : (
                  'None of these versions match.'
                )}
              </p>
              <ul>
                {result.rows.map((r) => (
                  <li key={r.input} className="flex items-center gap-3 border-b border-line px-4 py-2 text-[13px]">
                    {r.matches ? <Check className="size-4 text-success" aria-hidden /> : <X className="size-4 text-fg-subtle" aria-hidden />}
                    <span className={cn('font-mono', r.matches ? 'font-medium text-fg' : 'text-fg-muted')}>{r.input}</span>
                    <span className="ml-auto text-xs text-fg-subtle">{r.version === null ? 'Not a version' : r.matches ? 'Matches' : 'Outside the range'}</span>
                  </li>
                ))}
              </ul>
              {next.length > 0 && (
                <>
                  <SectionTitle>Releases after {result.best}</SectionTitle>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-4 pb-4 text-[13px] sm:grid-cols-4">
                    {next.map((n) => (
                      <div key={n.label}>
                        <dt className="text-xs text-fg-subtle">{n.label}</dt>
                        <dd className="font-mono text-fg">{n.version}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
