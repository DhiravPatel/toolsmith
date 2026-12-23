import { NavLink } from 'react-router-dom'
import { Menu as MenuIcon, Search, Settings } from 'lucide-react'
import { Logo } from './Logo'
import { ThemeMenu } from './ThemeMenu'
import { IconButton } from '../ui/Button'
import { Kbd, MOD_KEY } from '../ui/misc'
import { useUi } from '@/store/ui'
import { cn } from '@/lib/cn'

const nav = [
  { to: '/tools', label: 'All tools' },
  { to: '/tools/spreadsheet', label: 'Spreadsheets' },
  { to: '/tools/sql', label: 'SQL' },
]

export function Topbar({ withMenu }: { withMenu: boolean }) {
  const setPalette = useUi((s) => s.setPalette)
  const setSettings = useUi((s) => s.setSettings)
  const setMobileNav = useUi((s) => s.setMobileNav)
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
        {withMenu && (
          <IconButton label="Open tools menu" className="lg:hidden" onClick={() => setMobileNav(true)}>
            <MenuIcon aria-hidden />
          </IconButton>
        )}
        <Logo />
        <nav aria-label="Main" className="ml-5 hidden h-full items-center gap-6 md:flex">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end
              className={({ isActive }) => cn('flex h-full items-center border-b-2 pt-0.5 text-sm', isActive ? 'border-accent font-medium text-fg' : 'border-transparent text-fg-muted hover:text-fg')}
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-2.5 text-[13px] text-fg-muted hover:border-fg-subtle hover:text-fg sm:w-56"
            aria-label="Search tools"
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="hidden flex-1 text-left sm:inline">Search tools</span>
            <span className="hidden items-center gap-0.5 sm:flex">
              <Kbd>{MOD_KEY}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          <ThemeMenu />
          <IconButton label="Settings" onClick={() => setSettings(true)}>
            <Settings aria-hidden />
          </IconButton>
        </div>
      </div>
    </header>
  )
}
