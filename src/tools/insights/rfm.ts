/** Group customers by how recently and how often they buy (RFM). Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'
import { DAY, isoDay, parseWhen } from './when'

export const SEGMENTS = [
  { id: 'best', name: 'Best customers', about: 'Buy often, and bought recently.', idea: 'Thank them, and show them new things first.' },
  { id: 'loyal', name: 'Regulars', about: 'Buy fairly often, and are still active.', idea: 'Suggest related products or a loyalty offer.' },
  { id: 'new', name: 'New or occasional', about: 'Bought recently, but not often.', idea: 'Help them to a second order soon.' },
  { id: 'risk', name: 'Slipping away', about: 'Used to buy often, but not lately.', idea: 'Contact them now: this is where most value can be saved.' },
  { id: 'quiet', name: 'Gone quiet', about: 'Bought little, and long ago.', idea: 'Try one cheap reminder, then stop.' },
] as const
export type SegmentId = (typeof SEGMENTS)[number]['id']

export interface Customer {
  name: string
  /** Days before the last date in the file. */
  days: number
  last: number
  orders: number
  spent: number
  scores: [recent: number, often: number, spent: number]
  segment: SegmentId
}

/** 1 to 5 by position. Equal values always get the same score. */
function score(values: number[]): (v: number) => number {
  const s = Float64Array.from(values).sort()
  return (v) => {
    let [lo, hi] = [0, s.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (s[mid] < v) lo = mid + 1
      else hi = mid
    }
    return Math.min(5, Math.floor((5 * lo) / s.length) + 1)
  }
}

export function segmentOf(recent: number, often: number): SegmentId {
  if (recent >= 3) return often >= 4 ? (recent >= 4 ? 'best' : 'loyal') : often === 3 ? 'loyal' : 'new'
  return often >= 3 ? 'risk' : 'quiet'
}

/** `order` set: rows with the same order number count as one order. */
export function groupCustomers(t: Table, o: { person: number; date: number; amount: number | null; order: number | null }): { customers: Customer[]; skipped: number; until: number } {
  const m = new Map<string, { name: string; last: number; n: number; orders: Set<string> | null; spent: number }>()
  let [skipped, until] = [0, -Infinity]
  for (const r of t.rows) {
    const at = parseWhen(r[o.date])
    const who = r[o.person] ?? null
    if (at === null || isEmpty(who)) {
      skipped++
      continue
    }
    const day = Math.floor(at / DAY) * DAY
    until = Math.max(until, day)
    const name = cellText(who).trim()
    let c = m.get(name.toLowerCase())
    if (!c) m.set(name.toLowerCase(), (c = { name, last: day, n: 0, orders: o.order === null ? null : new Set(), spent: 0 }))
    c.last = Math.max(c.last, day)
    c.n++
    c.orders?.add(cellText(r[o.order!] ?? null))
    if (o.amount !== null) c.spent += toNumber(r[o.amount] ?? null) ?? 0
  }
  const list = [...m.values()].map((c) => ({ ...c, count: c.orders ? c.orders.size : c.n }))
  const [r, f, s] = [score(list.map((c) => c.last)), score(list.map((c) => c.count)), score(list.map((c) => c.spent))]
  const customers = list.map((c): Customer => {
    const scores: Customer['scores'] = [r(c.last), f(c.count), s(c.spent)]
    return { name: c.name, days: Math.round((until - c.last) / DAY), last: c.last, orders: c.count, spent: c.spent, scores, segment: segmentOf(scores[0], scores[1]) }
  })
  return { customers: customers.sort((a, b) => b.spent - a.spent || b.orders - a.orders), skipped, until }
}

export function customerTable(list: Customer[], name: string): Table {
  return { name, columns: ['customer', 'group', 'last_order', 'days_since', 'orders', 'spent', 'recent_score', 'often_score', 'spent_score'], rows: list.map((c) => [c.name, SEGMENTS.find((s) => s.id === c.segment)!.name, isoDay(c.last), c.days, c.orders, Math.round(c.spent * 100) / 100, ...c.scores]) }
}
