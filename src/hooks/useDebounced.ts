import { useEffect, useState } from 'react'

/** Debounced copy of a value — use for expensive work on fast-changing input. */
export function useDebounced<T>(value: T, delay = 200): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return v
}
