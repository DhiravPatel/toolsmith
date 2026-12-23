import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Global keyboard shortcut. `combo` like "mod+enter", "mod+shift+c", "/".
 * "mod" is ⌘ on macOS and Ctrl elsewhere.
 */
export function useHotkey(combo: string, handler: (e: KeyboardEvent) => void, opts: { enabled?: boolean; allowInInputs?: boolean } = {}) {
  const ref = useRef(handler)
  useLayoutEffect(() => {
    ref.current = handler
  })
  const { enabled = true, allowInInputs = true } = opts
  useEffect(() => {
    if (!enabled) return
    const parts = combo.toLowerCase().split('+')
    const key = parts.pop()!
    const want = { mod: parts.includes('mod'), shift: parts.includes('shift'), alt: parts.includes('alt') }
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod !== want.mod || e.shiftKey !== want.shift || e.altKey !== want.alt) return
      if (e.key.toLowerCase() !== key) return
      const el = e.target as HTMLElement | null
      if (!allowInInputs && el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))) return
      e.preventDefault()
      ref.current(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [combo, enabled, allowInInputs])
}
