import { useMemo, useState } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, OutputActions } from '@/components/tool/actions'
import { Checkbox, Field, Input, Segmented, Slider } from '@/components/ui/Field'
import { Kbd, MOD_KEY, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHotkey } from '@/hooks/useHotkey'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import {
  AMBIGUOUS,
  CHARSETS,
  GUESSES_PER_SECOND,
  buildSets,
  crackSeconds,
  formatDuration,
  generatePassphrase,
  generatePassword,
  passphraseEntropy,
  passwordEntropy,
  strengthOf,
  type PassphraseOptions,
  type PasswordOptions,
  type StrengthLevel,
} from './password'
import { WORDLIST } from './wordlist'

type Mode = 'password' | 'passphrase'

const DEFAULT_PASSWORD: PasswordOptions = { length: 20, upper: true, lower: true, digits: true, symbols: true, customSymbols: '', excludeAmbiguous: false, guarantee: true }
const DEFAULT_PASSPHRASE: PassphraseOptions = { words: 5, separator: '-', capitalize: true, addNumber: false }

const SEPARATORS = [
  { value: '-', label: 'Hyphen' },
  { value: ' ', label: 'Space' },
  { value: '.', label: 'Dot' },
  { value: '_', label: 'Underscore' },
  { value: '', label: 'None' },
]

