import { cellText } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'

/** A part of a split: a contiguous range or an explicit list of row indices. */
export interface Part {
  name: string
  /** Group value for "by column" splits. */
  key?: string
  start?: number
  end?: number
  indices?: number[]
  rows: number
}

export const GROUP_WARN = 500

const slug = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'empty'

/** Split into chunks of `size` rows (each part keeps the header). */
export function chunkParts(table: Table, size: number): Part[] {
  const n = table.rows.length
  const s = Math.max(1, Math.floor(size))
  const count = Math.max(1, Math.ceil(n / s))
  const width = String(count).length
  const parts: Part[] = []
  for (let p = 0; p < count; p++) {
    const start = p * s
    const end = Math.min(n, start + s)
    parts.push({ name: `${table.name}_part_${String(p + 1).padStart(width, '0')}`, start, end, rows: end - start })
  }
  return parts
}

/** One part per distinct value of a column, in first-appearance order. */
export function groupParts(table: Table, col: number, opts: { ignoreCase?: boolean; trim?: boolean } = {}): Part[] {
  const groups = new Map<string, { label: string; indices: number[] }>()
  const rows = table.rows
  for (let i = 0; i < rows.length; i++) {
    let label = cellText(rows[i][col] ?? null)
    if (opts.trim) label = label.trim()
    const key = opts.ignoreCase ? label.toLowerCase() : label
    const g = groups.get(key)
    if (g) g.indices.push(i)
    else groups.set(key, { label, indices: [i] })
  }
  const names = new Set<string>()
  const out: Part[] = []
  for (const { label, indices } of groups.values()) {
    const base = `${table.name}_${slug(label || '(empty)')}`
    let name = base
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base}_${n}`
    names.add(name.toLowerCase())
    out.push({ name, key: label, indices, rows: indices.length })
  }
  return out
}

/** Row indices of a part. */
export function partIndices(p: Part): number[] {
  if (p.indices) return p.indices
  return Array.from({ length: (p.end ?? 0) - (p.start ?? 0) }, (_, i) => (p.start ?? 0) + i)
}

/** Materialise a part as a table (rows shared with the source). */
export function partTable(table: Table, p: Part): Table {
  return { name: p.name, columns: table.columns, rows: p.indices ? p.indices.map((i) => table.rows[i]) : table.rows.slice(p.start, p.end) }
}
