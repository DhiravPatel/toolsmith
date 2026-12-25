/** Of the people who first came in a period, how many came back later? Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { addPeriods, DAY, parseWhen, periodLabel, periodsBetween, periodStart, type Period } from './when'

export interface Cohort {
  start: number
  label: string
  size: number
  /** People active n periods after their first. Shorter for newer groups. */
  active: number[]
}
export interface Retention {
  cohorts: Cohort[]
  /** Share still active n periods later, over every group old enough to know. */
  average: (number | null)[]
  people: number
  skipped: number
  partial: boolean
  /** Older groups left out to keep the table readable. */
  hidden: number
}
export const MAX_COHORTS = 24

export function buildRetention(t: Table, o: { person: number; date: number; period: Period }): Retention {
  const seen = new Map<string, Set<number>>()
  let [skipped, last] = [0, -Infinity]
  for (const r of t.rows) {
    const at = parseWhen(r[o.date])
    const who = r[o.person] ?? null
    if (at === null || isEmpty(who)) {
      skipped++
      continue
    }
    if (at > last) last = at
    const key = cellText(who).trim().toLowerCase()
    const s = periodStart(at, o.period)
    const set = seen.get(key)
    if (set) set.add(s)
    else seen.set(key, new Set([s]))
  }
  if (!seen.size) return { cohorts: [], average: [], people: 0, skipped, partial: false, hidden: 0 }
  const end = periodStart(last, o.period)
  const map = new Map<number, Cohort>()
  for (const set of seen.values()) {
    const first = [...set].reduce((a, b) => Math.min(a, b))
    let c = map.get(first)
    if (!c) map.set(first, (c = { start: first, label: periodLabel(first, o.period), size: 0, active: Array<number>(Math.min(MAX_COHORTS, periodsBetween(first, end, o.period) + 1)).fill(0) }))
    c.size++
    for (const s of set) {
      const k = periodsBetween(first, s, o.period)
      if (k < c.active.length) c.active[k]++
    }
  }
  const all = [...map.values()].sort((a, b) => a.start - b.start)
  const cohorts = all.slice(-MAX_COHORTS)
  const partial = last < addPeriods(end, o.period, 1) - DAY && o.period !== 'day'
  const width = Math.max(...cohorts.map((c) => c.active.length))
  const average = Array.from({ length: width }, (_, k) => {
    // A period that has not finished would pull the average down.
    const old = cohorts.filter((c) => c.active.length > k && !(partial && k > 0 && addPeriods(c.start, o.period, k) === end))
    const size = old.reduce((a, c) => a + c.size, 0)
    return size ? old.reduce((a, c) => a + c.active[k], 0) / size : null
  })
  return { cohorts, average, people: seen.size, skipped, partial, hidden: all.length - cohorts.length }
}