export default function PasswordGenerator() {
  const [mode, setMode] = useToolState<Mode>('mode', 'password')
  const [pw, setPw] = useToolState<PasswordOptions>('password', DEFAULT_PASSWORD)
  const [pp, setPp] = useToolState<PassphraseOptions>('passphrase', DEFAULT_PASSPHRASE)
  const [count, setCount] = useToolState('count', 5)
  const [nonce, setNonce] = useState(0)

  const updatePw = (patch: Partial<PasswordOptions>) => setPw((o) => ({ ...o, ...patch }))
  const updatePp = (patch: Partial<PassphraseOptions>) => setPp((o) => ({ ...o, ...patch }))
  const n = Math.max(1, Math.min(50, Math.floor(count) || 1))

  const result = useMemo(() => {
    void nonce // regenerate on demand
    try {
      const make = mode === 'password' ? () => generatePassword(pw) : () => generatePassphrase(pp)
      return { ok: true as const, items: Array.from({ length: n }, make) }
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) }
    }
  }, [mode, pw, pp, n, nonce])

  const bits = mode === 'password' ? passwordEntropy(pw) : passphraseEntropy(pp)
  const regenerate = () => setNonce((x) => x + 1)
  useHotkey('mod+enter', regenerate)
  const poolSize = buildSets(pw).reduce((s, x) => s + x.length, 0)

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Mode>
          label="Mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'password', label: 'Password' },
            { value: 'passphrase', label: 'Passphrase' },
          ]}
        />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          How many
          <Input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} className="h-8 w-20" aria-label="Number to generate (1–50)" />
        </label>
        <Button variant="primary" size="sm" icon={<RefreshCw aria-hidden />} onClick={regenerate} title={`Regenerate (${MOD_KEY}+Enter)`}>
          Regenerate
          <Kbd className="ml-1 hidden border-transparent bg-transparent text-inverse-fg/70 sm:inline-flex">{MOD_KEY}↵</Kbd>
        </Button>
      </Toolbar>

      <Panes className="grid-cols-1 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        <Pane title="Options" fill={false} bodyClassName="p-4">
          {mode === 'password' ? (
            <div className="space-y-5">
              <Slider label="Length" value={pw.length} min={4} max={128} onChange={(v) => updatePw({ length: v })} format={(v) => `${v} characters`} />
              <fieldset className="space-y-2.5">
                <legend className="mb-2 text-[13px] font-medium text-fg">Characters</legend>
                <Checkbox label="Uppercase" description={CHARSETS.upper.slice(0, 6) + '…'} checked={pw.upper} onChange={(e) => updatePw({ upper: e.target.checked })} />
                <Checkbox label="Lowercase" description={CHARSETS.lower.slice(0, 6) + '…'} checked={pw.lower} onChange={(e) => updatePw({ lower: e.target.checked })} />
                <Checkbox label="Digits" description="0–9" checked={pw.digits} onChange={(e) => updatePw({ digits: e.target.checked })} />
                <Checkbox label="Symbols" description={pw.customSymbols.trim() || CHARSETS.symbols} checked={pw.symbols} onChange={(e) => updatePw({ symbols: e.target.checked })} />
              </fieldset>
              {pw.symbols && (
                <Field label="Custom symbols" hint="Leave empty to use the default set above.">
                  {(p) => <Input {...p} value={pw.customSymbols} onChange={(e) => updatePw({ customSymbols: e.target.value })} placeholder={CHARSETS.symbols} className="font-mono text-[13px]" spellCheck={false} />}
                </Field>
              )}
              <div className="space-y-2.5">
                <Checkbox label="Exclude ambiguous characters" description={`Skips ${AMBIGUOUS.split('').join(' ')}`} checked={pw.excludeAmbiguous} onChange={(e) => updatePw({ excludeAmbiguous: e.target.checked })} />
                <Checkbox label="At least one from each set" description="Satisfies most password policies." checked={pw.guarantee} onChange={(e) => updatePw({ guarantee: e.target.checked })} />
              </div>
              <p className="text-xs text-fg-subtle">Pool: {poolSize} characters · every character is drawn with crypto.getRandomValues using unbiased rejection sampling.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <Slider label="Words" value={pp.words} min={3} max={12} onChange={(v) => updatePp({ words: v })} format={(v) => `${v} words`} />
              <Segmented label="Separator" showLabel value={SEPARATORS.some((s) => s.value === pp.separator) ? pp.separator : '-'} onChange={(v) => updatePp({ separator: v })} options={SEPARATORS} />
              <div className="space-y-2.5">
                <Checkbox label="Capitalise words" checked={pp.capitalize} onChange={(e) => updatePp({ capitalize: e.target.checked })} />
                <Checkbox label="Add a number" description="Appends 0–99 to one random word." checked={pp.addNumber} onChange={(e) => updatePp({ addNumber: e.target.checked })} />
              </div>
              <p className="text-xs text-fg-subtle">Words are drawn uniformly from a built-in list of {formatNumber(WORDLIST.length)} common English words ({Math.log2(WORDLIST.length).toFixed(1)} bits each).</p>
            </div>
          )}
        </Pane>

        <Pane title={mode === 'password' ? 'Passwords' : 'Passphrases'} actions={result.ok && <OutputActions text={result.items.join('\n')} />} fill={false} bodyClassName="p-4">
          <div className="space-y-4">
            <StrengthMeter bits={bits} />
            {!result.ok ? (
              <Notice tone="danger" icon={<AlertCircle />} title="Cannot generate">
                {result.error}
              </Notice>
            ) : (
              <ul className="space-y-2">
                {result.items.map((item, i) => (
                  <li key={`${nonce}-${i}`} className="group flex items-center gap-2 rounded-xl border border-line bg-surface-2/50 py-1.5 pr-1.5 pl-3 transition-colors hover:border-line-strong">
                    <code className="min-w-0 flex-1 font-mono text-[14px] leading-relaxed break-all text-fg select-all">{item}</code>
                    <CopyButton text={item} size="sm" label={`Copy ${mode} ${i + 1}`} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

const LEVEL_TONE: Record<StrengthLevel, string> = { 0: 'bg-danger', 1: 'bg-danger', 2: 'bg-warning', 3: 'bg-success', 4: 'bg-success' }
const LEVEL_TEXT: Record<StrengthLevel, string> = { 0: 'text-danger', 1: 'text-danger', 2: 'text-warning', 3: 'text-success', 4: 'text-success' }

function StrengthMeter({ bits }: { bits: number }) {
  const s = strengthOf(bits)
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className={cn('text-sm font-semibold', LEVEL_TEXT[s.level])}>{s.label}</p>
        <p className="font-mono text-xs text-fg-muted tabular-nums">≈ {bits.toFixed(1)} bits of entropy</p>
      </div>
      <div className="mt-2 grid grid-cols-5 gap-1" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={s.level} aria-valuetext={s.label}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1.5 rounded-full', i <= s.level ? LEVEL_TONE[s.level] : 'bg-surface-3')} />
        ))}
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        Average time to crack at 10<sup>{Math.log10(GUESSES_PER_SECOND)}</sup> guesses/s (offline, fast hash): <span className="font-medium text-fg">{formatDuration(crackSeconds(bits))}</span>
      </p>
    </div>
  )
}
