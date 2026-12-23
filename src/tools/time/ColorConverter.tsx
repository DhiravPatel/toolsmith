import { useMemo } from 'react'
import { AlertCircle, AlertTriangle, Palette } from 'lucide-react'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, DownloadButton, InputActions } from '@/components/tool/actions'
import { Field, Input, Segmented, Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { cn } from '@/lib/cn'
import { Section, ValueList } from './shared'
import { SwatchButton } from './ColorSwatch'
import { CHECKER } from './swatchUtil'
import { allFormats, closestNamed, closestTailwind, exportPalette, harmonies, hex, isInSrgb, num, parseColor, shadeScale, type PaletteFormat } from './colorlib'

const EXAMPLES = ['#3b82f6', 'rebeccapurple', 'oklch(0.7 0.15 160)', 'hsl(24 95% 53% / 0.6)', 'lab(60% 40 -30)']

export default function ColorConverter() {
  const [input, setInput] = useToolState('input', '#3b82f6')
  const [paletteName, setPaletteName] = useToolState('paletteName', 'brand')
  const [exportFormat, setExportFormat] = useToolState<PaletteFormat>('exportFormat', 'tailwind')
  const [useOklch, setUseOklch] = useToolState('exportOklch', true)
  useHandoff((t) => setInput(t.trim()))

  const debounced = useDebounced(input, 40)
  const color = useMemo(() => parseColor(debounced), [debounced])
  const data = useMemo(() => {
    if (!color) return null
    return {
      hex: hex(color),
      css: allFormats(color).find((f) => f.id === 'oklch')!.value,
      alpha: color.alpha ?? 1,
      inGamut: isInSrgb(color),
      formats: allFormats(color),
      named: closestNamed(color),
      tailwind: closestTailwind(color),
      scale: shadeScale(color),
      harmonies: harmonies(color),
    }
  }, [color])
  const exported = data ? exportPalette(paletteName, data.scale, exportFormat, useOklch) : ''
  const load = (h: string) => setInput(h)

  return (
    <ToolLayout>
      <Toolbar className="items-end">
        <Field label="Colour" className="min-w-0 flex-1 basis-72" hint="HEX (3/4/6/8), rgb(), hsl(), hwb(), lab(), lch(), oklab(), oklch() or a named colour.">
          {(p) => (
            <div className="flex items-center gap-1.5">
              <label className={cn('relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-line-strong', CHECKER)} title="Pick a colour">
                <span className="absolute inset-0" style={{ background: data ? data.css : 'transparent' }} />
                <input type="color" aria-label="Colour picker" value={data?.hex ?? '#000000'} onChange={(e) => setInput(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
              </label>
              <Input {...p} aria-invalid={(!color && !!input.trim()) || undefined} value={input} onChange={(e) => setInput(e.target.value)} placeholder="#3b82f6" className="h-11 font-mono text-[15px]" spellCheck={false} autoComplete="off" />
              <InputActions value={input} onChange={(v) => setInput(v.trim())} sample="oklch(0.65 0.2 25)" />
            </div>
          )}
        </Field>
      </Toolbar>

      {!color && input.trim() && (
        <Notice tone="danger" icon={<AlertCircle />} title="Not a colour this tool understands">
          Try formats like <code className="font-mono">#ff6600</code>, <code className="font-mono">rgb(255 102 0)</code>, <code className="font-mono">oklch(0.7 0.19 45)</code> or <code className="font-mono">tomato</code>.
        </Notice>
      )}

      {!data ? (
        <Section title="Colour">
          <EmptyState icon={<Palette />} title="Enter a colour to convert">
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => setInput(ex)} className="rounded-md bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-muted ring-1 ring-line ring-inset hover:text-fg">
                  {ex}
                </button>
              ))}
            </div>
          </EmptyState>
        </Section>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            <Section title="Preview" meta={!data.inGamut && <Badge tone="warning"><AlertTriangle className="size-3" aria-hidden />Outside sRGB — HEX/RGB are gamut-mapped</Badge>}>
              <div className={cn('relative h-36', CHECKER)}>
                <div className="absolute inset-0 flex items-end justify-between gap-2 p-3" style={{ background: data.css }}>
                  <span className="rounded-md bg-surface/90 px-2 py-1 font-mono text-xs text-fg shadow-sm">{data.hex}</span>
                  {data.alpha < 1 && <span className="rounded-md bg-surface/90 px-2 py-1 font-mono text-xs text-fg shadow-sm">alpha {num(data.alpha * 100, 1)}%</span>}
                </div>
              </div>
              <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
                <ClosestMatch title="Closest CSS named colour" name={data.named.name} hex={data.named.hex} distance={data.named.distance} onPick={load} />
                <ClosestMatch title="Closest Tailwind v4 colour" name={data.tailwind.name} hex={data.tailwind.hex} distance={data.tailwind.distance} onPick={load} />
              </div>
            </Section>
            <Section title="Formats" actions={<CopyButton text={() => data.formats.map((f) => `${f.label}: ${f.value}`).join('\n')} label="Copy all formats" />}>
              <ValueList rows={data.formats.map((f) => ({ ...f, mono: true }))} labelWidth="sm:w-28" />
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <Section title="Shades & tints" meta={<span>OKLCH, 50–950 — click to load</span>}>
              <div className="grid grid-cols-6 gap-1.5 p-3.5 sm:grid-cols-11">
                {data.scale.map((s) => (
                  <SwatchButton key={s.label} hex={s.hex} label={s.label} sub={s.hex.slice(1)} onPick={load} active={s.base} className="h-16" />
                ))}
              </div>
            </Section>
            <Section title="Harmonies" meta={<span>Hue rotations in OKLCH</span>}>
              <div className="divide-y divide-line">
                {data.harmonies.map((h) => (
                  <div key={h.id} className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center">
                    <span className="w-40 shrink-0 text-xs font-medium text-fg-muted">{h.label}</span>
                    <div className="flex flex-1 gap-1.5">
                      {h.swatches.map((s, i) => (
                        <SwatchButton key={i} hex={s.hex} sub={s.hex} label={s.label} onPick={load} className="h-12 flex-1" />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
            <Section
              title="Export palette"
              actions={
                <>
                  <DownloadButton text={exported} fileName={`${paletteName || 'palette'}.${exportFormat === 'json' ? 'json' : 'css'}`} />
                  <CopyButton text={exported} label="Copy palette" />
                </>
              }
            >
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5">
                <Input aria-label="Palette name" value={paletteName} onChange={(e) => setPaletteName(e.target.value)} className="h-8 w-36 font-mono text-[13px]" placeholder="brand" />
                <Segmented<PaletteFormat>
                  label="Export format"
                  value={exportFormat}
                  onChange={setExportFormat}
                  options={[
                    { value: 'tailwind', label: 'Tailwind @theme' },
                    { value: 'css', label: 'CSS variables' },
                    { value: 'json', label: 'JSON' },
                  ]}
                />
                <Switch label="OKLCH values" checked={useOklch} onCheckedChange={setUseOklch} className="ml-auto gap-2" />
              </div>
              <pre className="max-h-72 overflow-auto px-3.5 py-3 font-mono text-[12px] leading-relaxed text-fg">{exported}</pre>
            </Section>
          </div>
        </div>
      )}
    </ToolLayout>
  )
}

function ClosestMatch({ title, name, hex: h, distance, onPick }: { title: string; name: string; hex: string; distance: number; onPick: (h: string) => void }) {
  const exact = distance < 0.5
  return (
    <div className="flex items-center gap-3 bg-surface px-3.5 py-2.5">
      <SwatchButton hex={h} onPick={onPick} className="size-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{title}</div>
        <div className="flex items-center gap-2">
          <span className="truncate font-mono text-[13px] font-semibold text-fg">{name}</span>
          <span className="text-[11px] text-fg-subtle">{exact ? 'exact' : `ΔE ${num(distance, 1)}`}</span>
        </div>
      </div>
      <CopyButton text={name} size="xs" label={`Copy ${name}`} />
    </div>
  )
}
