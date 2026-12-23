import { useId, useMemo } from 'react'
import { AlertCircle } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Input, Segmented, Switch } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber } from '@/lib/format'
import { parseJson } from './lib'
import { generateTypes, LANG_META, type Lang } from './typegen'

const SAMPLE = JSON.stringify(
  {
    id: 'ord_8f2k1',
    createdAt: '2026-03-14T09:26:53Z',
    total: 208,
    paid: true,
    customer: { id: 42, name: 'Ada Lovelace', email: 'ada@example.com', phone: null },
    items: [
      { sku: 'KB-01', name: 'Mechanical Keyboard', qty: 1, price: 129, tags: ['hardware'] },
      { sku: 'MS-02', name: 'Wireless Mouse', qty: 2, price: 39.5, discount: { code: 'SPRING', percent: 10 } },
    ],
    shipping_address: { line1: '12 St James’s Square', city: 'London', postal_code: 'SW1Y 4LB', country: 'GB' },
    'gift-message': 'Happy birthday!',
  },
  null,
  2,
)

const LANGS: Lang[] = ['typescript', 'zod', 'jsonschema', 'go', 'python', 'rust']

export default function JsonToTypes() {
  const [input, setInput] = useToolState('input', '')
  const [lang, setLang] = useToolState<Lang>('lang', 'typescript')
  const [rootName, setRootName] = useToolState('rootName', 'Root')
  const [tsStyle, setTsStyle] = useToolState<'interface' | 'type'>('tsStyle', 'interface')
  const [exportTypes, setExportTypes] = useToolState('exportTypes', true)
  const [readonly, setReadonly] = useToolState('readonly', false)
  const [pyStyle, setPyStyle] = useToolState<'dataclass' | 'pydantic'>('pyStyle', 'pydantic')
  const rootId = useId()
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 120)
  const parsed = useMemo(() => (debounced.trim() ? parseJson(debounced) : null), [debounced])
  const generated = useMemo(() => {
    if (!parsed?.ok) return { code: '', error: null as string | null }
    try {
      return { code: generateTypes(parsed.value, { lang, rootName, tsStyle, exportTypes, readonly, pyStyle }), error: null }
    } catch (e) {
      return { code: '', error: e instanceof Error ? e.message : String(e) }
    }
  }, [parsed, lang, rootName, tsStyle, exportTypes, readonly, pyStyle])

  const meta = LANG_META[lang]
  const lines = generated.code ? generated.code.split('\n').length - 1 : 0

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Lang> label="Language" value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: LANG_META[l].label }))} />
        <ToolbarDivider />
        <div className="flex items-center gap-2">
          <label htmlFor={rootId} className="text-[13px] font-medium whitespace-nowrap text-fg">
            Root type
          </label>
          <Input id={rootId} value={rootName} onChange={(e) => setRootName(e.target.value)} placeholder="Root" spellCheck={false} className="h-8 w-32 font-mono text-xs" />
        </div>
        {(lang === 'typescript' || lang === 'zod') && (
          <>
            <ToolbarDivider />
            {lang === 'typescript' && (
              <Segmented<'interface' | 'type'>
                label="Declaration style"
                value={tsStyle}
                onChange={setTsStyle}
                options={[
                  { value: 'interface', label: 'interface' },
                  { value: 'type', label: 'type' },
                ]}
              />
            )}
            <Switch label="export" checked={exportTypes} onCheckedChange={setExportTypes} className="gap-2" />
            <Switch label="readonly" checked={readonly} onCheckedChange={setReadonly} className="gap-2" />
          </>
        )}
        {lang === 'python' && (
          <>
            <ToolbarDivider />
            <Segmented<'dataclass' | 'pydantic'>
              label="Python style"
              value={pyStyle}
              onChange={setPyStyle}
              options={[
                { value: 'pydantic', label: 'Pydantic v2' },
                { value: 'dataclass', label: 'dataclasses' },
              ]}
            />
          </>
        )}
      </Toolbar>

      {parsed && !parsed.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid JSON${parsed.error.line ? ` at line ${parsed.error.line}, column ${parsed.error.column}` : ''}`}>
          {parsed.error.message}
        </Notice>
      )}
      {generated.error && (
        <Notice tone="danger" icon={<AlertCircle />} title="Could not generate types">
          {generated.error}
        </Notice>
      )}

      <Panes>
        <Pane title="Sample JSON" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".json,.txt,application/json" />}>
          <CodeEditor label="Sample JSON" language="json" value={input} onChange={setInput} placeholder="Paste a sample JSON payload. Arrays are merged, so fields missing from some items become optional…" />
        </Pane>
        <Pane
          title={meta.label}
          meta={lines > 0 && <span>{formatNumber(lines)} lines</span>}
          actions={<OutputActions text={generated.code} fileName={meta.file} sendTo={lang === 'jsonschema' ? ['json-formatter', 'json-diff'] : undefined} />}
        >
          <CodeEditor label={`Generated ${meta.label}`} language={meta.editor} value={generated.code} readOnly placeholder="Generated types appear here." />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
