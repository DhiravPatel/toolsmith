import { describe, expect, it } from 'vitest'
import type { Table } from '@/lib/data/types'
import { computePivot, computePivotAsync, medianOf, pivotToTable, type PivotConfig } from './pivot'
import { buildChartData, buildScatter, chartDataToTsv, foldSlices, MAX_SERIES, OTHER, sampleIndices, X_KEY } from './chart'
import { countDuplicateRows, profileColumn, profileTableSync, profileToMarkdown, textPattern } from './profile'
import { fnv1a, histogram, HyperLogLog, meanStd, median, quantile, toNumber } from './stats'

const sales: Table = {
  name: 'sales',
  columns: ['region', 'product', 'qty', 'price'],
  rows: [
    ['East', 'A', 1, 10],
    ['East', 'B', 2, 20],
    ['West', 'A', 3, 30],
    ['West', 'A', 4, null],
    ['East', 'A', 5, '50'],
    [null, 'B', 6, 60],
  ],
}

describe('stats', () => {
  it('parses numbers', () => {
    expect(toNumber(3)).toBe(3)
    expect(toNumber(' 4.5 ')).toBe(4.5)
    expect(toNumber('abc')).toBeNull()
    expect(toNumber('')).toBeNull()
    expect(toNumber(NaN)).toBeNull()
    expect(toNumber(true)).toBeNull()
  })
  it('computes quantiles with interpolation', () => {
    const s = [1, 2, 3, 4]
    expect(median(s)).toBe(2.5)
    expect(median([5])).toBe(5)
    expect(median([])).toBeNull()
    expect(quantile(s, 0.25)).toBe(1.75)
    expect(quantile(s, 0.75)).toBe(3.25)
    expect(quantile(s, 0)).toBe(1)
    expect(quantile(s, 1)).toBe(4)
  })
  it('computes mean and sample std dev', () => {
    const { mean, std } = meanStd([2, 4, 4, 4, 5, 5, 7, 9])
    expect(mean).toBe(5)
    expect(std).toBeCloseTo(2.13809, 4)
    expect(meanStd([3]).std).toBe(0)
    expect(meanStd([]).mean).toBeNull()
  })
  it('bins histograms with the max in the last bin', () => {
    const h = histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)
    expect(h.bins).toEqual([2, 2, 2, 2, 3])
    expect(h.width).toBe(2)
    expect(h.bins.reduce((a, b) => a + b, 0)).toBe(11)
    expect(histogram([4, 4, 4], 20).bins[0]).toBe(3)
    expect(histogram([], 20).bins).toHaveLength(20)
  })
  it('estimates distinct counts', () => {
    const h = new HyperLogLog()
    for (let i = 0; i < 50_000; i++) h.add(`v${i}`)
    for (let i = 0; i < 50_000; i++) h.add(`v${i}`)
    expect(Math.abs(h.estimate() - 50_000) / 50_000).toBeLessThan(0.05)
    const small = new HyperLogLog()
    ;['a', 'b', 'c'].forEach((s) => small.add(s))
    expect(small.estimate()).toBe(3)
    expect(fnv1a('a')).not.toBe(fnv1a('b'))
  })
})

