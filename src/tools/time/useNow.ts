import { useEffect, useState } from 'react'

/** Re-render every `interval` ms and return the current time. */
export function useNow(interval = 1000, enabled = true): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => setNow(new Date()), interval)
    return () => clearInterval(id)
  }, [interval, enabled])
  return now
}
