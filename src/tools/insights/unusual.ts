/** Values far outside the usual range, using quartiles so the odd values don't hide themselves. Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { quantile, toNumber } from '../analysis/stats'

export interface Range {
  group: string
  n: number
  low: number
  high: number
  median: number
}
export interface Unusual {
  row: number
  value: number
  group: string
  side: 'high' | 'low'
  /** Distance past the edge of the usual range, in widths of the middle half. */
  far: number
}
export const MIN_VALUES = 8

export function findUnusual(t: Table, o: { value: number; group: number | null; reach: number }): { found: Unusual[]; ranges: Range[]; checked: number; smallGroups: number; flat: number } {
  const groups = new Map<string, { row: number; v: number }[]>()
  t.rows.forEach((r, row) => {
    const v = toNumber(r[o.value] ?? null)
    if (v === null) return
    const g = o.group === null ? '' : isEmpty(r[o.group] ?? null) ? '(blank)' : cellText(r[o.group])
    const list = groups.get(g)
    if (list) list.push({ row, v })
    else groups.set(g, [{ row, v }])
  })
  const found: Unusual[] = []
  const ranges: Range[] = []
  let [checked, smallGroups, flat] = [0, 0, 0]
  for (const [group, list] of groups) {
    if (list.length < MIN_VALUES) {
      smallGroups++
      continue
    }
    const s = Float64Array.from(list, (x) => x.v).sort()
    const [q1, q3] = [quantile(s, 0.25)!, quantile(s, 0.75)!]
    const wide = q3 - q1
    checked += list.length
    // Over half the values are the same, so any other value would count as odd.
    if (!wide) {
      flat++
      continue
    }
    const [low, high] = [q1 - o.reach * wide, q3 + o.reach * wide]
    ranges.push({ group, n: list.length, low, high, median: quantile(s, 0.5)! })
    for (const x of list) if (x.v < low || x.v > high) found.push({ row: x.row, value: x.v, group, side: x.v > high ? 'high' : 'low', far: (x.v > high ? x.v - high : low - x.v) / wide })
  }
  return { found: found.sort((a, b) => b.far - a.far), ranges, checked, smallGroups, flat }
}