describe('pivot', () => {
  const cfg = (values: PivotConfig['values'], column: number | null = 1): PivotConfig => ({ rows: [0], column, values })

  it('counts rows with totals', () => {
    const r = computePivot(sales, cfg([{ field: null, agg: 'count' }]))
    expect(r.rowKeys).toEqual([['East'], ['West'], [null]])
    expect(r.colKeys).toEqual(['A', 'B'])
    expect(r.cells).toEqual([[[2], [1]], [[2], [0]], [[0], [1]]])
    expect(r.rowTotals).toEqual([[3], [2], [1]])
    expect(r.colTotals).toEqual([[4], [2]])
    expect(r.grand).toEqual([6])
  })

  it('computes every aggregation, including totals from raw values', () => {
    const aggs = ['count', 'countDistinct', 'sum', 'avg', 'min', 'max', 'median'] as const
    const r = computePivot(sales, cfg(aggs.map((agg) => ({ field: 3, agg })), null))
    // East prices: 10, 20, "50"
    expect(r.rowTotals[0]).toEqual([3, 3, 80, 80 / 3, 10, 50, 20])
    // West prices: 30, null
    expect(r.rowTotals[1]).toEqual([1, 1, 30, 30, 30, 30, 30])
    // Grand: 10, 20, 30, 50, 60
    expect(r.grand).toEqual([5, 5, 170, 34, 10, 60, 30])
  })

  it('averages totals over rows, not over cell averages', () => {
    const r = computePivot(sales, cfg([{ field: 2, agg: 'avg' }]))
    // East: A → (1+5)/2 = 3, B → 2; total = (1+2+5)/3
    expect(r.cells[0]).toEqual([[3], [2]])
    expect(r.rowTotals[0][0]).toBeCloseTo(8 / 3)
    expect(r.colTotals[0][0]).toBeCloseTo(13 / 4)
  })

  it('returns null for empty numeric groups and 0 for counts', () => {
    const r = computePivot(sales, cfg([{ field: 3, agg: 'sum' }, { field: 3, agg: 'count' }]))
    const west = r.rowKeys.findIndex((k) => k[0] === 'West')
    expect(r.cells[west][1]).toEqual([null, 0])
  })

  it('sorts rows by label or total', () => {
    const byTotal = computePivot(sales, cfg([{ field: 2, agg: 'sum' }], null), 'total-desc')
    expect(byTotal.rowKeys.map((k) => k[0])).toEqual(['East', 'West', null])
    expect(byTotal.rowTotals.map((t) => t[0])).toEqual([8, 7, 6])
    const asc = computePivot(sales, cfg([{ field: 2, agg: 'sum' }], null), 'total-asc')
    expect(asc.rowKeys.map((k) => k[0])).toEqual([null, 'West', 'East'])
    const desc = computePivot(sales, cfg([{ field: 2, agg: 'sum' }], null), 'label-desc')
    expect(desc.rowKeys.map((k) => k[0])).toEqual([null, 'West', 'East'])
  })

  it('supports multiple row fields', () => {
    const r = computePivot(sales, { rows: [0, 1], column: null, values: [{ field: 2, agg: 'sum' }] })
    expect(r.rowKeys).toEqual([['East', 'A'], ['East', 'B'], ['West', 'A'], [null, 'B']])
    expect(r.rowTotals.map((t) => t[0])).toEqual([6, 2, 7, 6])
  })

  it('distinguishes numbers from equal-looking text keys', () => {
    const t: Table = { name: 't', columns: ['k'], rows: [[1], ['1'], [1]] }
    expect(computePivot(t, { rows: [0], column: null, values: [{ field: null, agg: 'count' }] }).rowKeys).toHaveLength(2)
  })

  it('computes asynchronously in chunks', async () => {
    const progress: number[] = []
    const r = await computePivotAsync(sales, cfg([{ field: null, agg: 'count' }]), 'label-asc', (p) => progress.push(p), () => false, 2)
    expect(r?.grand).toEqual([6])
    expect(progress.at(-1)).toBe(1)
    expect(await computePivotAsync(sales, cfg([{ field: null, agg: 'count' }]), 'label-asc', () => {}, () => true)).toBeNull()
  })

  it('flattens to a table with totals', () => {
    const c = cfg([{ field: 2, agg: 'sum' }])
    const t = pivotToTable(computePivot(sales, c), c, sales.columns, 'p')
    expect(t.columns).toEqual(['region', 'A', 'B', 'Total'])
    expect(t.rows[0]).toEqual(['East', 6, 2, 8])
    expect(t.rows[2]).toEqual(['(blank)', null, 6, 6])
    expect(t.rows.at(-1)).toEqual(['Total', 13, 8, 21])
    const multi: PivotConfig = { rows: [0], column: 1, values: [{ field: 2, agg: 'sum' }, { field: null, agg: 'count' }] }
    const t2 = pivotToTable(computePivot(sales, multi), multi, sales.columns, 'p', false)
    expect(t2.columns).toEqual(['region', 'A · Sum of qty', 'A · Count of rows', 'B · Sum of qty', 'B · Count of rows'])
    expect(t2.rows).toHaveLength(3)
  })

  it('median helper', () => {
    expect(medianOf([3, 1, 2])).toBe(2)
    expect(medianOf([4, 1, 3, 2])).toBe(2.5)
    expect(medianOf([])).toBeNull()
  })
})

