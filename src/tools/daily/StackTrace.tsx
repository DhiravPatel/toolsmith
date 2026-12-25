import { useMemo, useState } from 'react'
import { AlertCircle, Bug, FlaskConical, X } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, ToolLayout } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Button, IconButton } from '@/components/ui/Button'
import { Dropzone } from '@/components/ui/Dropzone'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useHandoff } from '@/hooks/useHandoff'
import { cn } from '@/lib/cn'
import { readText } from '@/lib/download'
import { errorMessage } from '@/lib/format'
import { baseName, decodedText, decodeStack, functionName, loadMap, type LoadedMap } from './stack'
import { STACK_MAP, STACK_SAMPLE } from './stackSample'

export default function StackTrace() {
  const [input, setInput] = useState('')
  const [maps, setMaps] = useState<LoadedMap[]>([])
  const [error, setError] = useState<string | null>(null)
  useHandoff(setInput)
  const rows = useMemo(() => decodeStack(input, maps), [input, maps])
  const frames = rows.filter((r) => r.frame)
  const missing = [...new Set(frames.filter((r) => r.problem?.startsWith('Add ')).map((r) => `${baseName(r.frame!.file)}.map`))]
  const add = (list: { name: string; text: string }[]) => {
    const problems: string[] = []
    const good: LoadedMap[] = []
    for (const f of list)
      try {
        good.push(loadMap(f.name, f.text))
      } catch (e) {
        problems.push(errorMessage(e))
      }
    setMaps((m) => [...m.filter((x) => !good.some((g) => g.name === x.name)), ...good])
    setError(problems.join(' ') || null)
  }
  const example = () => {
    setInput(STACK_SAMPLE)
    add([{ name: 'app.min.js.map', text: STACK_MAP }])
  }
  return (
    <ToolLayout>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <Pane title="Stack trace" className="min-h-64 flex-1" actions={<InputActions value={input} onChange={setInput} />}>
            <CodeEditor label="Stack trace" value={input} onChange={setInput} placeholder="Paste the error from your browser, Sentry or Node.js" />
          </Pane>
          <Dropzone
            compact
            multiple
            accept=".map,.json"
            title="Add the source maps"
            hint={missing.length ? `Needed: ${missing.join(', ')}` : 'The .map files your build makes next to each script.'}
            buttonLabel="Choose .map files"
            onFiles={async (files) => add(await Promise.all(files.map(async (f) => ({ name: f.name, text: await readText(f) }))))}
          />
          {maps.length > 0 && (
            <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface text-[13px]">
              {maps.map((m) => (
                <li key={m.name} className="flex items-center justify-between gap-2 py-1 pr-1.5 pl-3.5">
                  <span className="min-w-0 truncate font-mono text-xs">{m.name}</span>
                  <IconButton size="sm" label={`Remove ${m.name}`} onClick={() => setMaps(maps.filter((x) => x !== m))}>
                    <X aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Pane title="Where it really happened" className="min-h-[460px]" actions={<OutputActions text={frames.some((r) => r.source) ? decodedText(rows) : ''} fileName="stack-trace.txt" />}>
          {!input.trim() ? (
            <EmptyState
              icon={<Bug />}
              title="Decode a minified error"
              actions={
                <Button icon={<FlaskConical aria-hidden />} onClick={example}>
                  Try an example
                </Button>
              }
            >
              Paste a stack trace and add its source maps to see the real file, line and code. Maps are read on this device only.
            </EmptyState>
          ) : !frames.length ? (
            <EmptyState icon={<Bug />} title="There are no script positions here">
              Paste the whole error, including the lines that end in numbers such as app.js:1:2345.
            </EmptyState>
          ) : (
            <ol className="divide-y divide-line">
              {rows.map((r, i) => (
                <li key={i} className="px-4 py-2.5 text-[13px]">
                  {!r.frame ? (
                    <p className="font-medium break-words">{r.raw}</p>
                  ) : r.source ? (
                    <>
                      <p className="break-all">
                        <span className="font-semibold">{functionName(r) ?? 'Unnamed function'}</span>{' '}
                        <span className="font-mono text-xs text-fg-muted">
                          {r.source}:{r.line}:{r.column}
                        </span>
                      </p>
                      {r.code.length > 0 && (
                        <pre className="mt-1.5 overflow-x-auto rounded-md border border-line bg-surface-2 py-1.5 font-mono text-xs leading-relaxed">
                          {r.code.map((c) => (
                            <div key={c.line} className={cn('w-max min-w-full px-3', c.line === r.line ? 'bg-warning-soft text-fg' : 'text-fg-muted')}>
                              <span className="mr-3 inline-block w-8 text-right text-fg-subtle select-none">{c.line}</span>
                              {c.text}
                            </div>
                          ))}
                        </pre>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="font-mono text-xs break-all text-fg-muted">{r.raw.trim()}</p>
                      <p className="mt-0.5 text-xs text-fg-subtle">{r.problem}</p>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}
