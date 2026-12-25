import { useMemo } from 'react'
import { CircleCheck, ScanSearch } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { InputActions, SendToMenu } from '@/components/tool/actions'
import { Badge, EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import { checkSql, type Level } from './lintSql'

const SAMPLE = `SELECT *
FROM orders o
LEFT JOIN customers c ON c.id = o.customer_id
WHERE c.country = 'India'
  AND o.cancelled_at = NULL
  AND o.created_at BETWEEN '2026-01-01' AND '2026-01-31'
LIMIT 50;

UPDATE products SET price = price * 1.1;

SELECT id FROM users
WHERE lower(email) LIKE '%@example.com'
  AND id NOT IN (SELECT user_id FROM orders);
`
const LEVEL: Record<Level, { label: string; tone: 'danger' | 'warning' | 'neutral' }> = { danger: { label: 'Fix this', tone: 'danger' }, warning: { label: 'Check this', tone: 'warning' }, tip: { label: 'Tip', tone: 'neutral' } }

export default function SqlCheck() {
  const [input, setInput] = useToolState('input', '')
  useHandoff(setInput)
  const text = useDebounced(input, 150)
  const issues = useMemo(() => checkSql(text), [text])
  return (
    <ToolLayout>
      <Panes>
        <Pane title="Your SQL" actions={<><InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".sql,.txt" /><SendToMenu text={input} targets={['sql-formatter', 'sql']} disabled={!input} /></>}>
          <CodeEditor label="SQL to check" language="sql" value={input} onChange={setInput} placeholder="Paste a query to look for mistakes and slow patterns" />
        </Pane>
        <Pane title="What was found" meta={issues.length > 0 && <span>{pluralize(issues.length, 'thing')} to look at</span>} footer="This reads the text only. It can’t see your tables or indexes, so use your judgement.">
          {!text.trim() ? (
            <EmptyState icon={<ScanSearch />} title="Paste a query to check it">
              It looks for missing WHERE clauses, joins that repeat rows, NULL mistakes and patterns that skip indexes.
            </EmptyState>
          ) : !issues.length ? (
            <EmptyState icon={<CircleCheck />} title="No common problems found" />
          ) : (
            <ol className="divide-y divide-line">
              {issues.map((x, i) => (
                <li key={i} className="px-4 py-3 text-[13px]">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold text-fg">{x.title}</p>
                    <Badge tone={LEVEL[x.level].tone}>{LEVEL[x.level].label}</Badge>
                  </div>
                  <p className="mt-0.5 text-fg-muted">{x.advice}</p>
                  <p className="mt-1.5 font-mono text-xs break-words text-fg-muted">
                    <span className="text-fg-subtle">Line {x.line}:</span> {x.code}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
