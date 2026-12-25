/** Look for common mistakes and slow patterns in SQL. Reads structure, not your data. Pure. */
import { tokenize } from './ddl'

export type Level = 'danger' | 'warning' | 'tip'
export interface Issue {
  level: Level
  line: number
  title: string
  advice: string
  /** The code it is about. */
  code: string
}

type Tok = ReturnType<typeof tokenize>[number]
type Node = Tok | { k: 'group'; v: '('; start: number; end: number; items: Node[] }

const CLAUSES = ['select', 'from', 'where', 'group', 'having', 'order', 'limit', 'offset', 'fetch', 'set', 'returning', 'values', 'window']
const COMPARE = new Set(['=', '<', '>', '!'])

export function checkSql(sql: string): Issue[] {
  const issues: Issue[] = []
  const lineOf = (pos: number) => sql.slice(0, pos).split('\n').length
  const snippet = (a: number, b: number) => {
    const s = sql.slice(a, b).replace(/\s+/g, ' ').trim()
    return s.length > 90 ? `${s.slice(0, 89)}…` : s
  }
  const add = (level: Level, from: Node, to: Node, title: string, advice: string) => {
    const x = { level, line: lineOf(from.start), title, advice, code: snippet(from.start, to.end) }
    if (!issues.some((i) => i.title === title && i.line === x.line && i.code === x.code)) issues.push(x)
  }
  const is = (n: Node | undefined, ...w: string[]) => n?.k === 'word' && w.includes(n.v.toLowerCase())
  const p = (n: Node | undefined, v: string) => n?.k === 'punct' && n.v === v
  const isName = (n: Node | undefined) => n?.k === 'word' || n?.k === 'quoted'

  /** Nest brackets, so a subquery never mixes with the query around it. */
  const nest = (tokens: Tok[]): Node[] => {
    const root: Node[] = []
    const stack: { open: Tok; items: Node[] }[] = []
    let here = root
    for (const t of tokens) {
      if (p(t, '(')) {
        stack.push({ open: t, items: here })
        here = []
      } else if (p(t, ')')) {
        const s = stack.pop()
        if (!s) {
          add('danger', t, t, 'There is a “)” without a “(”', 'Remove it, or add the missing bracket.')
          continue
        }
        s.items.push({ k: 'group', v: '(', start: s.open.start, end: t.end, items: here })
        here = s.items
      } else here.push(t)
    }
    for (const s of stack.reverse()) {
      add('danger', s.open, s.open, 'A “(” is never closed', 'Add the missing “)”.')
      s.items.push({ k: 'group', v: '(', start: s.open.start, end: s.open.end, items: here })
      here = s.items
    }
    return root
  }

  /** Include the whole name before position i, such as o.created_at. */
  const nameStart = (part: Node[], i: number) => {
    while (i > 1 && p(part[i - 1], '.')) i -= 2
    return part[Math.max(0, i)]
  }

  const condition = (part: Node[], leftJoined: Set<string>, inWhere: boolean) => {
    let and = false
    let or = false
    let between = false
    part.forEach((n, i) => {
      const next = part[i + 1]
      if (n.k === 'group') condition(n.items, leftJoined, inWhere)
      if (is(n, 'between')) between = true
      if (is(n, 'and')) {
        if (between) between = false
        else and = true
      }
      if (is(n, 'or')) or = true
      if (is(next, 'null') && (p(n, '=') || (p(n, '>') && p(part[i - 1], '<')))) add('danger', nameStart(part, i - (p(part[i - 1], '!') || p(part[i - 1], '<') ? 2 : 1)), next, 'Comparing with NULL never matches', `Use ${p(n, '=') && !p(part[i - 1], '!') ? 'IS NULL' : 'IS NOT NULL'} instead.`)
      if (is(n, 'not') && is(next, 'in') && part[i + 2]?.k === 'group' && is((part[i + 2] as { items: Node[] }).items[0], 'select')) add('warning', n, part[i + 2], 'NOT IN returns nothing if the subquery has a NULL', 'Use NOT EXISTS, or add WHERE … IS NOT NULL inside the subquery.')
      if (is(n, 'like', 'ilike') && next?.k === 'string' && /^[%_]/.test(next.v)) add('tip', nameStart(part, i - 1), next, 'A search that starts with a wildcard can’t use a normal index', 'On a large table, use full-text search, or a trigram index in PostgreSQL.')
      if (is(n, 'between') && next?.k === 'string' && part[i + 3]?.k === 'string' && [next.v, part[i + 3].v].every((s) => /^\d{4}-\d\d-\d\d$/.test(s))) add('tip', nameStart(part, i - 1), part[i + 3], 'BETWEEN misses most of the last day if the column has a time', `Use >= '${next.v}' and < the day after '${part[i + 3].v}'.`)
      if (inWhere && n.k === 'word' && next?.k === 'group' && next.items.length && isName(next.items[0]) && !is(next.items[0], 'select') && /^(lower|upper|date|year|month|day|trim|substr|substring|cast|coalesce|ifnull|isnull|date_trunc|to_char|convert)$/i.test(n.v) && (COMPARE.has(part[i + 2]?.v ?? '') || is(part[i + 2], 'in', 'like', 'between')))
        add('tip', n, next, `${n.v.toUpperCase()}() on a column stops a normal index being used`, 'Compare the plain column instead, such as a date range, or add an index on this exact expression.')
      if (inWhere && isName(n) && leftJoined.has(n.v.toLowerCase()) && p(next, '.') && !is(part[i + 3], 'is') && !part.slice(i).some((x, j) => is(x, 'or') && j < 12) && !part.slice(Math.max(0, i - 12), i).some((x) => is(x, 'or'))) add('warning', n, part[Math.min(part.length - 1, i + 4)], `This filter undoes the LEFT JOIN on ${n.v}`, 'Rows without a match are NULL here, so they are removed. Move the condition into the ON part, or use a plain JOIN.')
    })
    if (and && or) add('warning', part[0], part.at(-1)!, 'AND and OR are mixed without brackets', 'AND is worked out before OR. Add brackets to show what you mean.')
  }

  const query = (nodes: Node[], ctx: { exists: boolean; ordered: boolean }) => {
    if (!nodes.length) return
    // Each side of a UNION is its own query.
    const at = nodes.findIndex((n) => is(n, 'union', 'intersect', 'except', 'minus'))
    if (at >= 0) {
      if (is(nodes[at], 'union') && !is(nodes[at + 1], 'all', 'distinct')) add('tip', nodes[at], nodes[at], 'UNION also removes duplicate rows', 'If you don’t need that, UNION ALL is faster.')
      query(nodes.slice(0, at), ctx)
      const rest = nodes.slice(at + 1)
      query(is(rest[0], 'all', 'distinct') ? rest.slice(1) : rest, { ...ctx, ordered: true })
      return
    }
    nodes.forEach((n, i) => {
      if (n.k === 'group') {
        if (is(n.items[0], 'select', 'with')) query(n.items, { exists: is(nodes[i - 1], 'exists'), ordered: false })
        else nestedOnly(n.items)
      }
    })
    const verb = nodes.findIndex((n) => is(n, 'select', 'update', 'delete', 'insert', 'merge', 'drop', 'truncate', 'create', 'alter'))
    if (verb < 0) return
    const v = nodes[verb].v.toLowerCase()
    const end = nodes.at(-1)!
    const start = nodes[verb]
    if (v === 'drop' && is(nodes[verb + 1], 'table', 'database', 'schema', 'column')) return add('danger', start, end, `This deletes a ${nodes[verb + 1].v.toLowerCase()} and everything in it`, 'Make sure you have a backup.')
    if (v === 'truncate') return add('danger', start, end, 'This deletes every row in the table', 'Make sure you have a backup.')
    if (v === 'create' || v === 'alter') return
    const pos = (w: string, from = verb) => nodes.findIndex((n, i) => i >= from && is(n, w))
    const part = (w: string): Node[] => {
      const a = pos(w)
      if (a < 0) return []
      const b = nodes.findIndex((n, i) => i > a && is(n, ...CLAUSES) && !(is(n, 'set') && w !== 'from'))
      return nodes.slice(a + 1, b < 0 ? undefined : b)
    }
    const where = part('where')
    if ((v === 'update' || v === 'delete') && !where.length) add('danger', start, end, `${v.toUpperCase()} without WHERE changes every row`, 'Add a WHERE, or run it as a SELECT first to see what it matches.')
    if (v === 'insert' && isName(nodes[verb + 2]) && is(nodes.slice(verb + 3).find((n) => n.k !== 'quoted' && !p(n, '.')), 'values', 'select')) add('tip', start, nodes[verb + 2], 'INSERT without column names breaks when the table changes', 'List the columns after the table name.')

    // Joins
    const from = part('from')
    const left = new Set<string>()
    let joins = 0
    from.forEach((n, i) => {
      if (!is(n, 'join')) return
      joins++
      let j = i + 1
      if (is(from[j], 'lateral')) j++
      let alias = from[j]
      while (p(from[j + 1], '.')) alias = from[(j += 2)]
      j++
      if (is(from[j], 'as')) j++
      if (isName(from[j]) && !is(from[j], 'on', 'using', 'join', 'left', 'right', 'inner', 'cross', 'full', 'natural')) alias = from[j++]
      const before = from.slice(Math.max(0, i - 2), i)
      if (before.some((x) => is(x, 'left')) && alias && isName(alias)) left.add(alias.v.toLowerCase())
      const stop = from.findIndex((x, k) => k >= j && is(x, 'join'))
      if (!before.some((x) => is(x, 'cross', 'natural')) && !from.slice(j, stop < 0 ? undefined : stop).some((x) => is(x, 'on', 'using'))) add('danger', n, from[Math.min(j, from.length - 1)], 'This JOIN has no ON', 'Without it, every row is paired with every other row, or the query fails. Say which columns match.')
    })
    from.forEach((n, i) => {
      if (is(n, 'on')) {
        const stop = from.findIndex((x, k) => k > i && is(x, 'join', 'left', 'right', 'inner', 'cross', 'full', 'natural'))
        condition(from.slice(i + 1, stop < 0 ? undefined : stop), left, false)
      }
    })
    const comma = from.find((n, i) => p(n, ',') && !is(from[i + 1], 'lateral', 'unnest', 'json_each', 'generate_series'))
    if (comma && v === 'select') add(where.length ? 'tip' : 'warning', from[0], from.at(-1)!, where.length ? 'Tables are joined with commas' : 'Every row is paired with every other row', 'Use JOIN … ON, so a missing condition is easy to spot.')
    if (where.length) condition(where, left, true)
    const having = part('having')
    if (having.length) condition(having, left, false)

    if (v !== 'select') return
    const cols = part('select')
    const star = cols.find((n, i) => p(n, '*') && (i === 0 || p(cols[i - 1], ',') || p(cols[i - 1], '.') || is(cols[i - 1], 'distinct', 'all')))
    if (star && !ctx.exists) add('tip', start, star, 'SELECT * reads every column', 'List the columns you need. The query does less work and won’t break when columns are added.')
    if (p(cols.at(-1), ',')) add('danger', cols.at(-1)!, cols.at(-1)!, 'There is an extra comma at the end of the column list', 'Remove it.')
    if (is(cols[0], 'distinct') && joins) add('tip', start, cols[0], 'DISTINCT after a JOIN can hide a wrong join', 'Check that the join does not repeat rows. EXISTS is often clearer and faster.')
    const limit = pos('limit')
    const order = part('order')
    if (limit >= 0 && !order.length && !ctx.ordered && !(nodes[limit + 1]?.v === '1' && where.length)) add('warning', nodes[limit], nodes[Math.min(limit + 1, nodes.length - 1)], 'LIMIT without ORDER BY can return different rows each time', 'Add an ORDER BY to say which rows come first.')
    const offset = pos('offset')
    if (offset >= 0 && Number(nodes[offset + 1]?.v) >= 10_000) add('tip', nodes[offset], nodes[offset + 1], 'A large OFFSET reads and throws away all the earlier rows', 'Remember the last value on each page, and use WHERE id > that value.')
    if (order.some((n, i) => is(n, 'rand', 'random', 'newid') && order[i + 1]?.k === 'group')) add('tip', order[0], order.at(-1)!, 'Random order sorts the whole table', 'On a large table, pick random ids first, or use TABLESAMPLE.')
  }
  const nestedOnly = (items: Node[]) => {
    items.forEach((n, i) => {
      if (n.k !== 'group') return
      if (is(n.items[0], 'select', 'with')) query(n.items, { exists: is(items[i - 1], 'exists'), ordered: false })
      else nestedOnly(n.items)
    })
  }

  let current: Tok[] = []
  for (const t of [...tokenize(sql), null]) {
    if (t && !p(t, ';')) current.push(t)
    else if (current.length) {
      query(nest(current), { exists: false, ordered: false })
      current = []
    }
  }
  const rank: Record<Level, number> = { danger: 0, warning: 1, tip: 2 }
  return issues.sort((a, b) => rank[a.level] - rank[b.level] || a.line - b.line)
}
