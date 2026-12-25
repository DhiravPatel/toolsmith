import { useEffect, useState } from 'react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { Segmented, Select, Switch } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { CODE_LANGS, formatCode, guessCodeLang, type CodeLang } from './formatLib'

const SAMPLE = `import {useState} from "react"
export function Counter({start=0,label}){
const [n,setN]=useState(start)
  return <button onClick={()=>setN(n+1)} className="btn btn-primary" aria-label={label}>{label}: {n}</button>}`

export default function CodeFormatter() {
  const [input, setInput] = useToolState('input', '')
  const [lang, setLang] = useToolState<CodeLang>('lang', 'js')
  const [indent, setIndent] = useToolState<'2' | '4' | 'tab'>('indent', '2')
  const [width, setWidth] = useToolState('width', '80')
  const [semi, setSemi] = useToolState('semi', true)
  const [single, setSingle] = useToolState('single', false)
  const [result, setResult] = useState<Converted>(null)
  const take = (t: string) => {
    setInput(t)
    const g = guessCodeLang(t)
    if (g) setLang(g)
  }
  useHandoff(take)
  const code = useDebounced(input, 250)

  useEffect(() => {
    let stale = false
    void (code.trim() ? formatCode(code, lang, { indent, width: Number(width), semi, single }) : Promise.resolve(null)).then((r) => {
      if (!stale) setResult(r)
    })
    return () => {
      stale = true
    }
  }, [code, lang, indent, width, semi, single])

  const meta = CODE_LANGS.find((l) => l.value === lang) ?? CODE_LANGS[0]
  return (
    <ToolLayout>
      <Toolbar>
        <Select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value as CodeLang)} className="h-8 w-auto text-[13px]">
          {CODE_LANGS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </Select>
        <Segmented
          label="Indentation"
          value={indent}
          onChange={setIndent}
          options={[
            { value: '2', label: '2 spaces' },
            { value: '4', label: '4 spaces' },
            { value: 'tab', label: 'Tab' },
          ]}
        />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Line width
          <Select value={width} onChange={(e) => setWidth(e.target.value)} className="h-8 w-auto text-[13px]">
            {['80', '100', '120', '160'].map((w) => (
              <option key={w}>{w}</option>
            ))}
          </Select>
        </label>
        {(lang === 'js' || lang === 'ts' || lang === 'vue') && (
          <>
            <ToolbarDivider />
            <Switch label="Semicolons" checked={semi} onCheckedChange={setSemi} className="gap-2" />
            <Switch label="Single quotes" checked={single} onCheckedChange={setSingle} className="gap-2" />
          </>
        )}
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={(v) => (input === '' && v.length > 20 ? take(v) : setInput(v))}
        sample={SAMPLE}
        input={{ title: 'Your code', label: 'Code to format', placeholder: 'Paste code to tidy up…', language: meta.editor }}
        output={{ title: 'Formatted', label: 'Formatted code', placeholder: 'Formatted code appears here.', language: meta.editor }}
        result={result}
        fileName={`formatted.${meta.ext}`}
        sendTo={['text-diff']}
      />
    </ToolLayout>
  )
}
