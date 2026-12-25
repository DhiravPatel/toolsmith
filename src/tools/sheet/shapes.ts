/** Change the shape of a table: columns to rows, rows to columns, or flip it. Pure. */
import { cellText, isEmpty, uniqueColumns } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'

/** Wide → long: the chosen columns become one name column and one value column. */
export function unpivot(t: Table, columns: number[], names: { name: string; value: string }, skipEmpty: boolean): Table {
  if (!columns.length) throw new Error('Choose the columns to turn into rows.')
  const keep = t.columns.map((_, i) => i).filter((i) => !columns.includes(i))
  const rows: Cell[][] = []
  for (const r of t.rows)
    for (const c of columns) {
      const v = r[c] ?? null
      if (skipEmpty && isEmpty(v)) continue
      rows.push([...keep.map((i) => r[i] ?? null), t.columns[c], v])
    }
  return { name: `${t.name}_long`, columns: uniqueColumns([...keep.map((i) => t.columns[i]), names.name.trim() || 'name', names.value.trim() || 'value']), rows }
}

export type Clash = 'first' | 'last' | 'sum' | 'count' | 'join'
export const MAX_NEW_COLUMNS = 500

/** Long → wide: each different value in `nameCol` becomes a column. */
export function widen(t: Table, nameCol: number, valueCol: number, clash: Clash): { table: Table; clashes: number } {
  if (nameCol === valueCol) throw new Error('Choose two different columns for the new headings and their values.')
  const keep = t.columns.map((_, i) => i).filter((i) => i !== nameCol && i !== valueCol)
  const heads = new Map<string, number>()
  const groups = new Map<string, { key: Cell[]; cells: Map<number, Cell[]> }>()
  for (const r of t.rows) {
    const h = isEmpty(r[nameCol] ?? null) ? '(empty)' : cellText(r[nameCol])
    if (!heads.has(h)) {
      if (heads.size >= MAX_NEW_COLUMNS) throw new Error(`${t.columns[nameCol]} has more than ${MAX_NEW_COLUMNS} different values, which is too many columns. Choose a column with fewer.`)
      heads.set(h, heads.size)
    }
    const key = keep.map((i) => r[i] ?? null)
    const id = JSON.stringify(key)
    let g = groups.get(id)
    if (!g) groups.set(id, (g = { key, cells: new Map() }))
    const c = heads.get(h)!
    const list = g.cells.get(c)
    if (list) list.push(r[valueCol] ?? null)
    else g.cells.set(c, [r[valueCol] ?? null])
  }
  let clashes = 0
  const merge = (v: Cell[] | undefined): Cell => {
    if (!v) return clash === 'count' ? 0 : null
    if (v.length > 1) clashes++
    const full = v.filter((x) => !isEmpty(x))
    switch (clash) {
      case 'first': return v[0]
      case 'last': return v.at(-1)!
      case 'count': return full.length
      case 'join': return full.map(cellText).join(', ') || null
      case 'sum': {
        const n = full.map(Number).filter((x) => !Number.isNaN(x))
        return n.length ? Number(n.reduce((a, b) => a + b, 0).toFixed(10)) : null
      }
    }
  }
  const rows = [...groups.values()].map((g) => [...g.key, ...[...heads.values()].map((i) => merge(g.cells.get(i)))])
  return { table: { name: `${t.name}_wide`, columns: uniqueColumns([...keep.map((i) => t.columns[i]), ...heads.keys()]), rows }, clashes }
}

/** Rows become columns. The first column supplies the new headings. */
export function flip(t: Table): Table {
  if (t.rows.length > MAX_NEW_COLUMNS) throw new Error(`This table has ${t.rows.length.toLocaleString('en-US')} rows, and each would become a column. Flip works with up to ${MAX_NEW_COLUMNS} rows.`)
  return {
    name: `${t.name}_flipped`,
    columns: uniqueColumns([t.columns[0] ?? 'name', ...t.rows.map((r, i) => (isEmpty(r[0] ?? null) ? `row_${i + 1}` : cellText(r[0])))]),
    rows: t.columns.slice(1).map((c, i) => [c, ...t.rows.map((r) => r[i + 1] ?? null)]),
  }
}

/** Columns that look like the same measure repeated: months, years, Q1–Q4 or a shared start. */
export function guessWide(columns: string[]): number[] {
  const kind = (c: string) => (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(c) && c.length < 16 ? 'month' : /^(q[1-4]\b|\d{4}($|[-_ ]))/i.test(c) ? 'period' : /^(.*?)[ _-]?\d+$/.exec(c)?.[1].toLowerCase() || null)
  const groups = new Map<string, number[]>()
  columns.forEach((c, i) => {
    const k = kind(c)
    if (k) groups.set(k, [...(groups.get(k) ?? []), i])
  })
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0]
  return best?.length >= 2 ? best : []
}
