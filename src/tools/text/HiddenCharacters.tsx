import { useMemo } from 'react'
import { ShieldCheck } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber, pluralize } from '@/lib/format'
import { cleanText, inspectText, type CharKind } from './unicodeLib'

const SAMPLE = 'const\u00a0total = price\u200b * qty;\nif (user === “admin”) grant(\u0430dmin);\n// \u202eesrever\u202c'
const KINDS: { kind: CharKind; label: string }[] = [
  { kind: 'hidden', label: 'Invisible' },
  { kind: 'direction', label: 'Text direction' },
  { kind: 'control', label: 'Control' },
  { kind: 'space', label: 'Unusual spaces' },
  { kind: 'lookalike', label: 'Look-alike letters' },
  { kind: 'typographic', label: 'Curly quotes and dashes' },
]
const MAX = 500

export default function HiddenCharacters() {
  const [input, setInput] = useToolState('input', '')
  const [kinds, setKinds] = useToolState<CharKind[]>('kinds', ['hidden', 'direction', 'control', 'space', 'lookalike'])
  useHandoff(setInput)
  const text = useDebounced(input, 100)
  const all = useMemo(() => inspectText(text), [text])
  const found = all.filter((f) => kinds.includes(f.kind))
  const cleaned = useMemo(() => cleanText(text, kinds), [text, kinds])
  return (
    <ToolLayout>
      <Toolbar className="gap-x-5">
        {KINDS.map((k) => (
          <Checkbox key={k.kind} label={k.label} checked={kinds.includes(k.kind)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k.kind] : kinds.filter((x) => x !== k.kind))} />
        ))}
      </Toolbar>
      <Panes>
        <Pane title="Your text" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} />}>
          <CodeEditor label="Text to check" value={input} onChange={setInput} placeholder="Paste text or code that behaves strangely…" />
        </Pane>
        <Pane
          title="Found"
          meta={text && pluralize(found.length, 'character')}
          fill={false}
          actions={
            <>
              <Button size="xs" variant="primary" disabled={!found.length} onClick={() => setInput(cleaned)}>
                Clean the text
              </Button>
              <OutputActions text={found.length ? cleaned : ''} fileName="clean.txt" sendTo={['text-diff']} />
            </>
          }
        >
          {!text ? (
            <EmptyState title="Find characters you can’t see">They break code, searches and passwords, and often come along when you copy from a web page or chat.</EmptyState>
          ) : !found.length ? (
            <EmptyState icon={<ShieldCheck />} title="Nothing suspicious here">
              {all.length ? `${pluralize(all.length, 'character')} of a kind you switched off.` : 'No hidden, look-alike or control characters.'}
            </EmptyState>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-line bg-surface-2 text-xs text-fg-muted">
                <tr>
                  <th scope="col" className="px-3.5 py-2 font-medium">Where</th>
                  <th scope="col" className="px-3.5 py-2 font-medium">Character</th>
                  <th scope="col" className="px-3.5 py-2 font-medium">Becomes</th>
                </tr>
              </thead>
              <tbody>
                {found.slice(0, MAX).map((f) => (
                  <tr key={f.index} className="border-b border-line last:border-b-0">
                    <td className="px-3.5 py-2 whitespace-nowrap text-fg-muted tabular-nums">
                      Line {f.line}, column {f.column}
                    </td>
                    <td className="px-3.5 py-2 text-fg">
                      {f.name} <span className="font-mono text-xs text-fg-subtle">{f.code}</span>
                    </td>
                    <td className="px-3.5 py-2 text-fg-muted">{f.replacement === '' ? 'removed' : f.replacement === ' ' ? 'a normal space' : f.replacement === '\n' ? 'a line break' : <code className="font-mono">{f.replacement}</code>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {found.length > MAX && <p className="p-3.5 text-xs text-fg-subtle">The first {MAX} of {formatNumber(found.length)} are listed. Cleaning fixes them all.</p>}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
