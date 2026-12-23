import type { Cell, Table } from './types'

/** Deterministic PRNG so the sample is the same every time. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COUNTRIES = ['United States', 'United Kingdom', 'Germany', 'India', 'Japan', 'Brazil', 'Canada', 'France', 'Australia', 'Spain']
const PRODUCTS: [string, string, number][] = [
  ['Laptop Pro 14', 'Electronics', 1499],
  ['Wireless Mouse', 'Accessories', 39],
  ['Mechanical Keyboard', 'Accessories', 129],
  ['4K Monitor', 'Electronics', 549],
  ['USB-C Hub', 'Accessories', 59],
  ['Noise-cancelling Headphones', 'Audio', 299],
  ['Webcam HD', 'Electronics', 89],
  ['Desk Lamp', 'Office', 45],
  ['Ergonomic Chair', 'Office', 399],
  ['Portable SSD 1TB', 'Storage', 119],
]
const CHANNELS = ['Online', 'Retail', 'Partner']
const STATUSES = ['Delivered', 'Delivered', 'Delivered', 'Shipped', 'Processing', 'Returned']

/** A realistic orders table for trying the data tools. */
export function sampleOrders(n = 2500): Table {
  const rnd = mulberry32(42)
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
  const rows: Cell[][] = []
  const start = Date.UTC(2025, 0, 1)
  for (let i = 0; i < n; i++) {
    const [product, category, price] = pick(PRODUCTS)
    const qty = 1 + Math.floor(rnd() * (category === 'Accessories' ? 5 : 2))
    const discount = rnd() < 0.25 ? Math.round(rnd() * 20) / 100 : 0
    const date = new Date(start + Math.floor(rnd() * 365) * 86400000).toISOString().slice(0, 10)
    rows.push([
      10001 + i,
      date,
      pick(COUNTRIES),
      pick(CHANNELS),
      product,
      category,
      qty,
      price,
      discount,
      Math.round(qty * price * (1 - discount) * 100) / 100,
      pick(STATUSES),
      `customer${Math.floor(rnd() * 900) + 100}@example.com`,
    ])
  }
  return {
    name: 'sample_orders',
    columns: ['order_id', 'order_date', 'country', 'channel', 'product', 'category', 'quantity', 'unit_price', 'discount', 'total', 'status', 'customer_email'],
    rows,
  }
}