describe('chart data', () => {
  it('groups by X and sums', () => {
    const d = buildChartData(sales, { x: 0, ys: [2], agg: 'sum', series: null, sort: 'x-asc', topN: 0 })
    expect(d.keys).toEqual(['qty'])
    expect(d.data).toEqual([
      { [X_KEY]: 'East', qty: 8 },
      { [X_KEY]: 'West', qty: 7 },
      { [X_KEY]: '(blank)', qty: 6 },
    ])
  })
  it('supports count, avg, min, max and multiple Ys', () => {
    const count = buildChartData(sales, { x: 1, ys: [], agg: 'count', series: null, sort: 'x-asc', topN: 0 })
    expect(count.data).toEqual([
      { [X_KEY]: 'A', Count: 4 },
      { [X_KEY]: 'B', Count: 2 },
    ])
    const multi = buildChartData(sales, { x: 1, ys: [2, 3], agg: 'avg', series: null, sort: 'x-asc', topN: 0 })
    expect(multi.data[0]).toEqual({ [X_KEY]: 'A', qty: 13 / 4, price: 30 })
    expect(buildChartData(sales, { x: 1, ys: [2], agg: 'min', series: null, sort: 'x-asc', topN: 0 }).data[0].qty).toBe(1)
    expect(buildChartData(sales, { x: 1, ys: [2], agg: 'max', series: null, sort: 'x-asc', topN: 0 }).data[1].qty).toBe(6)
  })
  it('splits by a series field', () => {
    const d = buildChartData(sales, { x: 0, ys: [2], agg: 'sum', series: 1, sort: 'x-asc', topN: 0 })
    expect(d.keys).toEqual(['A', 'B'])
    expect(d.data[0]).toEqual({ [X_KEY]: 'East', A: 6, B: 2 })
    expect(d.data[1]).toEqual({ [X_KEY]: 'West', A: 7, B: null })
  })
  it('applies top-N and sorting', () => {
    const d = buildChartData(sales, { x: 0, ys: [2], agg: 'sum', series: null, sort: 'y-asc', topN: 2 })
    expect(d.hidden).toBe(1)
    expect(d.data.map((r) => r[X_KEY])).toEqual(['West', 'East'])
    const desc = buildChartData(sales, { x: 0, ys: [2], agg: 'sum', series: null, sort: 'y-desc', topN: 0 })
    expect(desc.data.map((r) => r[X_KEY])).toEqual(['East', 'West', '(blank)'])
  })
  it('sorts numeric X numerically', () => {
    const t: Table = { name: 't', columns: ['x', 'y'], rows: [[10, 1], [2, 1], [1, 1]] }
    expect(buildChartData(t, { x: 0, ys: [1], agg: 'sum', series: null, sort: 'x-asc', topN: 0 }).data.map((d) => d[X_KEY])).toEqual(['1', '2', '10'])
  })
  it('folds excess series into Other', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ['x', `s${i}`, i + 1])
    const d = buildChartData({ name: 't', columns: ['x', 's', 'v'], rows }, { x: 0, ys: [2], agg: 'sum', series: 1, sort: 'none', topN: 0 })
    expect(d.keys).toHaveLength(MAX_SERIES)
    expect(d.keys.at(-1)).toBe(OTHER)
    expect(d.keys[0]).toBe('s19')
    expect(d.folded).toBe(13)
    const total = d.keys.reduce((s, k) => s + Number(d.data[0][k]), 0)
    expect(total).toBe(210)
  })
  it('plots raw rows without aggregation, capped', () => {
    const rows = Array.from({ length: 12_000 }, (_, i) => [i, i * 2])
    const d = buildChartData({ name: 't', columns: ['x', 'y'], rows }, { x: 0, ys: [1], agg: 'none', series: null, sort: 'none', topN: 0 })
    expect(d.data).toHaveLength(5000)
    expect(d.capped).toBe(7000)
    expect(d.data[1]).toEqual({ [X_KEY]: 2, y: 4 })
  })
  it('samples scatter points', () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => [i, i % 7, i % 5 === 0 ? 'a' : i % 5 === 1 ? 'b' : i % 5 === 2 ? 'c' : i % 5 === 3 ? 'd' : 'e'])
    rows.push(['x', 1, 'a'])
    const s = buildScatter({ name: 't', columns: ['x', 'y', 's'], rows }, 0, 1, 2)
    expect(s.total).toBe(20_000)
    expect(s.sampled).toBe(true)
    expect(s.series.reduce((n, g) => n + g.points.length, 0)).toBe(5000)
    expect(s.series.map((g) => g.key).at(-1)).toBe(OTHER)
    expect(s.series).toHaveLength(3)
    expect(s.folded).toBe(3)
  })
  it('samples evenly and folds pie slices', () => {
    expect(sampleIndices(10, 20)).toHaveLength(10)
    expect(sampleIndices(100, 4)).toEqual([0, 25, 50, 75])
    const slices = Array.from({ length: 10 }, (_, i) => ({ [X_KEY]: `c${i}`, v: i }))
    const f = foldSlices(slices, 'v')
    expect(f).toHaveLength(8)
    expect(f.at(-1)).toEqual({ [X_KEY]: OTHER, v: 0 + 1 + 2 })
  })
  it('exports TSV', () => {
    expect(chartDataToTsv([{ [X_KEY]: 'a', v: 1 }, { [X_KEY]: 'b', v: null }], ['v'], 'x')).toBe('x\tv\na\t1\nb\t')
  })
})

