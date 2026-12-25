/** Made-up data with patterns worth finding. The same every time. */
import type { Cell, Table } from '@/lib/data/types'
import { DAY, isoDay } from './when'

function random(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const GOODS: [string, string, number][] = [
  ['Coffee beans', 'Coffee', 14], ['Paper filters', 'Coffee', 4], ['Hand grinder', 'Equipment', 65], ['Pour-over cone', 'Equipment', 22], ['Green tea', 'Tea', 9], ['Black tea', 'Tea', 8],
  ['Teapot', 'Equipment', 38], ['Travel mug', 'Accessories', 24], ['Biscuits', 'Food', 5], ['Honey', 'Food', 7], ['Gift card', 'Other', 30], ['Milk frother', 'Equipment', 29],
]
const COUNTRIES = ['India', 'Germany', 'France', 'Spain', 'Japan']

/** Two and a half years of a small coffee shop: growth, a December peak, and a fall in Germany in the last month. */
export function shopExample(): Table {
  const rnd = random(7)
  const rows: Cell[][] = []
  const [from, to] = [Date.UTC(2024, 0, 1), Date.UTC(2026, 5, 30)]
  const people: { id: string; country: string; channel: string; keen: number; last: number }[] = []
  let order = 5000
  const buy = (p: (typeof people)[number], day: number) => {
    p.last = day
    order++
    const goods = new Set<number>([Math.min(GOODS.length - 1, Math.floor(rnd() ** 1.9 * GOODS.length))])
    if (goods.has(0) && rnd() < 0.55) goods.add(1)
    if (goods.has(3) && rnd() < 0.5) goods.add(1)
    if ((goods.has(4) || goods.has(5)) && rnd() < 0.4) goods.add(9)
    if (rnd() < 0.3) goods.add(Math.floor(rnd() * GOODS.length))
    const days = 1 + Math.floor(rnd() * 5 + (p.country === 'Japan' ? 4 : 0))
    const rating = Math.max(1, Math.min(5, Math.round(5.4 - days * 0.42 + (rnd() - 0.5) * 1.6)))
    for (const g of goods) {
      const [product, category, price] = GOODS[g]
      const quantity = rnd() < 0.004 ? 40 + Math.floor(rnd() * 40) : 1 + Math.floor(rnd() ** 3 * 4)
      rows.push([order, isoDay(day), p.id, p.country, p.channel, product, category, quantity, quantity * price, days, rating])
    }
  }
  for (let day = from; day <= to; day += DAY) {
    const t = (day - from) / (to - from)
    const d = new Date(day)
    const month = d.getUTCMonth()
    const busy = (month === 11 ? 1.9 : month === 10 ? 1.35 : month === 7 ? 0.75 : 1) * (d.getUTCDay() % 6 === 0 ? 1.3 : 0.9)
    const slump = day >= Date.UTC(2026, 5, 1)
    for (let i = rnd() * (1 + t) * busy; i > 0.55; i--) {
      const p = { id: `customer${String(people.length + 1).padStart(4, '0')}`, country: COUNTRIES[Math.floor(rnd() ** 1.4 * 5)], channel: rnd() < 0.62 ? 'Online' : rnd() < 0.7 ? 'Shop' : 'Phone', keen: rnd() ** 2.2, last: day }
      if (slump && p.country === 'Germany') continue
      people.push(p)
      buy(p, day)
    }
    for (const p of people) {
      const cold = Math.exp(-(day - p.last) / DAY / 110)
      if (p.last !== day && rnd() < 0.03 * p.keen * cold * busy * (slump && p.country === 'Germany' ? 0.15 : 1)) buy(p, day)
    }
  }
  return { name: 'coffee_shop', columns: ['order_id', 'order_date', 'customer', 'country', 'channel', 'product', 'category', 'quantity', 'amount', 'delivery_days', 'rating'], rows }
}

export const EVENT_STEPS = ['Visited', 'Viewed product', 'Added to cart', 'Started checkout', 'Paid']
export function eventsExample(): Table {
  const rnd = random(11)
  const rows: Cell[][] = []
  const pass = [1, 0.68, 0.41, 0.62, 0.71]
  for (let i = 1; i <= 1800; i++) {
    let at = Date.UTC(2026, 2, 1) + Math.floor(rnd() * 28 * 24 * 60) * 60_000
    const device = rnd() < 0.6 ? 'Phone' : 'Computer'
    for (let s = 0; s < 5; s++) {
      if (rnd() > pass[s] * (s === 3 && device === 'Phone' ? 0.8 : 1)) break
      at += Math.floor(rnd() ** 2 * [1, 6, 25, 50, 9][s] * 60) * 1000
      rows.push([`visitor${i}`, EVENT_STEPS[s], new Date(at).toISOString().slice(0, 19), device])
    }
  }
  return { name: 'shop_events', columns: ['visitor', 'event', 'time', 'device'], rows }
}

export function testExample(): Table {
  const rnd = random(23)
  const rows = Array.from({ length: 6000 }, (_, i): Cell[] => {
    const variant = rnd() < 0.5 ? 'A (old page)' : 'B (new page)'
    const bought = rnd() < (variant[0] === 'A' ? 0.112 : 0.139)
    return [`visitor${i + 1}`, variant, rnd() < 0.6 ? 'Phone' : 'Computer', bought ? 'Yes' : 'No', bought ? Math.round((18 + rnd() ** 2 * 90) * 100) / 100 : 0]
  })
  return { name: 'page_test', columns: ['visitor', 'variant', 'device', 'bought', 'spent'], rows }
}
