import { useEffect } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { IconButton } from '../ui/Button'
import { Menu, MenuItem } from '../ui/Menu'
import { resolvedTheme, usePrefs, type Theme } from '@/store/prefs'

/** Keeps <html class="dark"> in sync with the preference and the OS. */
export function useApplyTheme() {
  const theme = usePrefs((s) => s.theme)
  useEffect(() => {
    const apply = () => {
      const dark = resolvedTheme(theme) === 'dark'
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111419' : '#ffffff')
    }
    apply()
    if (theme !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

const options: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export function ThemeMenu() {
  const theme = usePrefs((s) => s.theme)
  const setTheme = usePrefs((s) => s.setTheme)
  return (
    <Menu
      trigger={
        <IconButton label="Change theme">
          <Sun className="dark:hidden" aria-hidden />
          <Moon className="hidden dark:block" aria-hidden />
        </IconButton>
      }
    >
      {options.map((o) => (
        <MenuItem key={o.value} icon={<o.icon />} onSelect={() => setTheme(o.value)} hint={theme === o.value ? '✓' : undefined}>
          {o.label}
        </MenuItem>
      ))}
    </Menu>
  )
}
