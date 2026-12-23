import { useMemo } from 'react'
import { AlertCircle, ArrowRightLeft } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, errorMessage } from '@/lib/format'
import { processLines, urlDecode, urlEncode, UrlCodecError, type UrlMode } from './url'
import { ErrorSnippet } from './shared'

type Direction = 'encode' | 'decode'

const SAMPLE_PLAIN = 'https://example.com/search?q=café & crème brûlée&tags=dessert,french&page=2#résultats'
const SAMPLE_ENCODED = 'name=Ada%20Lovelace&city=S%C3%A3o%20Paulo&note=100%25%20%E2%9C%93&emoji=%F0%9F%9A%80'

const MODE_HINT: Record<UrlMode, string> = {
  component: 'encodeURIComponent — for a single query value or path segment. Encodes / ? & = # too.',
  uri: 'encodeURI — for a whole URL. Keeps : / ? & = # so the URL still works.',
  form: 'application/x-www-form-urlencoded — HTML form bodies and URLSearchParams. Spaces become +.',
}

export default function UrlEncode() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'encode')
  const [mode, setMode] = useToolState<UrlMode>('mode', 'component')
  const [perLine, setPerLine] = useToolState('perLine', false)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 250 : 60)
  const result = useMemo(() => {
    if (!debounced) return null
    const fn = direction === 'encode' ? (s: string) => urlEncode(s, mode) : (s: string) => urlDecode(s, mode)
    try {
      return { ok: true as const, text: perLine ? processLines(debounced, fn) : fn(debounced) }
    } catch (e) {
      if (e instanceof UrlCodecError) {
        // Map the per-line index back to the full text for the snippet.
        let offset = 0
        if (e.line) {
          const lines = debounced.split(/\r?\n/)
          const seps = debounced.match(/\r?\n/g) ?? []
          for (let i = 0; i < e.line - 1; i++) offset += lines[i].length + seps[i].length
        }
        return { ok: false as const, error: e.message, index: offset + e.index, length: e.length }
      }
      return { ok: false as const, error: errorMessage(e) }
    }
  }, [debounced, direction, mode, perLine])

  const output = result?.ok ? result.text : ''

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Direction>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'encode', label: 'Encode' },
            { value: 'decode', label: 'Decode' },
          ]}
        />
        <Segmented<UrlMode>
          label="Encoding"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'component', label: 'Component', title: MODE_HINT.component },
            { value: 'uri', label: 'Full URI', title: MODE_HINT.uri },
            { value: 'form', label: 'Form (+)', title: MODE_HINT.form },
          ]}
        />
        <ToolbarDivider />
        <Switch label="Line by line" checked={perLine} onCheckedChange={setPerLine} className="gap-2" />
        <span className="basis-full text-xs text-fg-subtle lg:basis-auto">{MODE_HINT[mode]}</span>
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={direction === 'decode' ? "Can't decode" : "Can't encode"}>
          {result.error}
          {result.index !== undefined && <ErrorSnippet text={debounced} index={result.index} length={result.length ?? 1} />}
        </Notice>
      )}

      <Panes>
        <Pane
          title={direction === 'encode' ? 'Plain text' : 'Encoded'}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={direction === 'encode' ? SAMPLE_PLAIN : SAMPLE_ENCODED} />}
        >
          <CodeEditor
            label={direction === 'encode' ? 'Text to encode' : 'Text to decode'}
            value={input}
            onChange={setInput}
            placeholder={direction === 'encode' ? 'Type or paste text or a URL to percent-encode…' : 'Paste percent-encoded text (e.g. caf%C3%A9%20au%20lait)…'}
          />
        </Pane>
        <Pane
          title={direction === 'encode' ? 'Encoded' : 'Decoded'}
          meta={result?.ok && <span>{formatBytes(new Blob([output]).size)}</span>}
          actions={
            <>
              <IconButton
                size="sm"
                label="Use output as input"
                disabled={!output}
                onClick={() => {
                  setInput(output)
                  setDirection(direction === 'encode' ? 'decode' : 'encode')
                }}
              >
                <ArrowRightLeft aria-hidden />
              </IconButton>
              <OutputActions text={output} fileName={direction === 'encode' ? 'encoded.txt' : 'decoded.txt'} sendTo={['url-parser', 'base64', 'string-escape']} />
            </>
          }
        >
          <CodeEditor label={direction === 'encode' ? 'Encoded output' : 'Decoded output'} value={output} readOnly placeholder="Result appears here." />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
