import { useMemo } from 'react'
import { CaseSensitive } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Switch } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { CASES, convert } from './caseLib'

const SAMPLE = 'XMLHttpRequest response handler'
/** Rows are previews; beyond this the value is truncated on screen (copy still gets everything). */
const PREVIEW_CHARS = 2000

export default function CaseConverter() {
  const [input, setInput] = useToolState('input', '')
  const [perLine, setPerLine] = useToolState('perLine', false)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 50_000 ? 250 : 40)
  const rows = useMemo(() => (debounced.trim() ? CASES.map((c) => ({ ...c, value: convert(debounced, c.fn, perLine) })) : []), [debounced, perLine])

  return (
    <ToolLayout>
      <Toolbar>
        <Switch label="Convert each line separately" checked={perLine} onCheckedChange={setPerLine} className="gap-2" />
      </Toolbar>
      <Panes>
        <Pane title="Input" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".txt,text/plain" />}>
          <CodeEditor label="Text to convert" value={input} onChange={setInput} placeholder="Type or paste text, e.g. getUserByID or “the quick brown fox”…" />
        </Pane>
        <Pane title="Conversions" meta={rows.length ? <span>{rows.length} formats</span> : null} fill={false}>
          {rows.length === 0 ? (
            <EmptyState icon={<CaseSensitive />} title="Every case at once">
              Type some text on the left to see camelCase, snake_case, Title Case, slug and more.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-1 pr-1.5 pl-3.5 hover:bg-surface-2/60">
                  <span className="w-28 shrink-0 text-xs sm:w-40 font-medium text-fg-muted">{r.label}</span>
                  <code className="min-w-0 flex-1 font-mono text-[13px] break-words whitespace-pre-wrap text-fg">
                    {r.value.length > PREVIEW_CHARS ? `${r.value.slice(0, PREVIEW_CHARS)}…` : r.value || <span className="text-fg-subtle">(empty)</span>}
                  </code>
                  <CopyButton text={r.value} size="xs" label={`Copy ${r.label}`} disabled={!r.value} />
                </li>
              ))}
            </ul>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
