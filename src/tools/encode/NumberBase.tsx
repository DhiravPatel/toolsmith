import { useMemo } from 'react'
import { Eraser, FlaskConical } from 'lucide-react'
import { Pane, ToolLayout } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Select } from '@/components/ui/Field'
import { Badge, EmptyState, Stat } from '@/components/ui/misc'
import { IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { cn } from '@/lib/cn'
import { bitLength, charView, formatBigInt, groupDigits, parseBigInt, twosComplement, type Width } from './numberBaseLib'
import { SectionTitle } from './shared'

type FieldId = 'bin' | 'oct' | 'dec' | 'hex' | 'b36' | 'custom'

interface Source {
  field: FieldId
  text: string
}

const FIELDS: { id: FieldId; label: string; base?: number; placeholder: string }[] = [
  { id: 'dec', label: 'Decimal', base: 10, placeholder: 'e.g. 255, -42, 0xff' },
  { id: 'hex', label: 'Hexadecimal', base: 16, placeholder: 'e.g. ff, 0xDEAD_BEEF' },
  { id: 'bin', label: 'Binary', base: 2, placeholder: 'e.g. 1111 0000' },
  { id: 'oct', label: 'Octal', base: 8, placeholder: 'e.g. 755' },
  { id: 'b36', label: 'Base 36', base: 36, placeholder: 'e.g. zz' },
  { id: 'custom', label: 'Custom base', placeholder: 'Digits 0–9, a–z' },
]

const WIDTHS: Width[] = [8, 16, 32, 64]

export default function NumberBase() {
  const [source, setSource] = useToolState<Source>('source', { field: 'dec', text: '' })
  const [customBase, setCustomBase] = useToolState('customBase', 3)
  useHandoff((t) => setSource({ field: 'dec', text: t.trim() }))

  const baseOf = (id: FieldId) => (id === 'custom' ? customBase : FIELDS.find((f) => f.id === id)!.base!)
  const parsed = useMemo(() => (source.text.trim() ? parseBigInt(source.text, source.field === 'custom' ? customBase : FIELDS.find((f) => f.id === source.field)!.base!) : null), [source, customBase])
  const value = parsed?.ok ? parsed.value : null

  const display = (id: FieldId): string => {
    if (id === source.field) return source.text
    if (value === null) return ''
    const base = baseOf(id)
    return base === 16 ? formatBigInt(value, 16).toUpperCase() : formatBigInt(value, base)
  }

  return (
    <ToolLayout>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Pane
          title="Values"
          fill={false}
          meta={<span className="hidden sm:inline">Type in any field — the rest update live.</span>}
          actions={
            <>
              <IconButton size="sm" label="Load sample" onClick={() => setSource({ field: 'dec', text: '3735928559' })}>
                <FlaskConical aria-hidden />
              </IconButton>
              <IconButton size="sm" label="Clear" onClick={() => setSource({ field: source.field, text: '' })} disabled={!source.text}>
                <Eraser aria-hidden />
              </IconButton>
            </>
          }
        >
          <div className="space-y-3 p-3.5">
            {FIELDS.map((f) => {
              const err = f.id === source.field && parsed && !parsed.ok ? parsed.error : null
              const text = display(f.id)
              const inputId = `nb-${f.id}`
              return (
                <div key={f.id} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label htmlFor={inputId} className="text-[13px] font-medium text-fg">
                      {f.label}
                    </label>
                    {f.base && <span className="text-xs text-fg-subtle">base {f.base}</span>}
                    {f.id === 'custom' && (
                      <Select aria-label="Custom base" value={customBase} onChange={(e) => setCustomBase(Number(e.target.value))} className="h-7 w-auto py-0 pr-7 pl-2 text-xs">
                        {Array.from({ length: 35 }, (_, i) => i + 2).map((b) => (
                          <option key={b} value={b}>
                            base {b}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      id={inputId}
                      value={text}
                      onChange={(e) => setSource({ field: f.id, text: e.target.value })}
                      placeholder={f.placeholder}
                      spellCheck={false}
                      autoComplete="off"
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${inputId}-err` : undefined}
                      className={cn(
                        'block h-9 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 font-mono text-sm text-fg shadow-sm placeholder:font-sans placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none aria-invalid:border-danger',
                        f.id === source.field && 'border-accent/60',
                      )}
                    />
                    <CopyButton text={text} disabled={!text || Boolean(err)} label={`Copy ${f.label.toLowerCase()}`} />
                  </div>
                  {err && (
                    <p id={`${inputId}-err`} role="alert" className="text-xs font-medium text-danger">
                      {err}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </Pane>
        <Pane title="Details" fill={false}>
          {value === null ? (
            <EmptyState title="Enter a number">Binary, octal, decimal, hex or any base up to 36. Arbitrarily large integers and negatives work; prefixes (0x, 0b, 0o), spaces and underscores are accepted.</EmptyState>
          ) : (
            <Details value={value} />
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

const GROUP_LIMIT = 4096

function Details({ value }: { value: bigint }) {
  const bits = bitLength(value)
  const bin = formatBigInt(value, 2)
  const hex = formatBigInt(value, 16).toUpperCase()
  const chars = charView(value)
  return (
    <div className="pb-3">
      <div className="grid grid-cols-2 gap-2 p-3.5 sm:grid-cols-3">
        <Stat label="Bit length" value={bits.toLocaleString()} />
        <Stat label="Bytes" value={Math.ceil(bits / 8).toLocaleString()} />
        <Stat label="Sign" value={value < 0n ? 'Negative' : value === 0n ? 'Zero' : 'Positive'} className="col-span-2 sm:col-span-1" />
      </div>

      <SectionTitle>Grouped</SectionTitle>
      <div className="space-y-2 px-3.5">
        <Grouped label="Binary (nibbles)" text={bin.length > GROUP_LIMIT ? null : groupDigits(bin, 4)} />
        <Grouped label="Hex (bytes)" text={hex.length > GROUP_LIMIT ? null : groupDigits(hex, 2)} />
      </div>

      <SectionTitle>Two's complement</SectionTitle>
      <div className="mx-3.5 overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[11px] tracking-wide text-fg-subtle uppercase">
              <th className="px-3 py-1.5 font-medium">Width</th>
              <th className="px-3 py-1.5 font-medium">Hex</th>
              <th className="px-3 py-1.5 font-medium">Signed</th>
              <th className="px-3 py-1.5 font-medium">Unsigned</th>
            </tr>
          </thead>
          <tbody>
            {WIDTHS.map((w) => {
              const t = twosComplement(value, w)
              return (
                <tr key={w} className="border-b border-line align-top last:border-b-0">
                  <td className="px-3 py-1.5 font-medium whitespace-nowrap text-fg">{w}-bit</td>
                  {t.fits ? (
                    <>
                      <td className="px-3 py-1.5 font-mono whitespace-nowrap text-fg" title={t.binary}>
                        {t.hex}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-fg-muted">{t.signed!.toString()}</td>
                      <td className="px-3 py-1.5 font-mono text-fg-muted">{t.unsigned!.toString()}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="px-3 py-1.5 text-fg-subtle">
                      Doesn't fit in {w} bits
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {(() => {
        const t = WIDTHS.map((w) => twosComplement(value, w)).find((x) => x.fits)
        return t ? (
          <div className="mx-3.5 mt-2 rounded-lg bg-surface-2 px-3 py-2">
            <div className="text-[11px] font-medium text-fg-subtle">{t.width}-bit binary</div>
            <div className="mt-0.5 font-mono text-[13px] break-all text-fg">{t.binary}</div>
          </div>
        ) : null
      })()}

      {(chars.codePoint || chars.utf8) && (
        <>
          <SectionTitle>As characters</SectionTitle>
          <dl className="mx-3.5 rounded-lg border border-line">
            {chars.codePoint && (
              <div className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
                <dt className="w-28 shrink-0 text-xs font-medium text-fg-subtle">Code point</dt>
                <dd className="flex min-w-0 items-center gap-2">
                  <span className="text-lg text-fg">{chars.codePoint.char}</span>
                  <Badge tone="neutral" className="font-mono">
                    {chars.codePoint.label}
                  </Badge>
                </dd>
              </div>
            )}
            {chars.utf8 && (
              <div className="flex items-center gap-3 px-3 py-2">
                <dt className="w-28 shrink-0 text-xs font-medium text-fg-subtle">UTF-8 bytes</dt>
                <dd className="min-w-0 font-mono text-[13px] break-all text-fg">“{chars.utf8}”</dd>
              </div>
            )}
          </dl>
        </>
      )}
    </div>
  )
}

function Grouped({ label, text }: { label: string; text: string | null }) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-medium text-fg-subtle">{label}</span>
        {text && (
          <span className="ml-auto">
            <CopyButton text={text} size="xs" label={`Copy ${label.toLowerCase()}`} />
          </span>
        )}
      </div>
      <div className="font-mono text-[13px] break-all text-fg">{text ?? <span className="font-sans text-fg-subtle">Too long to group — copy it from the field.</span>}</div>
    </div>
  )
}
