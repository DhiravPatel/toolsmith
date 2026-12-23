import { useEffect } from 'react'
import { Dialog } from '../ui/Dialog'
import { Kbd, MOD_KEY } from '../ui/misc'
import { useUi } from '@/store/ui'

const rows: [string, string[]][] = [
  ['Search tools / command palette', [MOD_KEY, 'K']],
  ['Show keyboard shortcuts', ['?']],
  ['Run (SQL, regex replace, generators)', [MOD_KEY, 'Enter']],
  ['Find in editor', [MOD_KEY, 'F']],
  ['Toggle sidebar', [MOD_KEY, 'B']],
  ['Close dialog', ['Esc']],
]

export function ShortcutsDialog() {
  const open = useUi((s) => s.shortcutsOpen)
  const setOpen = useUi((s) => s.setShortcuts)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key !== '?' || el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName) || el.closest('.cm-editor')) return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts" size="sm">
      <ul className="divide-y divide-line">
        {rows.map(([label, keys]) => (
          <li key={label} className="flex items-center justify-between gap-4 py-2.5 text-[13px] text-fg">
            {label}
            <span className="flex gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
