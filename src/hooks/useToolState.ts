import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { usePrefs } from '@/store/prefs'

/** Provided by ToolPage so hooks know which tool they belong to. */
export const ToolIdContext = createContext<string>('unknown')
export const useToolId = () => useContext(ToolIdContext)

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
  const [value, setValue] = useState<T>(() => (usePrefs.getState().rememberInputs ? read(k, initial) : initial))
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (!remember) return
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
  }, [k, value, remember])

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
