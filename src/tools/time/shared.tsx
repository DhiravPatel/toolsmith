import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { CopyButton } from '@/components/tool/actions'
import { cn } from '@/lib/cn'
import { allTimeZones, formatOffset, localTimeZone, tzOffsetMinutes } from './zones'

/** Titled card section used by the non-editor tools in this folder. */
export function Section({ title, actions, children, className, bodyClassName, meta }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; meta?: ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card', className)}>
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line py-1.5 pr-1.5 pl-3.5">
        <h2 className="shrink-0 text-[13px] font-semibold text-fg">{title}</h2>
        {meta && <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-fg-subtle">{meta}</div>}
        {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1">{actions}</div>}
      </header>
      <div className={cn('min-h-0 flex-1', bodyClassName)}>{children}</div>
    </section>
  )
}

/** Label / value / copy rows. */
export function ValueList({ rows, labelWidth = 'sm:w-44' }: { rows: { id: string; label: ReactNode; value: string; mono?: boolean; hint?: ReactNode }[]; labelWidth?: string }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map((r) => (
        <div key={r.id} className="group flex flex-col gap-0.5 px-3.5 py-2 sm:flex-row sm:items-center sm:gap-3">
          <dt className={cn('shrink-0 text-xs font-medium text-fg-muted', labelWidth)}>{r.label}</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span className={cn('min-w-0 flex-1 text-[13px] break-all text-fg select-all', r.mono && 'font-mono')}>{r.value}</span>
            {r.hint}
            <CopyButton text={r.value} size="xs" label={`Copy ${typeof r.label === 'string' ? r.label : 'value'}`} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function offsetLabel(tz: string, at: Date) {
  try {
    return `UTC${formatOffset(tzOffsetMinutes(at, tz))}`
  } catch {
    return ''
  }
}

/** Searchable select over every IANA time zone. */
export function ZoneSelect({ value, onChange, label = 'Time zone', className, exclude, placeholder, triggerClassName }: { value: string; onChange: (tz: string) => void; label?: string; className?: string; exclude?: string[]; placeholder?: string; triggerClassName?: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const [now] = useState(() => new Date())
  const [local] = useState(localTimeZone)

  const offsets = useMemo(() => (open ? new Map(allTimeZones().map((z) => [z, offsetLabel(z, now)])) : new Map<string, string>()), [open, now])

  const options = useMemo(() => {
    const zones = allTimeZones().filter((z) => !exclude?.includes(z))
    const ordered = zones.includes(local) ? [local, ...zones.filter((z) => z !== local)] : zones
    const q = query.trim().toLowerCase().replace(/\s+/g, '_')
    if (!q) return ordered
    return ordered.filter((z) => z.toLowerCase().includes(q) || (offsets.get(z) ?? '').toLowerCase().includes(q.replace('_', '')))
  }, [query, exclude, local, offsets])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const pick = (tz: string) => {
    onChange(tz)
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className={cn('min-w-0', className)}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${value || placeholder || 'none'}`}
            className={cn(
              'flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-left text-sm text-fg shadow-sm transition-colors hover:border-fg-subtle/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none',
              triggerClassName,
            )}
          >
            <span className={cn('min-w-0 flex-1 truncate', !value && 'text-fg-subtle')}>{value ? value.replace(/_/g, ' ') : placeholder}</span>
            {value && <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{offsetLabel(value, now)}</span>}
            <ChevronsUpDown className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-lift">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              placeholder="Search city, region or offset…"
              aria-label={`Search ${label.toLowerCase()}`}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-subtle focus:outline-none"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((a) => Math.min(options.length - 1, a + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((a) => Math.max(0, a - 1))
                } else if (e.key === 'Enter' && options[active]) {
                  e.preventDefault()
                  pick(options[active])
                }
              }}
            />
          </div>
          <div ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {options.length === 0 && <p className="px-3 py-6 text-center text-sm text-fg-subtle">No time zone matches “{query}”.</p>}
            {options.map((tz, i) => (
              <div
                key={tz}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={tz === value}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(tz)}
                className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]', i === active ? 'bg-surface-2 text-fg' : 'text-fg-muted')}
              >
                <Check className={cn('size-3.5 shrink-0', tz === value ? 'text-accent' : 'invisible')} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{tz.replace(/_/g, ' ')}</span>
                {tz === local && <span className="text-[10px] font-medium tracking-wide text-fg-subtle uppercase">Local</span>}
                <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{offsets.get(tz)}</span>
              </div>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
