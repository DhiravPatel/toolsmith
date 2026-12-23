/** A single spreadsheet cell. Dates are kept as ISO strings. */
export type Cell = string | number | boolean | null

/** An in-memory table: the unit every data tool works with. */
export interface Table {
  name: string
  columns: string[]
  rows: Cell[][]
}

export type ColumnType = 'number' | 'integer' | 'boolean' | 'date' | 'text' | 'empty'

export interface Dataset extends Table {
  id: string
  /** Original file name (or tool that produced it). */
  source: string
  createdAt: number
}
