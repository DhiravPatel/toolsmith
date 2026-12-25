import type { ReactNode } from 'react'
import { AlertCircle, Info } from 'lucide-react'
import { CodeEditor, type EditorLanguage } from './CodeEditor'
import { Pane, Panes } from './Pane'
import { InputActions, OutputActions } from './actions'
import { Notice } from '@/components/ui/misc'
import { formatBytes } from '@/lib/format'

export type Converted = { text: string; notes?: string[]; error?: undefined } | { error: string; text?: undefined; notes?: undefined } | null

interface Side {
  title: string
  label: string
  placeholder: string
  language?: EditorLanguage
}

/** Input editor on the left, result on the right, with errors and notes above. */
export function ConvertPanes({ value, onChange, sample, accept, input, output, result, fileName, sendTo, extra }: {
  value: string
  onChange: (v: string) => void
  sample: string
  accept?: string
  input: Side
  output: Side
  result: Converted
  fileName: string
  sendTo?: string[]
  extra?: ReactNode
}) {
  const text = result?.text ?? ''
  const notes = result?.notes ?? []
  return (
    <>
      {result?.error !== undefined && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {result.error}
        </Notice>
      )}
      {notes.length > 0 && (
        <Notice tone="warning" icon={<Info />}>
          <ul className="space-y-0.5">
            {[...new Set(notes)].map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Panes>
        <Pane title={input.title} meta={value && <span>{formatBytes(new Blob([value]).size)}</span>} actions={<InputActions value={value} onChange={onChange} sample={sample} accept={accept} />}>
          <CodeEditor label={input.label} value={value} onChange={onChange} language={input.language} placeholder={input.placeholder} />
        </Pane>
        <Pane title={output.title} meta={text && <span>{formatBytes(new Blob([text]).size)}</span>} actions={<OutputActions text={text} fileName={fileName} sendTo={sendTo} extra={extra} />}>
          <CodeEditor label={output.label} value={text} readOnly language={output.language} placeholder={output.placeholder} />
        </Pane>
      </Panes>
    </>
  )
}
