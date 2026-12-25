/** Read PostgreSQL EXPLAIN output (text or JSON) and point at the slow parts. Pure. */
export interface PlanNode {
  type: string
  target: string | null
  cost: number | null
  estRows: number | null
  /** Rows across all loops. */
  rows: number | null
  loops: number
  /** Milliseconds including children, across all loops. */
  total: number | null
  /** Milliseconds spent in this step alone. */
  self: number | null
  details: [string, string][]
  children: PlanNode[]
}
export interface Plan {
  root: PlanNode
  planning: number | null
  execution: number | null
  analyzed: boolean
  findings: Finding[]
}
export interface Finding {
  node: PlanNode
  title: string
  advice: string
}

interface Raw {
  type: string
  target: string | null
  cost: number | null
  estRows: number | null
  actualRows: number | null
  time: number | null
  loops: number
  details: [string, string][]
  children: Raw[]
  workers: number | null
}

const num = (v: unknown): number | null => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !isNaN(Number(v)) ? Number(v) : null)

function fromJson(o: Record<string, unknown>): Raw {
  const s = (k: string) => (o[k] === undefined || o[k] === null ? null : String(o[k]))
  const rel = s('Relation Name')
  const alias = s('Alias')
  const target = rel ? `${rel}${alias && alias !== rel ? ` ${alias}` : ''}` : (s('CTE Name') ?? s('Function Name'))
  const index = s('Index Name')
  const skip = new Set(['Node Type', 'Plans', 'Relation Name', 'Alias', 'Startup Cost', 'Total Cost', 'Plan Rows', 'Plan Width', 'Actual Startup Time', 'Actual Total Time', 'Actual Rows', 'Actual Loops', 'Parent Relationship', 'Parallel Aware', 'Async Capable', 'Schema', 'Workers', 'Disabled'])
  const join = s('Join Type')
  const type = s('Node Type') ?? 'Step'
  return {
    type: `${o['Parallel Aware'] === true ? 'Parallel ' : ''}${type}${join && join !== 'Inner' ? ` (${join} join)` : ''}`,
    target: index ? `${target ? `${target} using ` : ''}${index}` : target,
    cost: num(o['Total Cost']), estRows: num(o['Plan Rows']), actualRows: num(o['Actual Rows']), time: num(o['Actual Total Time']), loops: num(o['Actual Loops']) ?? 1, workers: num(o['Workers Launched']),
    details: Object.entries(o).filter(([k, v]) => !skip.has(k) && v !== 0 && v !== false && typeof v !== 'object' || (Array.isArray(v) && k !== 'Plans' && k !== 'Workers')).map(([k, v]) => [k, Array.isArray(v) ? v.map(String).join(', ') : String(v)]),
    children: Array.isArray(o.Plans) ? (o.Plans as Record<string, unknown>[]).map(fromJson) : [],
  }
}

const HEAD = /^(.*?)\s+\(cost=([\d.]+)\.\.([\d.]+) rows=(\d+) width=\d+\)(?:\s+\((?:actual (?:time=([\d.]+)\.\.([\d.]+) )?rows=([\d.]+) loops=(\d+)|(never executed))\))?/
const HEAD_ACTUAL = /^(.*?)\s+\(actual (?:time=([\d.]+)\.\.([\d.]+) )?rows=([\d.]+) loops=(\d+)\)/

