import { useState } from 'react'
import { Terminal } from 'lucide-react'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Field, Input } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { cn } from '@/lib/cn'
import { PERMS, PRESETS, SPECIAL_BIT, WHO, bitFor, describe, has, parseOctal, parseSymbolic, shellQuote, toOctal, toSymbolic, toSymbolicCommand, toggle, type Special } from './chmod'

const WHO_LABEL = { owner: 'Owner (u)', group: 'Group (g)', others: 'Others (o)' } as const
const PERM_LABEL = { read: 'Read', write: 'Write', execute: 'Execute' } as const
const SPECIALS: { key: Special; label: string; hint: string }[] = [
  { key: 'setuid', label: 'Setuid', hint: 'Run as the file owner (4000)' },
  { key: 'setgid', label: 'Setgid', hint: 'Run as group / inherit dir group (2000)' },
  { key: 'sticky', label: 'Sticky', hint: 'Only owners delete in dir (1000)' },
]

export default function ChmodCalculator() {
  const [mode, setMode] = useToolState('mode', 0o755)
  const [fileName, setFileName] = useToolState('file', 'file')
  const target = shellQuote(fileName.trim() || 'file')
  const octal = toOctal(mode)
  const commands = [
    { label: 'Octal', cmd: `chmod ${octal} ${target}` },
    { label: 'Symbolic', cmd: `chmod ${toSymbolicCommand(mode)} ${target}` },
  ]

  return (
    <ToolLayout>
      <Panes className="grid-cols-1">
        <Pane title="Permissions" meta={<span className="font-mono">{toSymbolic(mode)}</span>} fill={false} bodyClassName="p-4">
          <div className="space-y-5">
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-[13px]">
                <caption className="sr-only">Read, write and execute permissions for owner, group and others</caption>
                <thead className="bg-surface-2 text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      Who
                    </th>
                    {PERMS.map((p) => (
                      <th key={p} scope="col" className="px-3 py-2 text-center font-medium">
                        {PERM_LABEL[p]}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-center font-medium">
                      Value
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {WHO.map((who) => (
                    <tr key={who}>
                      <th scope="row" className="px-3 py-2.5 text-left font-medium text-fg">
                        {WHO_LABEL[who]}
                      </th>
                      {PERMS.map((p) => {
                        const bit = bitFor(who, p)
                        return (
                          <td key={p} className="px-3 py-2.5 text-center">
                            <input type="checkbox" checked={has(mode, bit)} onChange={(e) => setMode(toggle(mode, bit, e.target.checked))} aria-label={`${WHO_LABEL[who]} ${PERM_LABEL[p].toLowerCase()}`} className="size-4 cursor-pointer accent-[var(--accent)]" />
                          </td>
                        )
                      })}
                      <td className="px-3 py-2.5 text-center font-mono text-fg-muted">{(mode >> (who === 'owner' ? 6 : who === 'group' ? 3 : 0)) & 7}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-fg">Special bits</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {SPECIALS.map((s) => {
                  const on = has(mode, SPECIAL_BIT[s.key])
                  return (
                    <label key={s.key} className={cn('flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 transition-colors', on ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong')}>
                      <input type="checkbox" checked={on} onChange={(e) => setMode(toggle(mode, SPECIAL_BIT[s.key], e.target.checked))} className="mt-0.5 size-4 cursor-pointer accent-[var(--accent)]" />
                      <span>
                        <span className="block text-[13px] font-medium text-fg">{s.label}</span>
                        <span className="block text-[11px] text-fg-subtle">{s.hint}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div>
              <p className="mb-2 text-[13px] font-medium text-fg">Common presets</p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <Button key={p.label} size="sm" variant={mode === p.mode ? 'primary' : 'secondary'} onClick={() => setMode(p.mode)} title={p.hint} aria-pressed={mode === p.mode}>
                    <span className="font-mono">{p.label}</span>
                  </Button>
                ))}
              </div>
              <p className="mt-2 text-xs text-fg-subtle">{PRESETS.find((p) => p.mode === mode)?.hint ?? 'Hover a preset to see what it is for.'}</p>
            </div>
          </div>
        </Pane>

        <Pane title="Notation" fill={false} bodyClassName="p-4">
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <SyncedInput label="Octal" hint="3 or 4 digits, e.g. 755 or 4755" value={octal} parse={parseOctal} onValid={setMode} error="Use 3–4 octal digits (0–7)." maxLength={5} />
              <SyncedInput label="Symbolic" hint="e.g. rwxr-xr-x, rwsr-xr-t or ls -l output" value={toSymbolic(mode)} parse={parseSymbolic} onValid={setMode} error="Use 9 characters of r/w/x/- (s/S for owner & group, t/T for others)." maxLength={10} />
            </div>

            <Field label="File name" hint="Used in the commands below.">
              {(p) => <Input {...p} value={fileName} onChange={(e) => setFileName(e.target.value)} className="font-mono text-[13px]" spellCheck={false} />}
            </Field>

            <div className="space-y-2">
              {commands.map((c) => (
                <div key={c.label} className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 py-1.5 pr-1.5 pl-3">
                  <Terminal className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <code className="min-w-0 flex-1 font-mono text-[13px] break-all text-fg">
                    <span className="text-fg-subtle select-none">$ </span>
                    {c.cmd}
                  </code>
                  <span className="hidden text-[11px] text-fg-subtle sm:inline">{c.label}</span>
                  <CopyButton text={c.cmd} size="sm" label={`Copy ${c.label.toLowerCase()} command`} />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Readout label="Octal" value={toOctal(mode, true)} />
              <Readout label="Symbolic" value={toSymbolic(mode)} />
              <Readout label="Decimal" value={String(mode)} />
            </div>

            <p className="rounded-xl bg-surface-2 px-3.5 py-3 text-[13px] leading-relaxed text-fg-muted">{describe(mode)}</p>
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line px-3 py-2">
      <div className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{label}</div>
      <div className="mt-0.5 truncate font-mono text-sm font-semibold text-fg">{value}</div>
    </div>
  )
}

/** Text input that edits a shared value: shows a draft while typing, commits when it parses. */
function SyncedInput({ label, hint, value, parse, onValid, error, maxLength }: { label: string; hint: string; value: string; parse: (s: string) => number | null; onValid: (n: number) => void; error: string; maxLength: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? value
  const invalid = draft !== null && parse(draft) === null
  return (
    <Field label={label} hint={hint} error={invalid ? error : null} aside={<CopyButton text={value} size="xs" label={`Copy ${label.toLowerCase()}`} />}>
      {(p) => (
        <Input
          {...p}
          value={shown}
          maxLength={maxLength}
          onChange={(e) => {
            const v = e.target.value
            setDraft(v)
            const n = parse(v)
            if (n !== null) onValid(n)
          }}
          onBlur={() => setDraft(null)}
          className="font-mono text-base tracking-wider"
          spellCheck={false}
          autoComplete="off"
        />
      )}
    </Field>
  )
}
