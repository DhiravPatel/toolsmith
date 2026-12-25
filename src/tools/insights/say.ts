/** Numbers in words. Pure. */
import { formatNumber } from '@/lib/format'

export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'None'
  const a = Math.abs(n)
  return formatNumber(Number(a >= 1000 ? n.toFixed(0) : a >= 10 ? n.toFixed(1) : a >= 1 || a === 0 ? n.toFixed(2) : n.toPrecision(3)))
}
export const pct = (x: number, digits = 1): string => `${Number((x * 100).toFixed(Math.abs(x) >= 0.995 ? 0 : digits))}%`
export const signed = (n: number, f: (n: number) => string = num): string => (n > 0 ? `+${f(n)}` : n < 0 ? `−${f(-n)}` : f(0))
export const short = (v: unknown): string => (typeof v === 'number' ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v) : String(v))
export const chance = (p: number): string => (p < 0.001 ? 'less than 0.1%' : pct(p))
export const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
