import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { OutputActions } from '@/components/tool/actions'
import { Input, Segmented, Switch } from '@/components/ui/Field'
import { Kbd, MOD_KEY } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHotkey } from '@/hooks/useHotkey'
import { formatNumber } from '@/lib/format'
import { generateLorem, type LoremFormat, type LoremUnit } from './lorem'

const MAX: Record<LoremUnit, number> = { paragraphs: 200, sentences: 2000, words: 10_000, list: 1000 }
const EXT: Record<LoremFormat, string> = { text: 'txt', html: 'html', markdown: 'md' }

export default function LoremIpsum() {
  const [unit, setUnit] = useToolState<LoremUnit>('unit', 'paragraphs')
  const [count, setCount] = useToolState('count', 3)
  const [startWithLorem, setStartWithLorem] = useToolState('startWithLorem', true)
  const [format, setFormat] = useToolState<LoremFormat>('format', 'text')
  const [nonce, setNonce] = useState(0)

  const safeCount = Math.max(1, Math.min(MAX[unit], Math.floor(count) || 1))
  const output = useMemo(() => {
    void nonce // regenerate on demand
    return generateLorem({ unit, count: safeCount, startWithLorem, format })
  }, [unit, safeCount, startWithLorem, format, nonce])

  const regenerate = () => setNonce((n) => n + 1)
  useHotkey('mod+enter', regenerate)

  const plain = output.replace(/<[^>]+>/g, '')
  const words = plain.split(/\s+/).filter((w) => /\w/.test(w)).length

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<LoremUnit>
          label="Generate"
          value={unit}
          onChange={setUnit}
          options={[
            { value: 'paragraphs', label: 'Paragraphs' },
            { value: 'sentences', label: 'Sentences' },
            { value: 'words', label: 'Words' },
            { value: 'list', label: 'List items' },
          ]}
        />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Count
          <Input type="number" min={1} max={MAX[unit]} value={count} onChange={(e) => setCount(Number(e.target.value))} className="h-8 w-24" aria-label={`Number of ${unit} (1–${MAX[unit]})`} />
        </label>
        <ToolbarDivider />
        <Switch label="Start with “Lorem ipsum…”" checked={startWithLorem} onCheckedChange={setStartWithLorem} className="gap-2" />
        <ToolbarDivider />
        <Segmented<LoremFormat>
          label="Output format"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'text', label: 'Plain text' },
            { value: 'html', label: 'HTML' },
            { value: 'markdown', label: 'Markdown' },
          ]}
        />
        <Button variant="primary" size="sm" icon={<RefreshCw aria-hidden />} onClick={regenerate} className="sm:ml-auto" title={`Regenerate (${MOD_KEY}+Enter)`}>
          Regenerate
          <Kbd className="ml-1 hidden border-transparent bg-transparent text-inverse-fg/70 sm:inline-flex">{MOD_KEY}↵</Kbd>
        </Button>
      </Toolbar>

      <Panes cols={1}>
        <Pane
          title="Output"
          meta={
            <span>
              {formatNumber(words)} words · {formatNumber(plain.length)} characters
            </span>
          }
          actions={<OutputActions text={output} fileName={`lorem-ipsum.${EXT[format]}`} sendTo={format === 'markdown' ? ['markdown', 'text-stats'] : ['text-stats']} />}
        >
          <CodeEditor label="Lorem ipsum output" language={format === 'html' ? 'html' : format === 'markdown' ? 'markdown' : 'text'} value={output} readOnly wrap gutters={false} />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
