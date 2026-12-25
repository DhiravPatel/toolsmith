import { useMemo } from 'react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { ConvertPanes } from '@/components/tool/ConvertPanes'
import { Input, Switch } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { pascalCase } from '../json/typegen'
import { toJsx } from './jsx'

const SAMPLE = `<form class="signup" onsubmit="save()">
  <label for="email">Email</label>
  <input id="email" type="email" autocomplete="email" required>
  <p style="margin-top: 8px; color: #555">We never share it.</p>
  <button type="submit" disabled>Create account</button>
</form>`

export default function HtmlToJsx() {
  const [input, setInput] = useToolState('input', '')
  const [wrap, setWrap] = useToolState('component', false)
  const [name, setName] = useToolState('name', 'MyComponent')
  useHandoff(setInput)
  const html = useDebounced(input, 80)
  const component = pascalCase(name) || 'MyComponent'
  const result = useMemo(() => (html.trim() ? { text: toJsx(html, { component: wrap ? component : null }) } : null), [html, wrap, component])
  return (
    <ToolLayout>
      <Toolbar>
        <Switch label="Wrap in a component" checked={wrap} onCheckedChange={setWrap} className="gap-2" />
        {wrap && <Input aria-label="Component name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-44 font-mono text-[13px]" />}
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        accept=".html,.htm,.svg,text/html"
        input={{ title: 'HTML', label: 'HTML', placeholder: 'Paste HTML or SVG…', language: 'html' }}
        output={{ title: 'JSX', label: 'JSX', placeholder: 'JSX appears here.', language: 'javascript' }}
        result={result}
        fileName={wrap ? `${component}.jsx` : 'markup.jsx'}
        sendTo={['code-format']}
      />
    </ToolLayout>
  )
}
