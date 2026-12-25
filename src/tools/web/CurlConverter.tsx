import { useMemo } from 'react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { Segmented } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage } from '@/lib/format'
import { CURL_TARGETS, generateCode, parseCurl, type CurlTarget } from './curl'

const SAMPLE = `curl -X POST https://api.example.com/v1/orders \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -H 'Content-Type: application/json' \\
  -d '{"sku":"KB-01","qty":2,"gift":false}'`

export default function CurlConverter() {
  const [input, setInput] = useToolState('input', '')
  const [target, setTarget] = useToolState<CurlTarget>('target', 'fetch')
  useHandoff(setInput)
  const result = useMemo<Converted>(() => {
    if (!input.trim()) return null
    try {
      const r = parseCurl(input)
      const notes = [...r.warnings]
      if (r.insecure) notes.push(target === 'fetch' || target === 'axios' ? '-k turns off certificate checks, which has no equivalent here.' : '-k turns off certificate checks. Remove that before using this in production.')
      if (target === 'fetch' && r.headers.some(([k]) => /^(cookie|user-agent|referer|host|origin|content-length)$/i.test(k))) notes.push('Browsers ignore some of these headers, such as Cookie and Referer. They work in Node.')
      return { text: generateCode(r, target), notes }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [input, target])
  const meta = CURL_TARGETS.find((t) => t.value === target) ?? CURL_TARGETS[0]
  return (
    <ToolLayout>
      <Toolbar>
        <Segmented label="Convert to" value={target} onChange={setTarget} options={CURL_TARGETS} />
        <span className="text-xs text-fg-subtle">In your browser’s Network tab, right-click a request and choose Copy as cURL.</span>
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        input={{ title: 'cURL command', label: 'cURL command', placeholder: 'Paste a curl command…' }}
        output={{ title: meta.label, label: `${meta.label} code`, placeholder: 'The code appears here.', language: target === 'fetch' || target === 'axios' ? 'javascript' : 'text' }}
        result={result}
        fileName={meta.file}
        sendTo={['text-diff']}
      />
    </ToolLayout>
  )
}
