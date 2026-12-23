import { useMemo, useState } from 'react'
import { AlertCircle, Clock, Globe, Plus, RotateCcw, X } from 'lucide-react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Field, Input } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { cn } from '@/lib/cn'
import { Section, ZoneSelect } from './shared'
import { parseTimestamp } from './timestamp'
import { buildPlanner, describeZones, toLocalInput, fromLocalInput, plannerTone } from './tzlib'
import { localTimeZone, zoneCity } from './zones'

const DEFAULT_ZONES = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo']

export default function TimezoneConverter() {
  const [initial] = useState(() => ({ tz: localTimeZone(), local: toLocalInput(new Date(), localTimeZone()) }))
  const [source, setSource] = useToolState('source', initial.tz)
  const [local, setLocal] = useToolState('dateTime', initial.local)
  const [zones, setZones] = useToolState<string[]>('zones', DEFAULT_ZONES)

  useHandoff((text) => {
    const r = parseTimestamp(text, { tz: source })
    if (r.ok) setLocal(toLocalInput(r.date, source))
  })

  const instant = useMemo(() => fromLocalInput(local, source), [local, source])
  const rows = useMemo(() => (instant ? describeZones(instant, source, zones) : []), [instant, source, zones])
  const planner = useMemo(() => (instant ? buildPlanner(local, source, zones.includes(source) ? zones : [source, ...zones]) : null), [instant, local, source, zones])
  const summary = rows.map((r) => `${r.time} ${r.abbr} (${r.city})${r.dayDiff ? ` ${r.dayDiff > 0 ? '+' : ''}${r.dayDiff}d` : ''}`).join(' | ')

  const setNow = () => setLocal(toLocalInput(new Date(), source))
  const changeSource = (tz: string) => {
    // Keep the same instant when switching the source zone.
    if (instant) setLocal(toLocalInput(instant, tz))
    setSource(tz)
  }

  return (
    <ToolLayout>
      <Toolbar>
        <Field label={<span className="sr-only">Date and time</span>} className="space-y-0">
          {(p) => <Input {...p} type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className="w-56 font-mono text-[13px]" aria-label="Date and time in the source zone" />}
        </Field>
        <span className="text-xs text-fg-muted">in</span>
        <ZoneSelect value={source} onChange={changeSource} label="Source time zone" className="w-full sm:w-72" />
        <Button size="sm" variant="secondary" icon={<Clock aria-hidden />} onClick={setNow}>
          Now
        </Button>
        <ToolbarDivider />
        <CopyButton text={summary} withText label="Copy summary" disabled={!rows.length} />
      </Toolbar>

      {!instant && (
        <Notice tone="danger" icon={<AlertCircle />}>
          Pick a valid date and time.
        </Notice>
      )}

      <Section
        title="Zones"
        meta={<span>{zones.length} zones</span>}
        actions={
          <>
            <ZoneSelect value="" placeholder="Add a time zone…" onChange={(tz) => setZones((z) => (z.includes(tz) ? z : [...z, tz]))} exclude={zones} label="Add time zone" className="w-56" triggerClassName="h-8 text-[13px]" />
            <IconButton size="sm" label="Reset to default zones" onClick={() => setZones(DEFAULT_ZONES)}>
              <RotateCcw aria-hidden />
            </IconButton>
          </>
        }
      >
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.tz} className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5', r.tz === source && 'bg-accent-soft/40')}>
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-semibold text-fg">{r.city}</span>
                    {r.tz === source && <Badge tone="accent">Source</Badge>}
                  </div>
                  <div className="truncate text-xs text-fg-subtle">{r.tz}</div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-lg font-semibold text-fg tabular-nums">{r.time}</span>
                  {r.dayDiff !== 0 && <Badge tone={r.dayDiff > 0 ? 'info' : 'warning'}>{r.dayDiff > 0 ? '+' : ''}{r.dayDiff} day</Badge>}
                </div>
                <div className="w-40 text-xs text-fg-muted">{r.date}</div>
                <div className="flex w-36 items-center gap-1.5 font-mono text-xs text-fg-muted">
                  <span>{r.offset}</span>
                  <span className="text-fg-subtle">{r.abbr}</span>
                </div>
                <div className="flex items-center">
                  <CopyButton text={`${r.date} ${r.time} ${r.abbr} (${r.tz})`} size="xs" label={`Copy ${r.city} time`} />
                  <IconButton size="xs" label={`Remove ${r.city}`} onClick={() => setZones((z) => z.filter((x) => x !== r.tz))}>
                    <X aria-hidden />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-fg-muted">
            <Globe className="size-6 text-fg-subtle" aria-hidden />
            <p>No zones yet. Use “Add a time zone…” above.</p>
            <Button size="sm" icon={<Plus aria-hidden />} onClick={() => setZones(DEFAULT_ZONES)}>
              Add default zones
            </Button>
          </div>
        )}
      </Section>

      {planner && rows.length > 0 && (
        <Section
          title="Meeting planner"
          meta={<span className="hidden sm:inline">Hours of {local.slice(0, 10)} in {zoneCity(source)} — click a column to set the time</span>}
          actions={
            <div className="flex items-center gap-3 pr-2 text-[11px] text-fg-muted">
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-success-soft ring-1 ring-success/30" />Working 9–18</span>
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-surface-3" />Night</span>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-center text-[11px]">
              <tbody>
                {planner.rows.map((row) => (
                  <tr key={row.tz}>
                    <th scope="row" className={cn('sticky left-0 z-10 w-36 border-b border-line bg-surface px-3 py-1.5 text-left text-xs font-medium', row.tz === source ? 'text-accent' : 'text-fg')}>
                      <div className="truncate">{zoneCity(row.tz)}</div>
                      <div className="truncate font-mono text-[10px] font-normal text-fg-subtle">{row.abbr}</div>
                    </th>
                    {row.cells.map((c, i) => {
                      const tone = plannerTone(c.hour)
                      const selected = i === planner.selectedIndex
                      return (
                        <td key={i} className="border-b border-line p-0">
                          <button
                            type="button"
                            onClick={() => setLocal(planner.columns[i])}
                            aria-label={`Set time to ${c.label} in ${zoneCity(row.tz)}`}
                            aria-pressed={selected}
                            className={cn(
                              'flex h-10 w-full flex-col items-center justify-center font-mono tabular-nums transition-colors hover:ring-2 hover:ring-accent/60 hover:ring-inset focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
                              tone === 'work' && 'bg-success-soft text-success',
                              tone === 'night' && 'bg-surface-3 text-fg-subtle',
                              tone === 'edge' && 'bg-surface text-fg-muted',
                              selected && 'ring-2 ring-accent ring-inset',
                            )}
                          >
                            <span className="font-semibold">{c.label}</span>
                            {c.dayDiff !== 0 && <span className="text-[9px] leading-none opacity-80">{c.dayDiff > 0 ? '+1d' : '−1d'}</span>}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </ToolLayout>
  )
}
