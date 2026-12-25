import { useMemo, useState } from 'react'
import { Info } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Checkbox } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { useHandoff } from '@/hooks/useHandoff'
import { useToolState } from '@/hooks/useToolState'
import { formatNumber, pluralize } from '@/lib/format'
import { SECRETS_SAMPLE } from './dailySamples'
import { hideSecrets, SECRET_GROUPS, type SecretGroup } from './secrets'

export default function SecretRemover() {
  // Holds secrets, so the text is never saved.
  const [input, setInput] = useState('')
  const [groups, setGroups] = useToolState<SecretGroup[]>('groups', SECRET_GROUPS.map((g) => g.value))
  useHandoff(setInput)
  const text = useDebounced(input, 200)
  const r = useMemo(() => hideSecrets(text, groups), [text, groups])
  const list = [...new Map(r.found.map((f) => [f.tag, { ...f, lines: r.found.filter((x) => x.tag === f.tag).map((x) => x.line) }])).values()]
  return (
    <ToolLayout>
      <Toolbar className="gap-x-6 gap-y-2">
        {SECRET_GROUPS.map((g) => (
          <Checkbox key={g.value} label={g.label} checked={groups.includes(g.value)} onChange={(e) => setGroups(e.target.checked ? [...groups, g.value] : groups.filter((x) => x !== g.value))} />
        ))}
      </Toolbar>
      <Panes>
        <Pane title="Your text" actions={<InputActions value={input} onChange={setInput} sample={SECRETS_SAMPLE} />}>
          <CodeEditor label="Text to clean" value={input} onChange={setInput} placeholder="Paste logs, config, code or a message you want to share" />
        </Pane>
        <Pane title="Safer to share" meta={r.found.length > 0 && <span>{pluralize(r.found.length, 'item')} hidden</span>} actions={<OutputActions text={r.text} fileName="cleaned.txt" />}>
          <CodeEditor label="Cleaned text" value={r.text} readOnly placeholder="The cleaned text will show here" />
        </Pane>
      </Panes>
      {text.trim() && (
        <Notice tone="warning" icon={<Info />}>
          Read the result before you share it. This finds common shapes, so an unusual password, a name or an address can be missed.
        </Notice>
      )}
      <Pane title="What was hidden" fill={false} className="max-h-96 min-h-32" footer={list.length > 0 && 'If a real key has already been shared anywhere, replace it with a new one. Hiding it now does not make it safe again.'}>
        {!list.length ? (
          <EmptyState className="py-7" title={text.trim() ? 'Nothing was found' : 'Nothing yet'}>
            {text.trim() ? 'No common secrets are in this text.' : 'Each thing that gets hidden is listed here. The same value always gets the same label.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-[13px]">
              <thead className="border-b border-line bg-surface-2 text-xs text-fg-muted">
                <tr>
                  {['What', 'Starts with', 'Replaced by', 'Line'].map((h) => (
                    <th key={h} className="px-3.5 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((f) => (
                  <tr key={f.tag}>
                    <td className="px-3.5 py-2">{f.label}</td>
                    <td className="px-3.5 py-2 font-mono text-xs">{f.hint}</td>
                    <td className="px-3.5 py-2 font-mono text-xs">{f.tag}</td>
                    <td className="px-3.5 py-2 text-fg-muted tabular-nums">
                      {f.lines.slice(0, 6).map(formatNumber).join(', ')}
                      {f.lines.length > 6 && ` and ${f.lines.length - 6} more`}
                    </td>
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
