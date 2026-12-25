import { useMemo } from 'react'
import { optimize } from 'svgo/browser'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { Segmented, Switch } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage, formatBytes } from '@/lib/format'
import { toJsx } from './jsx'

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Some Design App 27.1 -->
<svg xmlns="http://www.w3.org/2000/svg" width="96px" height="96px" viewBox="0 0 24 24" version="1.1">
  <title>Bell</title>
  <g id="Page-1" stroke="none" stroke-width="1" fill="none" fill-rule="evenodd">
    <path d="M12.0000,3.0000 C8.6863,3.0000 6.0000,5.6863 6.0000,9.0000 L6.0000,14.0000 L4.0000,17.0000 L20.0000,17.0000 L18.0000,14.0000 L18.0000,9.0000 C18.0000,5.6863 15.3137,3.0000 12.0000,3.0000 Z" fill="#1f3d99"></path>
    <path d="M10.0000,19.0000 L14.0000,19.0000 C14.0000,20.1046 13.1046,21.0000 12.0000,21.0000 C10.8954,21.0000 10.0000,20.1046 10.0000,19.0000 Z" fill="#1f3d99"></path>
  </g>
</svg>`

type Out = 'svg' | 'jsx' | 'uri' | 'css'
const dataUri = (svg: string) => `data:image/svg+xml,${svg.replace(/%/g, '%25').replace(/"/g, '%22').replace(/'/g, '%27').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\s+/g, ' ')}`

export default function SvgTools() {
  const [input, setInput] = useToolState('input', '')
  const [out, setOut] = useToolState<Out>('out', 'svg')
  const [current, setCurrent] = useToolState('currentColor', false)
  const [keepSize, setKeepSize] = useToolState('keepSize', false)
  useHandoff(setInput)
  const text = useDebounced(input, 120)

  const svg = useMemo<{ data: string } | { error: string } | null>(() => {
    if (!text.trim()) return null
    if (!/<svg[\s>]/i.test(text)) return { error: 'There is no <svg> element here. Open the file in a text editor and copy all of it.' }
    try {
      const { data } = optimize(text, { multipass: true, plugins: ['preset-default', ...(keepSize ? [] : ['removeDimensions' as const]), ...(current ? [{ name: 'convertColors' as const, params: { currentColor: true } }] : [])] })
      return { data }
    } catch (e) {
      return { error: `This SVG has a mistake in it: ${errorMessage(e).split('\n')[0]}` }
    }
  }, [text, keepSize, current])

  const result: Converted = !svg ? null : 'error' in svg ? svg : { text: out === 'svg' ? svg.data : out === 'jsx' ? toJsx(svg.data, { component: 'Icon', spreadProps: true }) : out === 'uri' ? dataUri(svg.data) : `background-image: url("${dataUri(svg.data)}");` }
  const before = new Blob([text]).size
  const after = svg && 'data' in svg ? new Blob([svg.data]).size : 0

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Out>
          label="Output"
          value={out}
          onChange={setOut}
          options={[
            { value: 'svg', label: 'SVG' },
            { value: 'jsx', label: 'React component' },
            { value: 'uri', label: 'Data URI' },
            { value: 'css', label: 'CSS background' },
          ]}
        />
        <Switch label="Use the text colour" checked={current} onCheckedChange={setCurrent} className="gap-2" />
        <Switch label="Keep width and height" checked={keepSize} onCheckedChange={setKeepSize} className="gap-2" />
      </Toolbar>
      {svg && 'data' in svg && (
        <div className="flex flex-wrap items-center gap-4">
          {/* An <img> never runs scripts inside the SVG. */}
          <img src={dataUri(svg.data)} alt="Preview of the optimised SVG" className="size-20 rounded border border-line bg-white object-contain p-2" />
          <p className="text-sm text-fg-muted">
            <strong className="font-semibold text-fg">{formatBytes(before)}</strong> before, <strong className="font-semibold text-fg">{formatBytes(after)}</strong> after{before > after && <>. That is {Math.round((1 - after / before) * 100)}% smaller</>}.
          </p>
        </div>
      )}
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        accept=".svg,image/svg+xml"
        input={{ title: 'Your SVG', label: 'SVG to optimise', placeholder: 'Paste an SVG, or open a file…', language: 'xml' }}
        output={{ title: 'Result', label: 'Optimised result', placeholder: 'The smaller version appears here.', language: out === 'svg' ? 'xml' : out === 'jsx' ? 'javascript' : 'text' }}
        result={result}
        fileName={out === 'svg' ? 'image.svg' : out === 'jsx' ? 'Icon.jsx' : out === 'css' ? 'image.css' : 'image.txt'}
        sendTo={['code-format']}
      />
    </ToolLayout>
  )
}
