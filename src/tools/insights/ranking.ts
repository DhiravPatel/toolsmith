/** Which few items make up most of the total? Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'

export interface Ranked {
  name: string
  value: number
  share: number
  /** Share of this item and every larger one. */
  running: number
  grade: 'A' | 'B' | 'C'
}
export interface Ranking {
  items: Ranked[]
  total: number
  /** Items at or below zero, which can't be a share of a total. */
  dropped: number
  skipped: number
}

export function rankItems(t: Table, o: { item: number; value: number | null }): Ranking {
  const m = new Map<string, number>()
  let skipped = 0
  for (const r of t.rows) {
    const v = o.value === null ? 1 : toNumber(r[o.value] ?? null)
    if (v === null) {
      skipped++
      continue
    }
    const k = isEmpty(r[o.item] ?? null) ? '(blank)' : cellText(r[o.item])
    m.set(k, (m.get(k) ?? 0) + v)
  }
  const good = [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const total = good.reduce((a, [, v]) => a + v, 0)
  let sum = 0
  const items = good.map(([name, value]): Ranked => {
    // The item that crosses 80% still belongs to the group that makes 80%.
    const before = sum / total
    sum += value
    return { name, value, share: value / total, running: sum / total, grade: before < 0.8 - 1e-9 ? 'A' : before < 0.95 - 1e-9 ? 'B' : 'C' }
  })
  return { items, total, dropped: m.size - good.length, skipped }
}
