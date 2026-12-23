import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, RefreshCw, ScanSearch } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton, OutputActions } from '@/components/tool/actions'
import { Field, Input, Segmented, Select, Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Kbd, MOD_KEY, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useHotkey } from '@/hooks/useHotkey'
import { formatNumber } from '@/lib/format'
import { NANOID_ALPHABETS, formatIds, generateIds, inspectId, nanoidBits, type IdInfo, type IdKind, type Layout, type NanoAlphabet, type Quote } from './ids'

const KINDS: { value: IdKind; label: string; title: string }[] = [
  { value: 'uuid4', label: 'UUID v4', title: 'Random UUID (122 random bits)' },
  { value: 'uuid7', label: 'UUID v7', title: 'Time-ordered UUID with a millisecond timestamp' },
  { value: 'ulid', label: 'ULID', title: 'Sortable 26-character Crockford base32 ID' },
  { value: 'nanoid', label: 'Nano ID', title: 'Short URL-friendly random ID' },
  { value: 'nil', label: 'Nil', title: 'All-zero UUID' },
  { value: 'max', label: 'Max', title: 'All-ones UUID' },
]

const isUuid = (k: IdKind) => k !== 'ulid' && k !== 'nanoid'

export default function UuidGenerator() {
  const [kind, setKind] = useToolState<IdKind>('kind', 'uuid4')
  const [count, setCount] = useToolState('count', 10)
  const [uppercase, setUppercase] = useToolState('uppercase', false)
  const [hyphens, setHyphens] = useToolState('hyphens', true)
  const [braces, setBraces] = useToolState('braces', false)
  const [quote, setQuote] = useToolState<Quote>('quote', 'none')
  const [layout, setLayout] = useToolState<Layout>('layout', 'lines')
  const [monotonic, setMonotonic] = useToolState('monotonic', true)
  const [nanoLength, setNanoLength] = useToolState('nanoLength', 21)
  const [nanoPreset, setNanoPreset] = useToolState<NanoAlphabet>('nanoPreset', 'urlsafe')
  const [customAlphabet, setCustomAlphabet] = useToolState('customAlphabet', '0123456789abcdef')
  const [inspect, setInspect] = useToolState('inspect', '')
  const [nonce, setNonce] = useState(0)
  useHandoff(setInspect)

  const safeCount = Math.max(1, Math.min(1000, Math.floor(count) || 1))
  const safeLength = Math.max(2, Math.min(256, Math.floor(nanoLength) || 21))
  const alphabet = nanoPreset === 'custom' ? customAlphabet : NANOID_ALPHABETS[nanoPreset].chars
  const alphabetSize = new Set(alphabet).size

  const generated = useMemo(() => {
    void nonce // regenerate on demand
    try {
      return { ok: true as const, ids: generateIds({ kind, count: safeCount, monotonic, nanoLength: safeLength, nanoAlphabet: alphabet }) }
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) }
    }
  }, [kind, safeCount, monotonic, safeLength, alphabet, nonce])

  const output = generated.ok ? formatIds(generated.ids, kind, { uppercase, hyphens, braces, quote, layout }) : ''
  const regenerate = () => setNonce((n) => n + 1)
  useHotkey('mod+enter', regenerate)

  const inspected = useMemo(() => (inspect.trim() ? inspectId(inspect) : null), [inspect])

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<IdKind> label="ID type" value={kind} onChange={setKind} options={KINDS} />
        <ToolbarDivider />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Count
          <Input type="number" min={1} max={1000} value={count} onChange={(e) => setCount(Number(e.target.value))} className="h-8 w-20" aria-label="Number of IDs (1–1000)" />
        </label>
        <Button variant="primary" size="sm" icon={<RefreshCw aria-hidden />} onClick={regenerate} title={`Generate (${MOD_KEY}+Enter)`}>
          Generate
          <Kbd className="ml-1 hidden border-transparent bg-transparent text-inverse-fg/70 sm:inline-flex">{MOD_KEY}↵</Kbd>
        </Button>
      </Toolbar>

      <Toolbar className="rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 shadow-card">
        {isUuid(kind) && (
          <>
            <Switch label="Uppercase" checked={uppercase} onCheckedChange={setUppercase} className="gap-2" />
            <Switch label="Hyphens" checked={hyphens} onCheckedChange={setHyphens} className="gap-2" />
            <Switch label="Braces" checked={braces} onCheckedChange={setBraces} className="gap-2" />
            <ToolbarDivider />
          </>
        )}
        {kind === 'ulid' && (
          <>
            <Switch label="Monotonic" checked={monotonic} onCheckedChange={setMonotonic} className="gap-2" />
            <ToolbarDivider />
          </>
        )}
        {kind === 'nanoid' && (
          <>
            <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
              Length
              <Input type="number" min={2} max={256} value={nanoLength} onChange={(e) => setNanoLength(Number(e.target.value))} className="h-8 w-20" aria-label="Nano ID length" />
            </label>
            <Select value={nanoPreset} onChange={(e) => setNanoPreset(e.target.value as NanoAlphabet)} aria-label="Nano ID alphabet" className="h-8 w-auto text-[13px]">
              {Object.entries(NANOID_ALPHABETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
              <option value="custom">Custom…</option>
            </Select>
            {nanoPreset === 'custom' && <Input value={customAlphabet} onChange={(e) => setCustomAlphabet(e.target.value)} className="h-8 w-48 font-mono text-[13px]" aria-label="Custom alphabet" spellCheck={false} />}
            <ToolbarDivider />
          </>
        )}
        <Segmented<Layout>
          label="Output format"
          value={layout}
          onChange={setLayout}
          options={[
            { value: 'lines', label: 'Lines' },
            { value: 'csv', label: 'Comma list' },
            { value: 'json', label: 'JSON array' },
            { value: 'sql', label: 'SQL list' },
          ]}
        />
        {(layout === 'lines' || layout === 'csv') && (
          <Segmented<Quote>
            label="Quotes"
            value={quote}
            onChange={setQuote}
            options={[
              { value: 'none', label: 'No quotes' },
              { value: 'single', label: "'…'" },
              { value: 'double', label: '"…"' },
            ]}
          />
        )}
      </Toolbar>

      {!generated.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title="Cannot generate">
          {generated.error}
        </Notice>
      )}

      <Panes className="grid-cols-1">
        <Pane
          title="Generated"
          meta={
            generated.ok && (
              <>
                <span>{formatNumber(generated.ids.length)} IDs</span>
                {kind === 'nanoid' && <Badge>{Math.round(nanoidBits(safeLength, alphabetSize))} bits</Badge>}
              </>
            )
          }
          actions={<OutputActions text={output} fileName={layout === 'json' ? 'ids.json' : layout === 'sql' ? 'ids.sql' : 'ids.txt'} sendTo={layout === 'json' ? ['json-formatter'] : undefined} />}
        >
          <CodeEditor label="Generated IDs" language={layout === 'json' ? 'json' : layout === 'sql' ? 'sql' : 'text'} value={output} readOnly placeholder="Press Generate to create IDs." />
        </Pane>

        <Pane title="Inspector" meta={<span>Validate and decode an ID</span>} fill={false} bodyClassName="p-4">
          <div className="space-y-4">
            <Field label="UUID or ULID" hint="Accepts hyphenated or plain hex, {braces}, urn:uuid: prefixes and ULIDs.">
              {(p) => <Input {...p} value={inspect} onChange={(e) => setInspect(e.target.value)} placeholder="e.g. 017f22e2-79b0-7cc3-98c4-dc0c0c07398f" className="font-mono text-[13px]" spellCheck={false} autoComplete="off" />}
            </Field>
            {!inspected && (
              <EmptyState icon={<ScanSearch />} title="Paste an ID to inspect it" className="py-8" actions={generated.ok && generated.ids[0] && <Button size="sm" onClick={() => setInspect(generated.ids[0])}>Inspect the first generated ID</Button>}>
                See its version, variant and the timestamp embedded in v1, v6, v7 UUIDs and ULIDs.
              </EmptyState>
            )}
            {inspected && !inspected.ok && (
              <Notice tone="danger" icon={<AlertCircle />} title="Not a valid ID">
                {inspected.error}
              </Notice>
            )}
            {inspected?.ok && <InspectResult info={inspected.info} />}
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function InspectResult({ info }: { info: IdInfo }) {
  const ts = info.timestamp
  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: 'Canonical', value: info.canonical, mono: true },
    ...(info.version !== undefined ? [{ label: 'Version', value: `${info.version} — ${info.versionName}` }] : info.versionName ? [{ label: 'Kind', value: info.versionName }] : []),
    ...(info.variant ? [{ label: 'Variant', value: info.variant }] : []),
    ...(ts
      ? [
          { label: 'Timestamp (local)', value: ts.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' }) },
          { label: 'Timestamp (ISO, UTC)', value: ts.toISOString(), mono: true },
          { label: 'Relative', value: relative(ts) },
        ]
      : []),
    ...info.fields.map((f) => ({ ...f, mono: f.label !== 'Note' })),
  ]
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success">
          <CheckCircle2 className="size-3" aria-hidden /> Valid {info.type}
        </Badge>
        {info.version !== undefined && <Badge tone="accent">v{info.version}</Badge>}
        {ts && <Badge tone="info">Has timestamp</Badge>}
      </div>
      <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {rows.map((r) => (
          <div key={r.label} className="flex items-start gap-3 bg-surface px-3 py-2 text-[13px]">
            <dt className="w-36 shrink-0 text-fg-muted">{r.label}</dt>
            <dd className={`min-w-0 flex-1 break-all text-fg ${r.mono ? 'font-mono text-[12.5px]' : ''}`}>{r.value}</dd>
            <CopyButton text={r.value} size="xs" label={`Copy ${r.label.toLowerCase()}`} />
          </div>
        ))}
      </dl>
    </div>
  )
}

function relative(d: Date): string {
  const diff = d.getTime() - Date.now()
  const abs = Math.abs(diff)
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_557_600_000],
    ['month', 2_629_800_000],
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
    ['second', 1000],
  ]
  const [unit, ms] = units.find(([, ms]) => abs >= ms) ?? ['second', 1000]
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(diff / ms), unit)
}
