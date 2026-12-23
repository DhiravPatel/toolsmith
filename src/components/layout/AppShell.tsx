import { Outlet, useLocation, useMatch } from 'react-router-dom'
import { useEffect } from 'react'
import { Toaster } from 'sonner'
import * as RD from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { Topbar } from './Topbar'
import { Sidebar } from './Sidebar'
import { Footer } from './Footer'
import { CommandPalette } from './CommandPalette'
import { SettingsDialog } from './SettingsDialog'
import { ShortcutsDialog } from './ShortcutsDialog'
import { PromptHost } from './PromptHost'
import { UpdatePrompt } from './UpdatePrompt'
import { Logo } from './Logo'
import { useApplyTheme } from './ThemeMenu'
import { useUi } from '@/store/ui'
import { usePrefs, resolvedTheme } from '@/store/prefs'
import { useHotkey } from '@/hooks/useHotkey'
import { cn } from '@/lib/cn'

export function AppShell() {
  const { pathname } = useLocation()
  const isTool = Boolean(useMatch('/tools/:toolId'))
  const collapsed = usePrefs((s) => s.sidebarCollapsed)
  const update = usePrefs((s) => s.update)
  const theme = usePrefs((s) => s.theme)
  const mobileNav = useUi((s) => s.mobileNavOpen)
  const setMobileNav = useUi((s) => s.setMobileNav)
  useApplyTheme()

  useEffect(() => {
    window.scrollTo({ top: 0 })
    setMobileNav(false)
  }, [pathname, setMobileNav])

  useHotkey('mod+b', () => update({ sidebarCollapsed: !usePrefs.getState().sidebarCollapsed }), { enabled: isTool })

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lift">
        Skip to content
      </a>
      <Topbar withMenu={isTool} />
      {isTool ? (
        <div className="flex flex-1">
          <aside
            className={cn(
              'sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-64 shrink-0 border-r border-line bg-bg lg:block',
              collapsed && 'lg:hidden',
            )}
          >
            <Sidebar className="h-full" />
          </aside>
          <main id="main" className="flex min-w-0 flex-1 flex-col">
            <Outlet />
          </main>
        </div>
      ) : (
        <>
          <main id="main" className="flex flex-1 flex-col">
            <Outlet />
          </main>
          <Footer />
        </>
      )}

      <RD.Root open={mobileNav} onOpenChange={setMobileNav}>
        <RD.Portal>
          <RD.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out] lg:hidden" />
          <RD.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,85vw)] flex-col border-r border-line bg-bg shadow-lift data-[state=open]:animate-[slide-in-left_200ms_ease-out] focus:outline-none lg:hidden">
            <RD.Title className="sr-only">Tools</RD.Title>
            <RD.Description className="sr-only">Browse all tools</RD.Description>
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Logo />
              <RD.Close className="rounded-lg p-2 text-fg-subtle hover:bg-surface-2 hover:text-fg" aria-label="Close menu">
                <X className="size-4" aria-hidden />
              </RD.Close>
            </div>
            <Sidebar className="min-h-0 flex-1" onNavigate={() => setMobileNav(false)} />
          </RD.Content>
        </RD.Portal>
      </RD.Root>

      <CommandPalette />
      <SettingsDialog />
      <ShortcutsDialog />
      <PromptHost />
      <UpdatePrompt />
      <Toaster position="bottom-right" theme={resolvedTheme(theme)} closeButton toastOptions={{ duration: 4000, className: 'font-sans' }} />
    </div>
  )
}