describe('profile', () => {
  it('profiles numeric columns', () => {
    const rows = [[1], [2], [3], [4], [0], [-2], [null], ['5']]
    const p = profileColumn(rows, 0, 'n')
    expect(p.type).toBe('integer')
    expect(p.count).toBe(7)
    expect(p.nulls).toBe(1)
    expect(p.distinct).toBe(7)
    expect(p.distinctExact).toBe(true)
    const n = p.numeric!
    expect(n.min).toBe(-2)
    expect(n.max).toBe(5)
    expect(n.median).toBe(2)
    expect(n.mean).toBeCloseTo(13 / 7)
    expect(n.zeros).toBe(1)
    expect(n.negatives).toBe(1)
    expect(n.p25).toBe(0.5)
    expect(n.p75).toBe(3.5)
    expect(n.histogram.bins).toHaveLength(20)
    expect(n.histogram.bins.reduce((a, b) => a + b, 0)).toBe(7)
    expect(n.std).toBeCloseTo(2.41030, 4)
  })
  it('profiles text columns', () => {
    const rows = [['  ab'], ['AB-12'], ['AB-34'], [''], ['xyz ']]
    const p = profileColumn(rows, 0, 't')
    expect(p.type).toBe('text')
    expect(p.text!.empty).toBe(1)
    expect(p.text!.whitespace).toBe(2)
    expect(p.text!.minLength).toBe(0)
    expect(p.text!.maxLength).toBe(5)
    expect(p.text!.patterns[0]).toEqual({ pattern: 'A-9', count: 2, example: 'AB-12' })
  })
  it('profiles dates and mixed columns', () => {
    const d = profileColumn([['2025-01-01'], ['2025-03-01'], ['2024-12-31']], 0, 'd')
    expect(d.type).toBe('date')
    expect(d.date).toEqual({ min: '2024-12-31', max: '2025-03-01', spanDays: 60 })
    const m = profileColumn([[1], ['x'], [2]], 0, 'm')
    expect(m.type).toBe('text')
    expect(m.mixed).toBe(true)
  })
  it('ranks top values', () => {
    const p = profileColumn([['a'], ['b'], ['a'], ['c'], ['a'], ['b']], 0, 'x')
    expect(p.top.slice(0, 2)).toEqual([
      { value: 'a', count: 3 },
      { value: 'b', count: 2 },
    ])
  })
  it('patterns', () => {
    expect(textPattern('ada@example.com')).toBe('a@a.a')
    expect(textPattern('ORD-2025-001')).toBe('A-9-9')
    expect(textPattern('Hello World')).toBe('Aa Aa')
  })
  it('counts duplicate rows', () => {
    expect(countDuplicateRows([[1, 'a'], [1, 'a'], ['1', 'a'], [1, 'a'], [null, 'a'], ['', 'a']])).toBe(2)
  })
  it('profiles a table with warnings', () => {
    const t: Table = {
      name: 't',
      columns: ['id', 'const', 'sparse', 'mixed', 'name'],
      rows: [
        [1, 'x', null, 1, ' Ann'],
        [2, 'x', null, 'two', 'Bob'],
        [3, 'x', 5, 3, 'Cy'],
        [3, 'x', 5, 3, 'Cy'],
      ],
    }
    const p = profileTableSync(t)
    expect(p.rows).toBe(4)
    expect(p.duplicateRows).toBe(1)
    expect(p.missingCells).toBe(2)
    expect(p.missingPct).toBe(10)
    expect(p.memoryBytes).toBeGreaterThan(0)
    const kinds = p.warnings.map((w) => `${w.kind}:${w.column ?? ''}`)
    expect(kinds).toContain('duplicates:')
    expect(kinds).toContain('constant:const')
    expect(kinds).toContain('nulls:sparse')
    expect(kinds).toContain('mixed:mixed')
    expect(kinds).toContain('whitespace:name')
    expect(profileToMarkdown(p)).toContain('# Data profile: t')
    const ids = profileTableSync({ name: 'u', columns: ['user_id'], rows: [[1], [2], [3]] })
    expect(ids.warnings.map((w) => w.kind)).toContain('id')
  })
})
