/** Which items are bought together more than chance would explain? Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'

export interface Pair {
  a: string
  b: string
  /** Baskets with both. */
  both: number
  /** Of baskets with a, the share that also has b, and the other way round. */
  aToB: number
  bToA: number
  /** Times more often than if the two had nothing to do with each other. */
  lift: number
}
export interface Baskets {
  pairs: Pair[]
  baskets: number
  /** Baskets with two or more different items. */
  mixed: number
  items: number
  skipped: number
  huge: number
}
const MAX_ITEMS = 100

export function findPairs(t: Table, o: { basket: number; item: number; least: number }): Baskets {
  const names: string[] = []
  const ids = new Map<string, number>()
  const baskets = new Map<string, Set<number>>()
  let skipped = 0
  for (const r of t.rows) {
    if (isEmpty(r[o.basket] ?? null) || isEmpty(r[o.item] ?? null)) {
      skipped++
      continue
    }
    const name = cellText(r[o.item]).trim()
    let id = ids.get(name)
    if (id === undefined) {
      id = names.length
      ids.set(name, id)
      names.push(name)
    }
    const key = cellText(r[o.basket])
    const b = baskets.get(key)
    if (b) b.add(id)
    else baskets.set(key, new Set([id]))
  }
  const single = new Float64Array(names.length)
  for (const b of baskets.values()) for (const i of b) single[i]++
  const count = new Map<number, number>()
  let [mixed, huge] = [0, 0]
  for (const b of baskets.values()) {
    if (b.size < 2) continue
    mixed++
    if (b.size > MAX_ITEMS) {
      huge++
      continue
    }
    // An item seen fewer times than the limit can't be in a pair that reaches it.
    const list = [...b].filter((i) => single[i] >= o.least).sort((x, y) => x - y)
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const k = list[i] * names.length + list[j]
        count.set(k, (count.get(k) ?? 0) + 1)
      }
  }
  const n = baskets.size
  const pairs = [...count].filter(([, c]) => c >= o.least).map(([k, both]): Pair => {
    let [a, b] = [Math.floor(k / names.length), k % names.length]
    // Put the rarer item first: "of the people who buy it, this many also buy the other" says more.
    if (single[a] > single[b]) [a, b] = [b, a]
    return { a: names[a], b: names[b], both, aToB: both / single[a], bToA: both / single[b], lift: (both * n) / (single[a] * single[b]) }
  })
  return { pairs: pairs.sort((x, y) => y.lift - x.lift || y.both - x.both), baskets: n, mixed, items: names.length, skipped, huge }
}
