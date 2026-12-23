import { useEffect, useMemo, useState, type DependencyList } from 'react'
import { errorMessage } from '@/lib/format'

export interface AsyncState<T> {
  value: T | undefined
  busy: boolean
  error: string | null
}

/**
 * Run a potentially slow computation off the render path: the UI paints a
 * spinner first, then the work runs in a macrotask. Stale runs are dropped
 * and the previous value stays visible while a new one is computed.
 * `compute` may be async and receives an `isCancelled` check for chunked work.
 */
export function useAsyncCompute<T>(compute: (isCancelled: () => boolean) => T | Promise<T>, deps: DependencyList, enabled = true): AsyncState<T> {
  // A fresh token whenever the inputs change; the result records which token it belongs to.
  // eslint-disable-next-line react/use-memo, react-hooks/exhaustive-deps
  const token = useMemo(() => ({}), deps)
  const [state, setState] = useState<{ token: object | null; value: T | undefined; error: string | null }>({ token: null, value: undefined, error: null })
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const id = setTimeout(async () => {
      try {
        const value = await compute(() => cancelled)
        if (!cancelled) setState({ token, value, error: null })
      } catch (e) {
        if (!cancelled) setState({ token, value: undefined, error: errorMessage(e) })
      }
    })
    return () => {
      cancelled = true
      clearTimeout(id)
    }
    // `token` captures the caller's deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, enabled])
  if (!enabled) return { value: undefined, busy: false, error: null }
  const fresh = state.token === token
  return { value: state.value, busy: !fresh, error: fresh ? state.error : null }
}

/**
 * A column index for a panel control that follows the grid's selected
 * column (clicking a header pre-fills every picker) but can be changed.
 */
export function useColumnChoice(selected: number | null, count: number, fallback = 0): [number, (v: number) => void] {
  const [col, setCol] = useState(selected ?? fallback)
  const [lastSelected, setLastSelected] = useState(selected)
  if (selected !== lastSelected) {
    setLastSelected(selected)
    if (selected !== null) setCol(selected)
  }
  const clamped = count === 0 ? 0 : col < -1 ? 0 : col >= count ? count - 1 : col
  return [clamped, setCol]
}

/** Let React paint (e.g. a spinner) before starting heavy synchronous work. */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16))
