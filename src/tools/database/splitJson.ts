/** Nested JSON → flat tables that link to each other. Pure. */
import type { Cell, Table } from '@/lib/data/types'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

export interface JsonTable extends Table {
  /** The table this one belongs to, and the column that points to it. */
  parent: { table: string; column: string } | null
}

export function jsonToTables(value: unknown, rootName = 'data'): JsonTable[] {
  let root: unknown = value
  let name = rootName
  // { "orders": [...] } is a wrapper round one list, so name the table after it.
  while (isObj(root)) {
    const lists = Object.entries(root).filter(([, v]) => Array.isArray(v) && v.some(isObj))
    if (lists.length === 1 && Object.values(root).every((v) => !isObj(v) && (!Array.isArray(v) || v === lists[0][1])) && Object.keys(root).length <= 4) [name, root] = lists[0]
    else break
  }
  if (!isObj(root) && !Array.isArray(root)) throw new Error('There is nothing to turn into a table. Paste an object or a list of objects.')

  interface Draft {
    name: string
    columns: Map<string, number>
    rows: Map<number, Cell>[]
    parent: JsonTable['parent']
    key: string
  }
  const drafts = new Map<string, Draft>()
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'value'

  const fill = (items: unknown[], path: string, parent: { draft: Draft } | null, parentIds: Cell[]) => {
    const objects = items.filter(isObj)
    let d = drafts.get(path)
    if (!d) {
      // Use the data's own id if every row has a different one.
      const ids = objects.map((o) => o.id)
      const good = !parent && ids.length === items.length && ids.every((v) => typeof v === 'string' || typeof v === 'number') && new Set(ids).size === ids.length
      const names = new Set(objects.flatMap(Object.keys).map(clean))
      let key = 'id'
      if (!good) while (names.has(key)) key = key === 'id' ? 'row_id' : `_${key}`
      d = { name: path, columns: new Map([[key, 0]]), rows: [], parent: null, key }
      drafts.set(path, d)
      if (parent) {
        let col = `${parent.draft.name.split('.').pop()}_id`
        while (names.has(col)) col = `_${col}`
        d.parent = { table: parent.draft.name, column: col }
        d.columns.set(col, 1)
      }
    }
    const draft = d
    const own = draft.key === 'id' && !parent && objects.length === items.length && objects.every((o) => o.id !== undefined && o.id !== null)
    const set = (row: Map<number, Cell>, col: string, v: Cell) => {
      if (!draft.columns.has(col)) draft.columns.set(col, draft.columns.size)
      row.set(draft.columns.get(col)!, v)
    }
    const children = new Map<string, { items: unknown[]; ids: Cell[] }>()
    items.forEach((item, i) => {
      const row = new Map<number, Cell>()
      const id: Cell = own ? ((item as Obj).id as Cell) : draft.rows.length + 1
      row.set(0, id)
      if (parent) row.set(1, parentIds[i])
      draft.rows.push(row)
      const walk = (o: Obj, prefix: string) => {
        for (const [k, v] of Object.entries(o)) {
          const col = clean(prefix + k)
          if (own && !prefix && k === 'id') continue
          if (isObj(v)) walk(v, `${col}_`)
          else if (Array.isArray(v)) {
            const c = children.get(col) ?? { items: [], ids: [] }
            for (const x of v) {
              c.items.push(x)
              c.ids.push(id)
            }
            children.set(col, c)
          } else set(row, col, v === undefined ? null : (v as Cell))
        }
      }
      if (isObj(item)) walk(item, '')
      else set(row, 'value', Array.isArray(item) ? JSON.stringify(item) : (item as Cell))
    })
    for (const [col, c] of children) if (c.items.length) fill(c.items, `${path}_${col}`, { draft }, c.ids)
  }
  fill(Array.isArray(root) ? root : [root], clean(name), null, [])
  return [...drafts.values()].map((d) => ({ name: d.name, parent: d.parent, columns: [...d.columns.keys()], rows: d.rows.map((r) => Array.from({ length: d.columns.size }, (_, i) => r.get(i) ?? null)) }))
}
