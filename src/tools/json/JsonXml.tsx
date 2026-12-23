import { useId, useMemo } from 'react'
import { AlertCircle, ArrowLeftRight } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Input, Segmented, Switch } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes } from '@/lib/format'
import { jsonToXml, xmlToJson } from './convert'
import type { Indent } from './lib'

type Direction = 'json2xml' | 'xml2json'

const XML_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<catalog updated="2026-03-14">
  <book id="bk101" available="true">
    <author>Gambardella, Matthew</author>
    <title>XML Developer's Guide</title>
    <genre>Computer</genre>
    <price currency="USD">44.95</price>
    <isbn>0012345678</isbn>
  </book>
  <book id="bk102" available="false">
    <author>Ralls, Kim</author>
    <title>Midnight Rain</title>
    <genre>Fantasy</genre>
    <price currency="USD">5.95</price>
  </book>
</catalog>`

const JSON_SAMPLE = JSON.stringify(
  {
    order: {
      '@_id': 'ord_8f2k1',
      '@_status': 'paid',
      customer: { name: 'Ada Lovelace', email: 'ada@example.com' },
      item: [
        { '@_sku': 'KB-01', name: 'Mechanical Keyboard', qty: 1, price: 129 },
        { '@_sku': 'MS-02', name: 'Wireless Mouse', qty: 2, price: 39.5 },
      ],
      note: { '@_lang': 'en', '#text': 'Leave at the door' },
    },
  },
  null,
  2,
)

function SmallInput({ label, value, onChange, placeholder, width = 'w-24' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; width?: string }) {
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-[13px] font-medium whitespace-nowrap text-fg">
        {label}
      </label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} className={`h-8 font-mono text-xs ${width}`} />
    </div>
  )
}

export default function JsonXml() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'xml2json')
  const [attrPrefix, setAttrPrefix] = useToolState('attrPrefix', '@_')
  const [rootName, setRootName] = useToolState('rootName', 'root')
  const [autoRoot, setAutoRoot] = useToolState('autoRoot', true)
  const [pretty, setPretty] = useToolState('pretty', true)
  const [declaration, setDeclaration] = useToolState('declaration', true)
  const [parseValues, setParseValues] = useToolState('parseValues', true)
  const [indent, setIndent] = useToolState<Indent>('indent', 2)
  useHandoff((text) => {
    setInput(text)
    setDirection(/^\s*</.test(text) ? 'xml2json' : 'json2xml')
  })

  const toXml = direction === 'json2xml'
  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 100)
  const result = useMemo(() => {
    if (!debounced.trim()) return null
    return toXml ? jsonToXml(debounced, { attrPrefix, rootName, autoRoot, pretty, indent, declaration }) : xmlToJson(debounced, { attrPrefix, parseValues, indent })
  }, [debounced, toXml, attrPrefix, rootName, autoRoot, pretty, indent, declaration, parseValues])

  const output = result?.ok ? result.text : ''
  const root = result?.ok && 'root' in result ? (result.root as string) : null

  const swap = () => {
    setDirection(toXml ? 'xml2json' : 'json2xml')
    if (output) setInput(output)
  }

  const inLang = toXml ? 'JSON' : 'XML'
  const outLang = toXml ? 'XML' : 'JSON'

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Direction>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'xml2json', label: 'XML → JSON' },
            { value: 'json2xml', label: 'JSON → XML' },
          ]}
        />
        <Button size="sm" variant="ghost" icon={<ArrowLeftRight aria-hidden />} onClick={swap} title="Swap: use the output as the new input">
          Swap
        </Button>
        <ToolbarDivider />
        <SmallInput label="Attribute prefix" value={attrPrefix} onChange={setAttrPrefix} placeholder="@_" width="w-16" />
        {toXml && (
          <>
            <SmallInput label="Root element" value={rootName} onChange={setRootName} placeholder="root" />
            <Switch label="Auto root" checked={autoRoot} onCheckedChange={setAutoRoot} className="gap-2" />
          </>
        )}
        <ToolbarDivider />
        {toXml ? (
          <>
            <Switch label="Pretty print" checked={pretty} onCheckedChange={setPretty} className="gap-2" />
            <Switch label="Declaration" checked={declaration} onCheckedChange={setDeclaration} className="gap-2" />
          </>
        ) : (
          <Switch label="Parse numbers & booleans" checked={parseValues} onCheckedChange={setParseValues} className="gap-2" />
        )}
        {(!toXml || pretty) && (
          <Segmented<string>
            label="Indent"
            value={String(indent)}
            onChange={(v) => setIndent(v === 'tab' ? 'tab' : (Number(v) as 2 | 4))}
            options={[
              { value: '2', label: '2' },
              { value: '4', label: '4' },
              { value: 'tab', label: 'Tab' },
            ]}
          />
        )}
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid ${result.source.toUpperCase()}${result.error.line ? ` at line ${result.error.line}${result.error.column ? `, column ${result.error.column}` : ''}` : ''}`}>
          {result.error.message}
        </Notice>
      )}

      <Panes>
        <Pane
          title={inLang}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={toXml ? JSON_SAMPLE : XML_SAMPLE} accept={toXml ? '.json,.txt,application/json' : '.xml,.svg,.rss,.atom,.txt,application/xml,text/xml'} />}
        >
          <CodeEditor label={`${inLang} input`} language={toXml ? 'json' : 'xml'} value={input} onChange={setInput} placeholder={toXml ? `Paste JSON. Keys starting with "${attrPrefix}" become attributes, "#text" becomes element text…` : 'Paste XML to convert to JSON…'} />
        </Pane>
        <Pane
          title={outLang}
          meta={
            result?.ok && (
              <>
                {root && <span className="font-mono">&lt;{root}&gt;</span>}
                <span>{formatBytes(new Blob([output]).size)}</span>
              </>
            )
          }
          actions={<OutputActions text={output} fileName={toXml ? 'data.xml' : 'data.json'} sendTo={toXml ? undefined : ['json-formatter', 'json-query', 'json-to-types', 'json-yaml']} />}
        >
          <CodeEditor label={`${outLang} output`} language={toXml ? 'xml' : 'json'} value={output} readOnly placeholder={`${outLang} appears here.`} />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
