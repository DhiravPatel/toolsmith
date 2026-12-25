import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, FileUp } from 'lucide-react'
import { detect } from '@/lib/detect'
import { DATA_ACCEPT } from '@/lib/data/parse'
import { readText } from '@/lib/download'
import { extName } from '@/lib/format'
import { toolById } from '@/tools/registry'
import { useSendTo } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { useFilePicker } from '@/components/ui/Dropzone'
import { useLoadFiles } from '@/components/data/DatasetPicker'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const EXAMPLES: [string, string][] = [
  ['JSON', '{"order":"ord_8f2k1","total":207.5,"items":[{"sku":"KB-01","qty":1},{"sku":"MS-02","qty":2}]}'],
  ['Token', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'],
  ['CSV', 'city,orders,revenue\nPune,412,18240.50\nLeeds,198,9120.00\nOsaka,305,14075.25'],
  ['cURL', `curl -X POST https://api.example.com/v1/orders -H 'Content-Type: application/json' -d '{"sku":"KB-01","qty":2}'`],
  ['Cron', '*/15 9-17 * * MON-FRI'],
  ['Timestamp', '1773480413'],
]

/** Paste anything: recognises the format and opens it in a tool that can use it. */
export function PasteBox() {
  const [text, setText] = useState('')
  const [over, setOver] = useState(false)
  const settled = useDebounced(text, text.length > 100_000 ? 250 : 60)
  const found = useMemo(() => detect(settled), [settled])
  const sendTo = useSendTo()
  const navigate = useNavigate()
  const { load, loading } = useLoadFiles()

  const openFiles = async (files: File[]) => {
    const ext = extName(files[0].name)
    if (ext !== 'json' && ext !== 'txt' && DATA_ACCEPT.split(',').includes(`.${ext}`)) {
      if ((await load(files)).length) navigate('/tools/spreadsheet')
    } else setText(await readText(files[0]))
  }
  const pick = useFilePicker((f) => void openFiles(f))

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const files = Array.from(e.dataTransfer.files)
        if (files.length) void openFiles(files)
      }}
      className={cn('grid rounded-[var(--radius-card)] border bg-surface focus-within:border-accent lg:grid-cols-[1fr_22rem]', over ? 'border-accent bg-accent-soft' : 'border-line-strong')}
    >
      <div className="flex min-w-0 flex-col">
        <label htmlFor="paste" className="sr-only">
          Paste text or data
        </label>
        <textarea
          id="paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              const first = detect(text)?.suggestions[0]
              if (first) sendTo(first.toolId, text)
            }
          }}
          spellCheck={false}
          placeholder="Paste JSON, a token, a query, a timestamp, some CSV…"
          className="h-44 w-full resize-none bg-transparent px-4 py-3.5 font-mono text-[13px] leading-relaxed text-fg placeholder:text-fg-subtle focus:outline-none sm:h-52"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-[13px] text-fg-muted">
          <span>Try</span>
          {EXAMPLES.map(([label, value]) => (
            <button key={label} type="button" onClick={() => setText(value)} className="py-1 text-accent underline-offset-4 hover:underline">
              {label}
            </button>
          ))}
          <Button size="sm" className="ml-auto" icon={<FileUp aria-hidden />} onClick={pick} loading={loading}>
            Open a file
          </Button>
        </div>
      </div>

      <div className="border-t border-line lg:min-h-52 lg:border-t-0 lg:border-l" aria-live="polite">
        {found ? (
          <>
            <p className="border-b border-line px-4 py-3 text-[13px] text-fg-muted">
              Looks like <strong className="font-semibold text-fg">{found.kind}</strong>
            </p>
            <ul>
              {found.suggestions.map((x, i) => (
                <li key={x.toolId}>
                  <button type="button" onClick={() => sendTo(x.toolId, text)} className="group flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-accent-soft">
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm font-medium', i === 0 ? 'text-accent' : 'text-fg')}>{x.action}</span>
                      <span className="block text-xs text-fg-muted">{toolById(x.toolId)?.name}</span>
                    </span>
                    <ArrowRight className={cn('size-4 shrink-0', i === 0 ? 'text-accent' : 'text-fg-subtle opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="px-4 py-3.5 text-[13px] leading-relaxed text-fg-muted">Tools that fit what you paste appear here. CSV and Excel files open straight in the spreadsheet viewer.</p>
        )}
      </div>
    </div>
  )
}
