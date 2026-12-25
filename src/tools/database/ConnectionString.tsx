import { useState } from 'react'
import { AlertCircle, Eye, EyeOff, FlaskConical, Info } from 'lucide-react'
import { Pane, ToolLayout } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Button, IconButton } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage } from '@/lib/format'
import { connectionOutputs, emptyConnection, ENGINES, parseConnection, type Connection, type Engine } from './connection'

const SAMPLE = 'postgresql://app_user:s3cr3t%40home@db.example.com:5432/shop?sslmode=require'
const HIDDEN = 'HIDDENPASSWORD'

export default function ConnectionString() {
  // Holds a password, so it is never saved or shared.
  const [text, setText] = useState('')
  const [c, setC] = useState<Connection>(emptyConnection)
  const [notes, setNotes] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const read = (v: string) => {
    setText(v)
    setError(null)
    setNotes([])
    if (!v.trim()) return
    try {
      const r = parseConnection(v)
      setC(r.connection)
      setNotes(r.notes)
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  useHandoff(read)
  const set = (p: Partial<Connection>) => {
    setC({ ...c, ...p })
    setText('')
    setNotes([])
    setError(null)
  }
  const real = connectionOutputs(c)
  const shown = show || !c.password ? real : connectionOutputs({ ...c, password: HIDDEN }).map((o) => ({ ...o, text: o.text.replaceAll(HIDDEN, '••••••') }))
  const std = ENGINES.find((x) => x.value === c.engine)!
  const options = Object.entries(c.options)

  return (
    <ToolLayout>
      <Field
        label="Connection string"
        hint="A URL, a JDBC or .NET string, or key=value pairs. You can also fill in the boxes below."
        error={error}
        aside={
          <Button size="xs" variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => read(SAMPLE)}>
            Load sample
          </Button>
        }
      >
        {(p) => <Input {...p} value={text} onChange={(e) => read(e.target.value)} placeholder="postgresql://user:password@host:5432/database" className="h-11 font-mono" spellCheck={false} autoComplete="off" />}
      </Field>
      {notes.map((n) => (
        <Notice key={n} tone="warning" icon={<Info />}>
          {n}
        </Notice>
      ))}
      <div className="grid gap-3 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        <Pane title="Details" fill={false} bodyClassName="space-y-3.5 p-4">
          <Field label="Database type">
            {(p) => (
              <Select {...p} value={c.engine} onChange={(e) => set({ engine: e.target.value as Engine, port: '', options: {}, variant: '' })}>
                {ENGINES.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
            <Field label="Host">{(p) => <Input {...p} value={c.host} onChange={(e) => set({ host: e.target.value.trim() })} className="font-mono" spellCheck={false} />}</Field>
            <Field label="Port">{(p) => <Input {...p} inputMode="numeric" value={c.port} placeholder={std.port} disabled={c.variant === 'srv'} onChange={(e) => set({ port: e.target.value.replace(/\D/g, '') })} className="font-mono" />}</Field>
          </div>
          <Field label="User">{(p) => <Input {...p} value={c.user} onChange={(e) => set({ user: e.target.value })} className="font-mono" spellCheck={false} autoComplete="off" />}</Field>
          <Field label="Password">
            {(p) => (
              <div className="flex gap-1.5">
                <Input {...p} type={show ? 'text' : 'password'} value={c.password} onChange={(e) => set({ password: e.target.value })} className="font-mono" autoComplete="off" />
                <IconButton label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                  {show ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </IconButton>
              </div>
            )}
          </Field>
          <Field label={c.engine === 'redis' ? 'Database number' : 'Database name'}>{(p) => <Input {...p} value={c.database} onChange={(e) => set({ database: e.target.value })} className="font-mono" spellCheck={false} />}</Field>
          {options.length > 0 && (
            <div className="text-[13px]">
              <p className="font-medium">Other settings</p>
              <ul className="mt-1 font-mono text-xs break-all text-fg-muted">
                {options.map(([k, v]) => (
                  <li key={k}>
                    {k}={v}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Pane>
        <Pane title="Ready to use" meta={!show && c.password && <span className="flex items-center gap-1"><AlertCircle className="size-3.5" aria-hidden /> Copying includes the real password</span>} fill={false}>
          <dl className="divide-y divide-line">
            {shown.map((o, i) => (
              <div key={o.label} className="px-4 py-2.5">
                <dt className="flex items-center justify-between gap-2 text-[13px] font-medium">
                  {o.label}
                  <CopyButton text={real[i].text} label={`Copy ${o.label}`} size="xs" />
                </dt>
                <dd className="mt-0.5 font-mono text-[13px] break-all whitespace-pre-wrap text-fg-muted">{o.text}</dd>
              </div>
            ))}
          </dl>
        </Pane>
      </div>
    </ToolLayout>
  )
}
