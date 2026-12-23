import { useMemo } from 'react'
import { AlertCircle, ArrowLeftRight, Check, Eye, Sparkles, X } from 'lucide-react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Field, Input, Segmented } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { cn } from '@/lib/cn'
import { Section } from './shared'
import { CHECKER } from './swatchUtil'
import { hex, num, parseColor } from './colorlib'
import { apcaContrast, apcaInterpretation, composite, formatRatio, rgbHex, simulate, suggestPassing, wcagChecks, wcagRatio, type Deficiency } from './contrastlib'

const CVD_OPTIONS: { value: Deficiency; label: string; title: string }[] = [
  { value: 'none', label: 'Normal', title: 'Typical colour vision' },
  { value: 'protanopia', label: 'Protanopia', title: 'No red cones (~1% of men)' },
  { value: 'deuteranopia', label: 'Deuteranopia', title: 'No green cones (~1% of men)' },
  { value: 'tritanopia', label: 'Tritanopia', title: 'No blue cones (rare)' },
  { value: 'achromatopsia', label: 'Achromatopsia', title: 'No colour vision (monochromacy)' },
]

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const color = parseColor(value)
  return (
    <Field label={label} error={!color && value.trim() ? 'Not a valid colour' : null} className="min-w-0 flex-1 basis-56">
      {(p) => (
        <div className="flex items-center gap-1.5">
          <label className={cn('relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-line-strong', CHECKER)} title={`Pick ${label.toLowerCase()}`}>
            <span className="absolute inset-0" style={{ background: color ? hex(color) : 'transparent', opacity: color?.alpha ?? 1 }} />
            <input type="color" aria-label={`${label} picker`} value={color ? hex(color) : '#000000'} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>
          <Input {...p} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" />
        </div>
      )}
    </Field>
  )
}

function PassBadge({ pass }: { pass: boolean }) {
  return pass ? (
    <Badge tone="success">
      <Check className="size-3" aria-hidden /> Pass
    </Badge>
  ) : (
    <Badge tone="danger">
      <X className="size-3" aria-hidden /> Fail
    </Badge>
  )
}

