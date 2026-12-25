import { useMemo, useState } from 'react'
import { FlaskConical, GitCompareArrows } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import { parseSchema } from './ddl'
import { migrate, migrationSql, type MigrationDialect, type Risk } from './migrate'
import { DIFF_AFTER, DIFF_BEFORE } from './samples'

const RISK: Record<Risk, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  safe: { label: 'Safe', tone: 'success' },
  check: { label: 'Check first', tone: 'warning' },
  'loses-data': { label: 'Deletes data', tone: 'danger' },
}

export default function SchemaDiff() {
  const [before, setBefore] = useToolState('before', '')
  const [after, setAfter] = useToolState('after', '')
  const [dialect, setDialect] = useToolState<MigrationDialect>('dialect', 'postgresql')
  const [skipped, setSkipped] = useState<string[]>([])
  useHandoff(setAfter)
  const a = useDebounced(before, 200)
  const b = useDebounced(after, 200)
  const { from, to, changes } = useMemo(() => {
    const from = parseSchema(a)
    const to = parseSchema(b)
    // One empty side would read as "drop everything", so wait for both.
    return { from, to, changes: from.tables.length && to.tables.length ? migrate(from, to, dialect) : null }
  }, [a, b, dialect])
  const sql = changes ? migrationSql(changes.filter((c) => !skipped.includes(c.title))) : ''
  const notes = [...from.notes.map((n) => `Current: ${n}`), ...to.notes.map((n) => `New: ${n}`)]
  const unread = [a.trim() && !from.tables.length && 'current', b.trim() && !to.tables.length && 'new'].filter(Boolean)

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<MigrationDialect> label="Database" value={dialect} onChange={setDialect} options={[{ value: 'postgresql', label: 'PostgreSQL' }, { value: 'mysql', label: 'MySQL' }]} />
        <Button size="sm" variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => { setBefore(DIFF_BEFORE); setAfter(DIFF_AFTER); setDialect('postgresql') }}>
          Try an example
        </Button>
      </Toolbar>
      {unread.length > 0 && <Notice tone="danger">There is no CREATE TABLE statement in the {unread.join(' or ')} schema.</Notice>}
      {notes.length > 0 && <Notice tone="warning">{notes.join(' ')}</Notice>}
      <Panes minHeight="min-h-[820px]">
        <Pane title="Current schema" actions={<InputActions value={before} onChange={setBefore} accept=".sql,.ddl,.txt" />}>
          <CodeEditor label="Current schema" language="sql" value={before} onChange={setBefore} placeholder="CREATE TABLE statements for the database as it is now" />
        </Pane>
        <Pane title="New schema" actions={<InputActions value={after} onChange={setAfter} accept=".sql,.ddl,.txt" />}>
          <CodeEditor label="New schema" language="sql" value={after} onChange={setAfter} placeholder="CREATE TABLE statements for the database as you want it" />
        </Pane>
        <Pane title="Changes" meta={changes && changes.length > 0 && <span>{pluralize(changes.length, 'change')}. Untick any you don’t want.</span>}>
          {!changes ? (
            <EmptyState icon={<GitCompareArrows />} title="Paste both schemas">
              Each difference is listed here, with a warning if it could fail or delete data.
            </EmptyState>
          ) : !changes.length ? (
            <EmptyState icon={<GitCompareArrows />} title="These schemas match">
              There is nothing to migrate.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {changes.map((c) => (
                <li key={c.title}>
                  <label className="flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5 hover:bg-surface-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                      checked={!skipped.includes(c.title)}
                      onChange={(e) => setSkipped((s) => (e.target.checked ? s.filter((x) => x !== c.title) : [...s, c.title]))}
                    />
                    <span className="min-w-0 flex-1 text-[13px]">
                      <span className="block font-medium break-words text-fg">{c.title}</span>
                      {c.note && <span className="mt-0.5 block break-words text-fg-muted">{c.note}</span>}
                    </span>
                    <Badge tone={RISK[c.risk].tone}>{RISK[c.risk].label}</Badge>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Pane>
        <Pane title="Migration" actions={<OutputActions text={sql} fileName="migration.sql" sendTo={['sql-formatter']} />} footer={sql ? 'Try this on a copy of your database first.' : undefined}>
          <CodeEditor label="Migration SQL" language="sql" value={sql} readOnly placeholder="The ALTER TABLE statements will show here" />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
