import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { usePrefs } from '@/store/prefs'
import { sameShape, type SharedState } from '@/lib/share'

/** Provided by ToolPage so hooks know which tool they belong to. */
export const ToolIdContext = createContext<string>('unknown')
export const useToolId = () => useContext(ToolIdContext)

/** Current values per tool, so "Copy link" can read them. */
const live = new Map<string, Map<string, unknown>>()
/** Values from an opened share link, used as starting values for that tool. */
let shared: SharedState | null = null
export const setSharedState = (s: SharedState | null) => {
  shared = s
}

const SECRET_KEY = /secret|passw|passphrase|private|wifi|^key$/i
/** What a share link should contain. Secret fields are left out. */
export function shareableState(toolId: string): Record<string, unknown> {
  return Object.fromEntries([...(live.get(toolId) ?? [])].filter(([k]) => !SECRET_KEY.test(k)))
}

const MAX_PERSIST_CHARS = 256_000
const storageKey = (toolId: string, key: string) => `toolsmith.tool.${toolId}.${key}`

function read<T>(k: string, initial: T): T {
  try {
    const raw = localStorage.getItem(k)
    return raw === null ? initial : (JSON.parse(raw) as T)
  } catch {
    return initial
  }
}

/**
 * useState that survives reloads (per tool, per key) when the user has
 * "Remember inputs" on. Large values (> ~250 KB) are kept in memory only.
 */
export function useToolState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const toolId = useToolId()
  const remember = usePrefs((s) => s.rememberInputs)
  const k = storageKey(toolId, key)
  // A linked value is not saved until it is edited, so opening a link never
  // overwrites what this person had here before.
  const [linked] = useState(() => {
    const v = shared?.toolId === toolId ? shared.values[key] : undefined
    return v !== undefined && sameShape(v, initial) ? { value: v as T } : null
  })
  const [value, setValue] = useState<T>(() => (linked ? linked.value : usePrefs.getState().rememberInputs ? read(k, initial) : initial))
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const values = live.get(toolId) ?? new Map<string, unknown>()
    live.set(toolId, values.set(key, value))
    return () => void values.delete(key)
  }, [toolId, key, value])

  useEffect(() => {
    if (!remember || (linked && value === linked.value)) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      try {
        const json = JSON.stringify(value)
        if (json.length > MAX_PERSIST_CHARS) localStorage.removeItem(k)
        else localStorage.setItem(k, json)
      } catch {
        // Quota exceeded or storage disabled: keep working in memory.
      }
    }, 300)
    return () => clearTimeout(timer.current)
  }, [k, value, remember, linked])

  return [value, setValue]
}

/** Remove every persisted tool input. */
export function clearToolStorage(): number {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith('toolsmith.tool.')) keys.push(key)
  }
  keys.forEach((key) => localStorage.removeItem(key))
  return keys.length
}