export default function ContrastChecker() {
  const [fg, setFg] = useToolState('fg', '#6b7280')
  const [bg, setBg] = useToolState('bg', '#ffffff')
  const [cvd, setCvd] = useToolState<Deficiency>('cvd', 'none')
  useHandoff((t) => {
    const parts = t.split(/[\n;]|,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean)
    if (parts[0]) setFg(parts[0])
    if (parts[1]) setBg(parts[1])
  })

  const dFg = useDebounced(fg, 40)
  const dBg = useDebounced(bg, 40)
  const result = useMemo(() => {
    const f = parseColor(dFg)
    const b = parseColor(dBg)
    if (!f || !b) return null
    const c = composite(f, b)
    const ratio = wcagRatio(c.fg, c.bg)
    const simFg = simulate(c.fg, cvd)
    const simBg = simulate(c.bg, cvd)
    return {
      f,
      b,
      checks: wcagChecks(ratio),
      lc: apcaContrast(c.fg, c.bg),
      fgHex: rgbHex(c.fg),
      bgHex: rgbHex(c.bg),
      simFg: rgbHex(simFg),
      simBg: rgbHex(simBg),
      simRatio: wcagRatio(simFg, simBg),
      aa: suggestPassing(f, b, 4.5),
      aaa: suggestPassing(f, b, 7),
      translucent: (f.alpha ?? 1) < 1 || (b.alpha ?? 1) < 1,
    }
  }, [dFg, dBg, cvd])

  const swap = () => {
    setFg(bg)
    setBg(fg)
  }

  return (
    <ToolLayout>
      <Toolbar className="items-end">
        <ColorField label="Text colour" value={fg} onChange={setFg} />
        <IconButton label="Swap colours" onClick={swap} className="mb-0.5">
          <ArrowLeftRight aria-hidden />
        </IconButton>
        <ColorField label="Background" value={bg} onChange={setBg} />
      </Toolbar>

      {!result && (
        <Notice tone="danger" icon={<AlertCircle />}>
          Enter two valid colours — any CSS format works (#hex, rgb(), hsl(), oklch(), named colours).
        </Notice>
      )}

      {result && (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            <Section title="WCAG 2.2" actions={<CopyButton text={`${result.fgHex} on ${result.bgHex}: ${formatRatio(result.checks.ratio)} (APCA Lc ${num(result.lc, 1)})`} label="Copy result" />}>
              <div className="flex items-end justify-between gap-3 px-3.5 pt-4 pb-3">
                <div>
                  <div className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">Contrast ratio</div>
                  <div className="font-mono text-4xl font-semibold text-fg tabular-nums">{formatRatio(result.checks.ratio)}</div>
                </div>
                <Badge tone={result.checks.normalAAA ? 'success' : result.checks.normalAA ? 'success' : result.checks.largeAA ? 'warning' : 'danger'} className="mb-1.5 text-xs">
                  {result.checks.normalAAA ? 'AAA' : result.checks.normalAA ? 'AA' : result.checks.largeAA ? 'AA large only' : 'Fails AA'}
                </Badge>
              </div>
              {result.translucent && <p className="px-3.5 pb-2 text-xs text-fg-subtle">Translucent colours are composited (text over background, background over white) before measuring.</p>}
              <table className="w-full text-left text-[13px]">
                <thead className="bg-surface-2 text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-3.5 py-2 font-medium">Use</th>
                    <th scope="col" className="px-3 py-2 font-medium">AA</th>
                    <th scope="col" className="px-3 py-2 font-medium">AAA</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-line">
                    <td className="px-3.5 py-2 text-fg">Normal text <span className="text-xs text-fg-subtle">(4.5 / 7)</span></td>
                    <td className="px-3 py-2"><PassBadge pass={result.checks.normalAA} /></td>
                    <td className="px-3 py-2"><PassBadge pass={result.checks.normalAAA} /></td>
                  </tr>
                  <tr className="border-t border-line">
                    <td className="px-3.5 py-2 text-fg">Large text <span className="text-xs text-fg-subtle">(3 / 4.5 — 24px, or 18.66px bold)</span></td>
                    <td className="px-3 py-2"><PassBadge pass={result.checks.largeAA} /></td>
                    <td className="px-3 py-2"><PassBadge pass={result.checks.largeAAA} /></td>
                  </tr>
                  <tr className="border-t border-line">
                    <td className="px-3.5 py-2 text-fg">UI components &amp; graphics <span className="text-xs text-fg-subtle">(3)</span></td>
                    <td className="px-3 py-2"><PassBadge pass={result.checks.uiAA} /></td>
                    <td className="px-3 py-2 text-xs text-fg-subtle">n/a</td>
                  </tr>
                </tbody>
              </table>
            </Section>

            <ApcaCard lc={result.lc} />

            <Section title="Suggest a passing text colour" meta={<span className="hidden sm:inline">Adjusts OKLCH lightness only</span>}>
              <div className="space-y-2 p-3.5">
                {(
                  [
                    ['AA', result.aa, 4.5],
                    ['AAA', result.aaa, 7],
                  ] as const
                ).map(([level, s, target]) => (
                  <div key={level} className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line ring-inset">
                    <span className="w-10 text-xs font-semibold text-fg-muted">{level}</span>
                    {s ? (
                      <>
                        <span className="size-6 shrink-0 rounded-md ring-1 ring-black/10 dark:ring-white/10" style={{ background: s.hex }} aria-hidden />
                        <span className="font-mono text-[13px] text-fg">{s.hex}</span>
                        <span className="text-xs text-fg-subtle">{formatRatio(s.ratio)}</span>
                        <div className="ml-auto flex items-center gap-1">
                          <CopyButton text={s.hex} size="xs" label={`Copy ${level} colour`} />
                          <Button size="xs" variant="secondary" icon={<Sparkles aria-hidden />} onClick={() => setFg(s.hex)} disabled={s.hex === result.fgHex}>
                            {s.hex === result.fgHex ? 'Already passes' : 'Apply'}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-fg-muted">No lightness of this hue reaches {target}:1 on this background — change the background instead.</span>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <Section
              title="Preview"
              meta={cvd !== 'none' && <span>Simulated ratio {formatRatio(result.simRatio)}</span>}
              actions={<Eye className="mr-2 size-4 text-fg-subtle" aria-hidden />}
              bodyClassName="flex flex-col"
            >
              <div className="border-b border-line px-3.5 py-2.5">
                <Segmented<Deficiency> label="Colour-vision simulation" value={cvd} onChange={setCvd} options={CVD_OPTIONS} />
              </div>
              <div className="flex-1 space-y-4 p-6 sm:p-8" style={{ background: result.simBg, color: result.simFg }}>
                <p className="text-[32px] leading-tight font-bold">The quick brown fox</p>
                <p className="text-2xl leading-snug">Large text at 24px regular</p>
                <p className="text-[18.66px] leading-snug font-bold">Large text at 18.66px bold</p>
                <p className="max-w-prose text-base leading-relaxed">
                  Body text at 16px. Good contrast keeps long passages readable in bright sunlight, on dim screens and for people with low vision.
                </p>
                <p className="text-sm">Small text at 14px — captions, helper text and labels.</p>
                <p className="text-xs">Fine print at 12px is the hardest to read.</p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <span className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-semibold" style={{ background: result.simFg, color: result.simBg }}>
                    Filled button
                  </span>
                  <span className="inline-flex h-9 items-center rounded-lg border-2 px-4 text-sm font-medium" style={{ borderColor: result.simFg }}>
                    Outline button
                  </span>
                  <span className="inline-flex h-9 w-40 items-center rounded-lg border-2 px-3 text-sm opacity-90" style={{ borderColor: result.simFg }}>
                    Input field
                  </span>
                  <Check className="size-6" strokeWidth={2.5} aria-hidden />
                </div>
              </div>
            </Section>
          </div>
        </div>
      )}
    </ToolLayout>
  )
}

function ApcaCard({ lc }: { lc: number }) {
  const info = apcaInterpretation(lc)
  const polarity = lc > 0 ? 'Dark text on light background' : lc < 0 ? 'Light text on dark background' : 'No perceptible contrast'
  return (
    <Section title="APCA" meta={<span>0.0.98G-4g (WCAG 3 draft)</span>}>
      <div className="flex flex-wrap items-center gap-4 px-3.5 py-3">
        <div>
          <div className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">Lightness contrast</div>
          <div className="font-mono text-3xl font-semibold text-fg tabular-nums">Lc {num(lc, 1)}</div>
          <div className="text-xs text-fg-subtle">{polarity}</div>
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <Badge tone={info.tone}>{info.level}</Badge>
          <p className="mt-1 text-[13px] text-fg-muted">{info.text}</p>
        </div>
      </div>
    </Section>
  )
}
