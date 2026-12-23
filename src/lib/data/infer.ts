import type { Cell, ColumnType, Table } from './types'

const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/
const LEADING_ZERO = /^[-+]?0\d/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/
const BOOL = /^(true|false)$/i

/** Is this string a plain number that can be safely converted (no leading zeros like ZIP codes)? */
export function isNumeric(s: string): boolean {
  return NUM.test(s) && !LEADING_ZERO.test(s)
}

export function isEmpty(v: Cell): boolean {
  return v === null || v === ''
}

/** Infer a column's type from up to `sample` non-empty values. */
export function inferColumnType(rows: Cell[][], col: number, sample = 5000): ColumnType {
  let seen = 0
  let nums = 0
  let ints = 0
  let bools = 0
  let dates = 0
  for (let i = 0; i < rows.length && seen < sample; i++) {
    const v = rows[i][col]
    if (isEmpty(v)) continue
    seen++
    if (typeof v === 'number') {
      nums++
      if (Number.isInteger(v)) ints++
    } else if (typeof v === 'boolean') bools++
    else {
      const s = String(v).trim()
      if (isNumeric(s)) {
        nums++
        if (/^[-+]?\d+$/.test(s)) ints++
      } else if (BOOL.test(s)) bools++
      else if (ISO_DATE.test(s)) dates++
    }
  }
  if (seen === 0) return 'empty'
  if (nums === seen) return ints === seen ? 'integer' : 'number'
  if (bools === seen) return 'boolean'
  if (dates === seen) return 'date'
  return 'text'
}

export function inferTypes(table: Table): ColumnType[] {
  return table.columns.map((_, i) => inferColumnType(table.rows, i))
}

/**
 * Convert numeric-looking text columns to real numbers, in place.
 * Columns with any non-numeric value (or leading zeros) stay text.
 */
export function coerceNumbers(table: Table): Table {
  const types = inferTypes(table)
  types.forEach((t, c) => {
    if (t !== 'number' && t !== 'integer') return
    for (const row of table.rows) {
      const v = row[c]
      if (typeof v === 'string') row[c] = v.trim() === '' ? null : Number(v)
    }
  })
  return table
}

/** Compare two cells for sorting: nulls last, numbers numerically, text naturally. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export function compareCells(a: Cell, b: Cell): number {
  const ae = isEmpty(a)
  const be = isEmpty(b)
  if (ae || be) return ae && be ? 0 : ae ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  return collator.compare(String(a), String(b))
}

/** Make column names unique and non-empty ("", "a", "a" → "column_1", "a", "a_2"). */
export function uniqueColumns(names: unknown[]): string[] {
  const used = new Map<string, number>()
  return names.map((raw, i) => {
    let name = raw === null || raw === undefined || String(raw).trim() === '' ? `column_${i + 1}` : String(raw).trim()
    const n = used.get(name) ?? 0
    used.set(name, n + 1)
    if (n > 0) {
      let k = n + 1
      while (used.has(`${name}_${k}`)) k++
      name = `${name}_${k}`
      used.set(name, 1)
    }
    return name
  })
}

/** Display a cell as text. */
export function cellText(v: Cell): string {
  if (v === null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  return String(v)
}