function fromText(text: string): { root: Raw; planning: number | null; execution: number | null } {
  let root: Raw | null = null
  let planning: number | null = null
  let execution: number | null = null
  const stack: { indent: number; node: Raw }[] = []
  for (const original of text.split(/\r?\n/)) {
    // pgAdmin wraps lines in quotes; psql tables add borders.
    const line = original.replace(/^\s?"(.*)"$/, '$1').replace(/^\s*\|(.*)\|\s*$/, '$1').replace(/\s*\+$/, '')
    const body = line.trim()
    if (!body || /^(QUERY PLAN|-+|\(\d+ rows?\))$/.test(body)) continue
    const p = /^Planning Time: ([\d.]+)/i.exec(body)
    const x = /^(?:Execution Time|Total runtime): ([\d.]+)/i.exec(body)
    if (p || x) {
      if (p) planning = Number(p[1])
      else execution = Number(x![1])
      continue
    }
    const arrow = line.indexOf('->')
    const indent = arrow >= 0 ? arrow : line.search(/\S/)
    const content = arrow >= 0 ? line.slice(arrow + 2).trim() : body
    const m = HEAD.exec(content)
    const a = m ? null : HEAD_ACTUAL.exec(content)
    if (m || a) {
      const label = (m ?? a)![1]
      const on = /^(.*?) (?:using (\S+) )?on (.+)$/.exec(label)
      const named = !on ? /^(CTE Scan|Subquery Scan|Function Scan) (?:on )?(.+)$/.exec(label) : null
      const node: Raw = {
        type: on?.[1] ?? named?.[1] ?? label, target: on ? `${on[3]}${on[2] ? ` using ${on[2]}` : ''}` : (named?.[2] ?? null),
        cost: m ? Number(m[3]) : null, estRows: m ? Number(m[4]) : null,
        actualRows: m ? (m[7] !== undefined ? Number(m[7]) : m[9] ? 0 : null) : Number(a![4]), time: m ? (m[6] !== undefined ? Number(m[6]) : m[9] ? 0 : null) : (num(a![3]) ?? null), loops: m ? (m[8] !== undefined ? Number(m[8]) : m[9] ? 0 : 1) : Number(a![5]), details: m?.[9] ? [['Note', 'Never executed']] : [], children: [], workers: null,
      }
      while (stack.length && stack.at(-1)!.indent >= indent) stack.pop()
      const parent = stack.at(-1)?.node
      if (parent) parent.children.push(node)
      else if (!root) root = node
      else continue
      stack.push({ indent, node })
      continue
    }
    const owner = [...stack].reverse().find((s) => s.indent < indent)?.node ?? stack[0]?.node
    if (!owner) continue
    const kv = /^([A-Z][\w\s-]*?): (.*)$/.exec(body)
    if (kv) {
      // "Sort Method: external merge  Disk: 1024kB" and "Buckets: 1  Batches: 4" hold several values.
      const parts = body.split(/\s{2,}(?=[A-Z][\w\s-]*: )/).map((s) => /^([^:]+): (.*)$/.exec(s)).filter((s) => s !== null)
      for (const s of parts) owner.details.push([s[1], s[2]])
      if (kv[1] === 'Workers Launched') owner.workers = Number(kv[2])
    }
  }
  if (!root) throw new Error('There is no query plan here. Run EXPLAIN (ANALYZE, BUFFERS) followed by your query in PostgreSQL, and paste everything it prints.')
  return { root, planning, execution }
}

/** Under a Gather, loops counts each worker, but they run at the same time. */
function finish(r: Raw, parallel: number): PlanNode {
  const inner = /^Gather/.test(r.type) ? (r.workers ?? 0) + 1 : parallel
  const children = r.children.map((c) => finish(c, inner))
  const total = r.time === null ? null : (r.time * r.loops) / Math.min(parallel, Math.max(1, r.loops))
  const below = children.reduce((a, c) => a + (c.total ?? 0), 0)
  return { type: r.type, target: r.target, cost: r.cost, estRows: r.estRows, rows: r.actualRows === null ? null : Math.round(r.actualRows * r.loops), loops: r.loops, total, self: total === null ? null : Math.max(0, total - below), details: r.details, children }
}

export const walk = (n: PlanNode): PlanNode[] => [n, ...n.children.flatMap(walk)]

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

