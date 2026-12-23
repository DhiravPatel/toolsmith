import { useMemo, useState } from 'react'
import { ArrowRightLeft, Info, Search } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton, InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, pluralize } from '@/lib/format'
import { ENTITY_COUNT, entityList, escapeHtml, unescapeHtml, type EntityFormat, type EscapeScope } from './entities'

type Direction = 'escape' | 'unescape'
type View = 'result' | 'reference'

const SAMPLE_PLAIN = `<p class="note">Fish & Chips — £8.50 "today only" © 2026 Café Zoë's ✓</p>`
const SAMPLE_ESCAPED = '&lt;p class=&quot;note&quot;&gt;Fish &amp; Chips &mdash; &pound;8.50 &ldquo;today only&rdquo; &copy; 2026 Caf&eacute; Zo&#235;&#39;s &#x2713;&lt;/p&gt;'

export default function HtmlEntities() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'escape')
  const [scope, setScope] = useToolState<EscapeScope>('scope', 'minimal')
  const [format, setFormat] = useToolState<EntityFormat>('format', 'named')
  const [view, setView] = useState<View>('result')
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 250 : 60)
  const result = useMemo(() => {
    if (!debounced) return { text: '', unknown: [] as string[] }
    return direction === 'escape' ? { text: escapeHtml(debounced, scope, format), unknown: [] } : unescapeHtml(debounced)
  }, [debounced, direction, scope, format])

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Direction>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'escape', label: 'Escape' },
            { value: 'unescape', label: 'Unescape' },
          ]}
        />
        {direction === 'escape' && (
          <>
            <ToolbarDivider />
            <Segmented<EscapeScope>
              label="What to escape"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'minimal', label: 'Minimal', title: 'Only & < > " \'' },
                { value: 'non-ascii', label: 'All non-ASCII', title: 'Also every character outside printable ASCII' },
              ]}
            />
            <Segmented<EntityFormat>
              label="Entity style"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'named', label: 'Named', title: '&eacute; (numeric when no name exists)' },
                { value: 'decimal', label: 'Decimal', title: '&#233;' },
                { value: 'hex', label: 'Hex', title: '&#xE9;' },
              ]}
            />
          </>
        )}
        {direction === 'unescape' && <span className="text-xs text-fg-subtle">Decodes {ENTITY_COUNT} named entities plus decimal (&amp;#233;) and hex (&amp;#xE9;) references.</span>}
      </Toolbar>

      {result.unknown.length > 0 && (
        <Notice tone="warning" icon={<Info />} title={`${pluralize(result.unknown.length, 'unknown entity', 'unknown entities')} left as-is`}>
          <span className="font-mono text-xs">{result.unknown.slice(0, 12).join(' ')}</span>
          {result.unknown.length > 12 && ' …'}
        </Notice>
      )}

      <Panes>
        <Pane
          title={direction === 'escape' ? 'Text' : 'Escaped HTML'}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={direction === 'escape' ? SAMPLE_PLAIN : SAMPLE_ESCAPED} accept=".html,.htm,.txt,.xml" />}
        >
          <CodeEditor label={direction === 'escape' ? 'Text to escape' : 'HTML to unescape'} value={input} onChange={setInput} placeholder={direction === 'escape' ? 'Type or paste text to escape…' : 'Paste text with entities like &amp;lt; &amp;eacute; &amp;#x1F600;…'} />
        </Pane>
        <Pane
          title={view === 'result' ? (direction === 'escape' ? 'Escaped' : 'Unescaped') : 'Entity reference'}
          meta={view === 'result' && result.text && <span>{formatBytes(new Blob([result.text]).size)}</span>}
          fill={view === 'result'}
          actions={
            <>
              <Segmented<View>
                label="Output view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'result', label: 'Result' },
                  { value: 'reference', label: 'Reference' },
                ]}
              />
              {view === 'result' && (
                <>
                  <IconButton
                    size="sm"
                    label="Use output as input"
                    disabled={!result.text}
                    onClick={() => {
                      setInput(result.text)
                      setDirection(direction === 'escape' ? 'unescape' : 'escape')
                    }}
                  >
                    <ArrowRightLeft aria-hidden />
                  </IconButton>
                  <OutputActions text={result.text} fileName={direction === 'escape' ? 'escaped.html' : 'unescaped.txt'} sendTo={['markdown', 'string-escape', 'text-diff']} />
                </>
              )}
            </>
          }
        >
          {view === 'result' ? <CodeEditor label="Result" value={result.text} readOnly placeholder="Result appears here." /> : <EntityReference />}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

const ALL_ENTITIES = entityList()

function EntityReference() {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase().replace(/^&|;$/g, '')
  const rows = useMemo(
    () =>
      q
        ? ALL_ENTITIES.filter((e) => e.name.toLowerCase().includes(q) || e.ch === query.trim() || e.cp.toString(16) === q.replace(/^(u\+|0x)/, ''))
        : ALL_ENTITIES,
    [q, query],
  )
  return (
    <div className="flex h-full flex-col">
      <div className="sticky top-0 z-10 border-b border-line bg-surface p-2">
        <label className="flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
          <Search className="size-4 text-fg-subtle" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, character or code point…" aria-label="Search entities" className="h-8 min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-subtle focus:outline-none" />
        </label>
      </div>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[11px] tracking-wide text-fg-subtle uppercase">
          <tr className="border-b border-line">
            <th className="w-12 px-3 py-1.5 font-medium">Char</th>
            <th className="px-3 py-1.5 font-medium">Named</th>
            <th className="px-3 py-1.5 font-medium">Decimal</th>
            <th className="hidden px-3 py-1.5 font-medium sm:table-cell">Hex</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.name} className="border-b border-line last:border-b-0 hover:bg-surface-2">
              <td className="px-3 py-1 text-center text-base text-fg">{/\s/.test(e.ch) || e.cp === 0xad || (e.cp >= 0x200b && e.cp <= 0x200f) || e.cp === 0x2060 ? <span className="text-xs text-fg-subtle">␣</span> : e.ch}</td>
              <td className="px-3 py-1 font-mono text-[var(--syn-property)]">&amp;{e.name};</td>
              <td className="px-3 py-1 font-mono text-fg-muted">&amp;#{e.cp};</td>
              <td className="hidden px-3 py-1 font-mono text-fg-muted sm:table-cell">&amp;#x{e.cp.toString(16).toUpperCase()};</td>
              <td className="px-1 py-0.5">
                <CopyButton text={`&${e.name};`} size="xs" label={`Copy &${e.name};`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-6 text-center text-sm text-fg-muted">No entity matches “{query}”.</p>}
    </div>
  )
}
