import { Command } from 'cmdk'
import * as RD from '@radix-ui/react-dialog'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock3, Home, Keyboard, LayoutGrid, Monitor, Moon, Search, Settings, ShieldCheck, Star, Sun } from 'lucide-react'
import { categoryById, scoreTool, TOOLS, toolById, type ToolDef } from '@/tools/registry'
import { useUi } from '@/store/ui'
import { usePrefs } from '@/store/prefs'
import { Kbd } from '../ui/misc'

const groupClass =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-subtle [&_[cmdk-group-heading]]:uppercase'

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen)
  const setOpen = useUi((s) => s.setPalette)
  const setSettings = useUi((s) => s.setSettings)
  const setShortcuts = useUi((s) => s.setShortcuts)
  const recent = usePrefs((s) => s.recent)
  const favorites = usePrefs((s) => s.favorites)
  const setTheme = usePrefs((s) => s.setTheme)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        const next = !useUi.getState().paletteOpen
        setOpen(next)
        if (!next) setQuery('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  const tools = useMemo(
    () =>
      TOOLS.map((t) => ({ t, s: scoreTool(t, query) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.t),
    [query],
  )

  const go = (path: string) => {
    setOpen(false)
    setQuery('')
    navigate(path)
  }
  const run = (fn: () => void) => {
    setOpen(false)
    setQuery('')
    fn()
  }

  const pinned = [...new Set([...favorites, ...recent])].map(toolById).filter((t): t is ToolDef => Boolean(t)).slice(0, 6)

  return (
    <RD.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery('')
      }}
    >
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-[fade-in_120ms_ease-out]" />
        <RD.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift focus:outline-none">
          <RD.Title className="sr-only">Search tools</RD.Title>
          <RD.Description className="sr-only">Type to find a tool, then press Enter.</RD.Description>
          <Command shouldFilter={false} label="Search tools" loop>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-4 text-fg-subtle" aria-hidden />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search tools and actions…"
                className="h-13 flex-1 bg-transparent text-[15px] text-fg placeholder:text-fg-subtle focus:outline-none"
              />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(60vh,480px)] overflow-y-auto p-2">
              <Command.Empty className="px-4 py-10 text-center text-sm text-fg-muted">No tools match “{query}”.</Command.Empty>
              {!query && pinned.length > 0 && (
                <Command.Group heading="Jump back in" className={groupClass}>
                  {pinned.map((t) => (
                    <Item
                      key={`p-${t.id}`}
                      value={`pinned-${t.id}`}
                      onSelect={() => go(`/tools/${t.id}`)}
                      icon={<t.icon className="size-4" />}
                      title={t.name}
                      hint={favorites.includes(t.id) ? <Star className="size-3.5 fill-current text-accent" /> : <Clock3 className="size-3.5" />}
                    />
                  ))}
                </Command.Group>
              )}
              <Command.Group heading={query ? 'Tools' : 'All tools'} className={groupClass}>
                {tools.map((t) => (
                  <Item key={t.id} value={t.id} onSelect={() => go(`/tools/${t.id}`)} icon={<t.icon className="size-4" />} title={t.name} sub={query ? t.description : undefined} hint={categoryById(t.category).short} />
                ))}
              </Command.Group>
              {!query && (
                <Command.Group heading="App" className={groupClass}>
                  <Item value="home" onSelect={() => go('/')} icon={<Home className="size-4" />} title="Home" />
                  <Item value="all" onSelect={() => go('/tools')} icon={<LayoutGrid className="size-4" />} title="Browse all tools" />
                  <Item value="theme-light" onSelect={() => run(() => setTheme('light'))} icon={<Sun className="size-4" />} title="Light theme" />
                  <Item value="theme-dark" onSelect={() => run(() => setTheme('dark'))} icon={<Moon className="size-4" />} title="Dark theme" />
                  <Item value="theme-system" onSelect={() => run(() => setTheme('system'))} icon={<Monitor className="size-4" />} title="System theme" />
                  <Item value="shortcuts" onSelect={() => run(() => setShortcuts(true))} icon={<Keyboard className="size-4" />} title="Keyboard shortcuts" hint="?" />
                  <Item value="settings" onSelect={() => run(() => setSettings(true))} icon={<Settings className="size-4" />} title="Settings" />
                  <Item value="privacy" onSelect={() => go('/privacy')} icon={<ShieldCheck className="size-4" />} title="Privacy" />
                </Command.Group>
              )}
            </Command.List>
            <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-fg-subtle">
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> navigate
              </span>
              <span className="flex items-center gap-1">
                <Kbd>↵</Kbd> open
              </span>
            </div>
          </Command>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  )
}

function Item({ value, onSelect, icon, title, sub, hint }: { value: string; onSelect: () => void; icon: ReactNode; title: string; sub?: string; hint?: ReactNode }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-fg data-[selected=true]:bg-surface-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        {sub && <span className="block truncate text-xs text-fg-subtle">{sub}</span>}
      </span>
      {hint && <span className="shrink-0 text-xs text-fg-subtle">{hint}</span>}
    </Command.Item>
  )
}