function findings(root: PlanNode, analyzed: boolean): Finding[] {
  const out: (Finding & { weight: number })[] = []
  const all = walk(root)
  const time = root.total ?? 0
  const limited = new Set(all.filter((n) => n.type === 'Limit').flatMap((n) => n.children))
  // Rows are averaged per loop in the plan, so compare like with like.
  const expected = (n: PlanNode) => (n.estRows ?? 0) * Math.max(1, n.loops)
  const wrongGuess = (n: PlanNode): boolean => {
    if (!analyzed || n.loops === 0 || n.rows === null || Math.max(expected(n), n.rows) <= 1000) return false
    const ratio = Math.max(expected(n), 1) / Math.max(n.rows, 1)
    return ratio > 10 || ratio < 0.1
  }
  for (const node of all) {
    const get = (k: string) => node.details.find(([d]) => d === k)?.[1] ?? null
    const share = time ? (node.self ?? 0) / time : 0
    const add = (title: string, advice: string, weight = share) => out.push({ node, title, advice, weight })
    const removed = (num(get('Rows Removed by Filter')) ?? 0) * node.loops
    const kept = node.rows ?? 0
    if (/Seq Scan/.test(node.type) && removed > 1000 && removed > kept * 10 && share > 0.05) add(`Reads all of ${node.target} to keep ${fmt(kept)} of ${fmt(kept + removed)} rows`, `An index that matches the filter would avoid this${get('Filter') ? `: ${get('Filter')}` : '.'}`)
    else if (/Index/.test(node.type) && removed > 1000 && removed > kept * 10 && share > 0.05) add(`The index on ${node.target} finds many rows that are then thrown away`, 'Add the filtered column to the index so fewer rows are read.')
    // Steps above inherit a wrong guess, so point only at where it starts. LIMIT stops early on purpose.
    if (node.type !== 'Limit' && !limited.has(node) && wrongGuess(node) && !node.children.some((c) => walk(c).some(wrongGuess))) {
      add(`Expected ${fmt(expected(node))} rows from ${node.type}${node.target ? ` on ${node.target}` : ''}, got ${fmt(kept)}`, 'The planner is working from a wrong guess. Run ANALYZE on the table; for related columns, try CREATE STATISTICS.', share * 0.9)
    }
    if (/external|Disk/i.test(`${get('Sort Method') ?? ''}${get('Disk') ?? ''}`) || get('Sort Space Type') === 'Disk') add('This sort did not fit in memory and used the disk', 'Raise work_mem for this query, sort fewer rows, or add an index that is already in this order.', share + 0.1)
    if ((num(get('Batches') ?? get('Hash Batches')) ?? 1) > 1) add('This hash did not fit in memory', 'Raise work_mem for this query, or select fewer columns.', share + 0.05)
    const inner = /Nested Loop/.test(node.type) ? node.children.find((c) => c.loops > 10_000 && (c.total ?? 0) > time * 0.2) : undefined
    if (inner) {
      const indexed = walk(inner).some((c) => /Index|Bitmap/.test(c.type))
      add(`Looks up ${inner.target ?? 'the inner step'} ${fmt(inner.loops)} times, once for each outer row`, indexed ? 'It already uses an index, so reduce the rows that reach this join, or fix a wrong row estimate so PostgreSQL can choose a hash join.' : 'Add an index on the joined column.', (inner.total ?? 0) / time)
    }
    const heap = num(get('Heap Fetches')) ?? 0
    if (heap > 1000 && share > 0.05) add(`The index-only scan still visited the table ${fmt(heap)} times`, 'Run VACUUM on the table so the index can answer on its own.')
  }
  return out.sort((a, b) => b.weight - a.weight).map(({ node, title, advice }) => ({ node, title, advice }))
}

export function parsePlan(text: string): Plan {
  const t = text.trim()
  let raw: Raw
  let planning: number | null = null
  let execution: number | null = null
  const json = /^(?:QUERY PLAN\s*-*\s*)?([[{][\s\S]*[\]}])/.exec(t)
  if (json) {
    let v: unknown
    try {
      v = JSON.parse(json[1].replace(/\s*\+$/gm, ''))
    } catch {
      throw new Error('This looks like a JSON plan, but part of it is missing. Copy it again from the first [ to the last ].')
    }
    const o = (Array.isArray(v) ? v[0] : v) as Record<string, unknown> | undefined
    const plan = o?.Plan as Record<string, unknown> | undefined
    if (!plan) throw new Error('This JSON is not a PostgreSQL plan. Run EXPLAIN (ANALYZE, FORMAT JSON) followed by your query.')
    raw = fromJson(plan)
    planning = num(o!['Planning Time'])
    execution = num(o!['Execution Time'])
  } else ({ root: raw, planning, execution } = fromText(text))
  const root = finish(raw, 1)
  const analyzed = root.rows !== null
  return { root, planning, execution, analyzed, findings: findings(root, analyzed) }
}
