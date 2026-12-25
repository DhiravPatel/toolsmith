import { useMemo } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { Select } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import type { EditorLanguage } from '@/components/tool/CodeEditor'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage } from '@/lib/format'
import { CONFIG_FORMATS, convertConfig, type ConfigFormat } from './config'
import { guessFormat } from './guessFormat'

const SAMPLE = `name = "orders-api"
debug = false

[server]
host = "0.0.0.0"
port = 8080

[database]
url = "postgres://localhost/orders"
pool = { min = 2, max = 10 }`

const lang = (f: ConfigFormat): EditorLanguage => (f === 'json' || f === 'yaml' ? f : 'text')

export default function ConfigConverter() {
  const [input, setInput] = useToolState('input', '')
  const [from, setFrom] = useToolState<ConfigFormat | 'auto'>('from', 'auto')
  const [to, setTo] = useToolState<ConfigFormat>('to', 'json')
  useHandoff((t) => {
    setInput(t)
    setFrom('auto')
  })
  const text = useDebounced(input, 100)
  const guessed = useMemo(() => guessFormat(text), [text])
  const source = from === 'auto' ? guessed : from
  const result = useMemo<Converted>(() => {
    if (!text.trim()) return null
    if (!source) return { error: 'I can’t tell which format this is. Choose it next to “From”.' }
    try {
      return convertConfig(text, source, to)
    } catch (e) {
      return { error: `This isn’t valid ${CONFIG_FORMATS.find((f) => f.value === source)?.label ?? source}: ${errorMessage(e)}` }
    }
  }, [text, source, to])
  const out = CONFIG_FORMATS.find((f) => f.value === to) ?? CONFIG_FORMATS[0]
  return (
    <ToolLayout>
      <Toolbar>
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          From
          <Select value={from} onChange={(e) => setFrom(e.target.value as ConfigFormat | 'auto')} className="h-8 w-auto text-[13px]">
            <option value="auto">{guessed ? `Detected: ${CONFIG_FORMATS.find((f) => f.value === guessed)?.label}` : 'Detect it'}</option>
            {CONFIG_FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          To
          <Select value={to} onChange={(e) => setTo(e.target.value as ConfigFormat)} className="h-8 w-auto text-[13px]">
            {CONFIG_FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </label>
        <Button
          size="sm"
          variant="ghost"
          icon={<ArrowLeftRight aria-hidden />}
          disabled={!result?.text || !source}
          onClick={() => {
            if (!result?.text || !source) return
            setInput(result.text)
            setFrom(to)
            setTo(source)
          }}
        >
          Swap
        </Button>
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        input={{ title: 'Your config', label: 'Config to convert', placeholder: 'Paste JSON, YAML, TOML, .env or .properties…', language: source ? lang(source) : 'text' }}
        output={{ title: out.label, label: `${out.label} result`, placeholder: 'The converted config appears here.', language: lang(to) }}
        result={result}
        fileName={out.file}
        sendTo={['json-formatter', 'env-compare', 'text-diff']}
      />
    </ToolLayout>
  )
}
