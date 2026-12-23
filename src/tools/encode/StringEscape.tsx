import { useMemo } from 'react'
import { AlertCircle, ArrowRightLeft } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Select, Switch } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, errorMessage } from '@/lib/format'
import { EscapeError, FORMATS, escapeString, unescapeString, type EscapeFormat, type JsQuote } from './stringEscapeLib'
import { ErrorSnippet } from './shared'

type Direction = 'escape' | 'unescape'

const SAMPLE_PLAIN = `She said "it's 100% done" \\o/
Path: C:\\Users\\ada\\notes.txt\tTab → café ☕ — \${total}`

const SAMPLE_ESCAPED: Record<EscapeFormat, string> = {
  json: 'She said \\"it\'s done\\"\\nPath: C:\\\\Users\\\\ada\\tcaf\\u00e9 \\u2615',
  js: "She said \"it\\'s done\"\\nPath: C:\\\\Users\\\\ada\\tcaf\\xe9 \\u{2615}",
  java: 'She said \\"it\'s done\\"\\nPath: C:\\\\Users\\\\ada\\tcaf\\u00E9',
  sql: "O''Brien said ''hello'' to the DBA",
  csv: '"Smith, John ""Johnny"""',
  regex: 'https://example\\.com/\\?q=\\(a\\|b\\)\\*',
  shell: `'It'\\''s a "test"' and\\ more`,
  'html-attr': 'Tom &amp; Jerry &quot;cartoon&quot; &lt;1940&gt;',
  xml: '&lt;note author=&quot;Ada&quot;&gt;Fish &amp; Chips&lt;/note&gt;',
}

const ASCII_FORMATS = new Set<EscapeFormat>(['json', 'js', 'java'])

export default function StringEscape() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'escape')
  const [format, setFormat] = useToolState<EscapeFormat>('format', 'json')
  const [quote, setQuote] = useToolState<JsQuote>('quote', "'")
  const [asciiOnly, setAsciiOnly] = useToolState('asciiOnly', false)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 250 : 60)
  const result = useMemo(() => {
    if (!debounced) return null
    try {
      return { ok: true as const, text: direction === 'escape' ? escapeString(debounced, format, { quote, asciiOnly }) : unescapeString(debounced, format) }
    } catch (e) {
      return { ok: false as const, error: errorMessage(e), index: e instanceof EscapeError ? e.index : undefined }
    }
  }, [debounced, direction, format, quote, asciiOnly])

  const output = result?.ok ? result.text : ''
  const info = FORMATS.find((f) => f.value === format)!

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
        <label className="sr-only" htmlFor="string-escape-format">
          Format
        </label>
        <Select id="string-escape-format" value={format} onChange={(e) => setFormat(e.target.value as EscapeFormat)} className="h-8 w-auto text-[13px]">
          {FORMATS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </Select>
        {direction === 'escape' && format === 'js' && (
          <Segmented<JsQuote>
            label="Quote style"
            value={quote}
            onChange={setQuote}
            options={[
              { value: "'", label: "'single'" },
              { value: '"', label: '"double"' },
              { value: '`', label: '`template`' },
            ]}
          />
        )}
        {direction === 'escape' && ASCII_FORMATS.has(format) && (
          <>
            <ToolbarDivider />
            <Switch label="Escape non-ASCII" checked={asciiOnly} onCheckedChange={setAsciiOnly} className="gap-2" />
          </>
        )}
        <span className="basis-full text-xs text-fg-subtle lg:basis-auto">{info.hint}</span>
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid ${info.label}`}>
          {result.error}
          {result.index !== undefined && <ErrorSnippet text={debounced} index={result.index} length={2} />}
        </Notice>
      )}

      <Panes>
        <Pane
          title={direction === 'escape' ? 'Raw text' : 'Escaped'}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={direction === 'escape' ? SAMPLE_PLAIN : SAMPLE_ESCAPED[format]} />}
        >
          <CodeEditor label={direction === 'escape' ? 'Text to escape' : 'Text to unescape'} value={input} onChange={setInput} placeholder={direction === 'escape' ? 'Type or paste the raw string…' : `Paste an escaped ${info.label}…`} />
        </Pane>
        <Pane
          title={direction === 'escape' ? 'Escaped' : 'Raw text'}
          meta={result?.ok && <span>{formatBytes(new Blob([output]).size)}</span>}
          actions={
            <>
              <IconButton
                size="sm"
                label="Use output as input"
                disabled={!output}
                onClick={() => {
                  setInput(output)
                  setDirection(direction === 'escape' ? 'unescape' : 'escape')
                }}
              >
                <ArrowRightLeft aria-hidden />
              </IconButton>
              <OutputActions text={output} fileName={direction === 'escape' ? 'escaped.txt' : 'unescaped.txt'} sendTo={['json-formatter', 'regex', 'text-diff']} />
            </>
          }
        >
          <CodeEditor label="Result" value={output} readOnly placeholder="Result appears here." />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
