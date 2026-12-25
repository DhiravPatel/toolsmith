import { describe, expect, it } from 'vitest'
import type { Cell, Table } from '@/lib/data/types'
import { quantile } from '../analysis/stats'
import { findPairs } from './basket'
import { bestLine, correlate, pearson, ranks, strength } from './correlate'
import { findDrivers, periodsIn } from './drivers'
import { EVENT_STEPS, eventsExample, shopExample, testExample } from './insightSamples'
import { rankItems } from './ranking'
import { buildRetention } from './retention'
import { customerTable, groupCustomers } from './rfm'
import { compareGroups, compareMeans, compareRates, critical, holm, sampleSize, twoSided } from './significance'
import { buildFunnel, duration, stepNames } from './steps'
import { buildTrend, forecast, growth } from './trend'
import { findUnusual } from './unusual'
import { addPeriods, guessColumns, parseWhen, periodLabel, periodsBetween, periodStart } from './when'

const table = (columns: string[], rows: Cell[][]): Table => ({ name: 't', columns, rows })
const d = (s: string) => Date.parse(s)

describe('dates and periods', () => {
  it('reads dates as written, and rejects days that don’t exist', () => {
    expect(parseWhen('2026-03-14')).toBe(d('2026-03-14T00:00Z'))
    expect(parseWhen('2026-03-14T23:30:00+05:30')).toBe(d('2026-03-14T23:30Z'))
    expect(parseWhen('2026-03-14T23:30:00+05:30', true)).toBe(d('2026-03-14T18:00Z'))
    for (const v of ['2026-02-31', '14/03/2026', '', null, 5]) expect(parseWhen(v)).toBeNull()
  })
  it('steps through periods', () => {
    const at = d('2026-03-15T10:00Z') // a Sunday
    expect(periodLabel(periodStart(at, 'week'), 'week')).toBe('9 Mar 2026')
    expect(periodLabel(periodStart(at, 'quarter'), 'quarter')).toBe('Q1 2026')
    expect(periodLabel(addPeriods(periodStart(at, 'month'), 'month', -3), 'month')).toBe('Dec 2025')
    expect(periodsBetween(d('2025-11-01T00:00Z'), d('2026-02-01T00:00Z'), 'month')).toBe(3)
  })
  it('guesses useful columns', () => {
    const g = guessColumns(shopExample())
    const c = shopExample().columns
    expect([c[g.dates[0]], c[g.numbers[0]], c[g.person!], c[g.item!]]).toEqual(['order_date', 'amount', 'customer', 'product'])
    expect(g.numbers.map((i) => c[i])).not.toContain('order_id')
    expect(g.groups.map((i) => c[i])).toEqual(expect.arrayContaining(['country', 'channel', 'product', 'category']))
  })
})

// Reference values below come from SciPy 1.x and statsmodels.
describe('significance, checked against SciPy and statsmodels', () => {
  it('t and normal distributions', () => {
    expect(twoSided(2, 5)).toBeCloseTo(0.10193947882985832, 10)
    expect(twoSided(0.3, 1)).toBeCloseTo(0.8144528418445154, 10)
    expect(twoSided(4.5, 200) / 1.1518781262875337e-5).toBeCloseTo(1, 7)
    expect(twoSided(12, 30) / 5.580185415199262e-13).toBeCloseTo(1, 6)
    expect(twoSided(2.5, Infinity)).toBeCloseTo(0.012419330651552268, 6)
    expect(critical(0.05, 7)).toBeCloseTo(2.364624251592784, 8)
    expect(critical(0.05, Infinity)).toBeCloseTo(1.959963984540054, 5)
  })
  it('Welch’s t test', () => {
    const t = table(['g', 'v'], [...[3.1, 2.4, 5.6, 4.4, 8.8, 1.2, 6.1, 4].map((v): Cell[] => ['a', v]), ...[5, 6.2, 9.1, 4.8, 7.7, 8.3].map((v): Cell[] => ['b', v])])
    const v = compareGroups(t, { group: 0, outcome: 1, success: null, baseline: null }).groups[1].versus!
    expect(v.p).toBeCloseTo(0.05225672840391338, 8)
    expect(v.low).toBeCloseTo(-0.027505599294288086, 6)
    expect(v.high).toBeCloseTo(4.827505599294286, 6)
  })
  it('two rates', () => {
    const r = compareRates(112, 1010, 139, 1000)
    expect(r.p).toBeCloseTo(0.05664447903510505, 6)
    expect(r.low).toBeCloseTo(-0.0008329040262508407, 6)
    expect(r.high).toBeCloseTo(0.057122958042118935, 6)
    const small = compareRates(0, 20, 5, 20)
    expect([small.low, small.high]).toEqual([expect.closeTo(0.03776544556663031, 6), expect.closeTo(0.4687008776187441, 6)])
    expect(compareRates(0, 10, 0, 10).p).toBe(1)
  })
  it('Holm’s correction and sample size', () => {
    expect(holm([0.01, 0.04, 0.03, 0.005]).map((x) => Number(x.toFixed(6)))).toEqual([0.03, 0.06, 0.06, 0.02])
    expect(sampleSize(0.1, 0.2)).toBe(3841)
    expect(sampleSize(0.6, 0.9)).toBeNull()
    expect(sampleSize(0.1, 0)).toBeNull()
  })
  it('correlation', () => {
    const a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    const b = [2, 1, 4, 3, 7, 5, 9, 8, 8, 20]
    const t = table(['a', 'b'], a.map((x, i) => [x, b[i]]))
    expect(correlate(t, [0, 1], false)[0]).toMatchObject({ r: expect.closeTo(0.8366730548674466, 10), p: expect.closeTo(0.002543605214339619, 9) })
    expect(correlate(t, [0, 1], true)[0]).toMatchObject({ r: expect.closeTo(0.9240164263936983, 10), p: expect.closeTo(0.00013295265816009048, 9) })
    expect(ranks([5, 1, 5, 3])).toEqual([3.5, 1, 3.5, 2])
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull()
    expect(bestLine([[0, 1], [1, 3], [2, 5]])).toEqual({ slope: 2, at0: 1 })
  })
})

describe('comparing groups', () => {
  it('finds the better page in the example', () => {
    const t = testExample()
    const r = compareGroups(t, { group: 1, outcome: 3, success: 'Yes', baseline: null })
    expect(r.groups.map((g) => g.name)).toEqual(['A (old page)', 'B (new page)'])
    expect(r.groups[1].versus!.diff).toBeGreaterThan(0)
    expect(r.groups[1].versus!.p).toBeLessThan(0.05)
    expect(compareGroups(t, { group: 1, outcome: 3, success: 'Yes', baseline: 'B (new page)' }).groups[0].name).toBe('B (new page)')
    expect(() => compareGroups(t, { group: 0, outcome: 3, success: 'Yes', baseline: null })).toThrow(/too many/)
  })
  it('handles groups with no spread', () => {
    expect(compareMeans({ n: 3, mean: 1, std: 0 }, { n: 3, mean: 1, std: 0 }).p).toBe(1)
  })
})

describe('trends', () => {
  const t = table(['d', 'v'], [['2026-01-05', 10], ['2026-01-20', 5], ['2026-03-02', 8], ['bad', 1], ['2026-03-09', null]])
  it('fills empty periods, counts skipped rows and spots an unfinished one', () => {
    const r = buildTrend(t, { date: 0, value: 1, agg: 'sum', period: 'month', smooth: 2 })
    expect(r.points.map((p) => p.value)).toEqual([15, 0, 8])
    expect(r).toMatchObject({ skipped: 2, partial: true })
    expect(r.points.map((p) => p.average)).toEqual([null, 7.5, null])
    expect(buildTrend(t, { date: 0, value: 1, agg: 'avg', period: 'month', smooth: 1 }).points.map((p) => p.value)).toEqual([7.5, null, 8])
    expect(buildTrend(t, { date: 0, value: null, agg: 'count', period: 'year', smooth: 1 }).points[0].value).toBe(4)
  })
  const series = (y: number[]) => y.map((value, i) => ({ start: addPeriods(d('2022-01-01T00:00Z'), 'month', i), label: '', value, average: null }))
  it('forecasts a seasonal series about as well as statsmodels', () => {
    const y = [105.29, 113.2, 124.26, 132.72, 130.92, 117.07, 114.85, 103.55, 98.37, 99.23, 103.11, 116.36, 126.28, 136.37, 146.65, 151.0, 153.8, 143.38, 136.94, 125.44, 115.02, 123.96, 129.27, 133.77, 154.81, 155.64, 169.46, 173.44, 177.92, 172.41, 160.46, 153.13, 144.02, 140.06, 149.64, 160.47, 175.69, 187.61, 192.16, 197.09, 194.17, 187.74, 178.88, 181.85, 169.15, 168.69, 170.92, 186.33]
    const f = forecast(series(y.slice(0, 36)), 'month', 12)!
    expect(f.seasonal).toBe(true)
    expect(f.points[0].label).toBe('Jan 2025')
    const miss = f.points.reduce((a, p, i) => a + Math.abs(p.value - y[36 + i]), 0) / 12
    // statsmodels misses by 3.5 on average here.
    expect(miss).toBeLessThan(5)
  })
  it('gives a range that holds about 8 times in 10', () => {
    let s = 5
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const normal = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
    let [inside, all] = [0, 0]
    for (let k = 0; k < 150; k++) {
      const y = Array.from({ length: 46 }, (_, i) => 500 + 3 * i + normal() * 20)
      const f = forecast(series(y.slice(0, 40)), 'month', 6)!
      f.points.forEach((p, i) => {
        all++
        if (y[40 + i] >= p.low && y[40 + i] <= p.high) inside++
      })
    }
    expect(inside / all).toBeGreaterThan(0.7)
    expect(inside / all).toBeLessThan(0.92)
  })
  it('knows its limits', () => {
    expect(forecast(series([1, 2, 3]), 'month', 3)).toBeNull()
    expect(forecast(series([5, 5, 5, 5, 5, 5, 5, 5, 5]), 'month', 1)!.points[0]).toMatchObject({ value: 5, low: 5, high: 5 })
    expect(forecast(series([9, 8, 7, 6, 5, 4, 3, 2, 1]), 'month', 6)!.points.at(-1)!.value).toBe(0)
    expect(growth(12, 10)).toBeCloseTo(0.2)
    expect(growth(5, 0)).toBeNull()
    expect(() => buildTrend(table(['d'], [['0100-01-01'], ['2026-01-01']]), { date: 0, value: null, agg: 'count', period: 'day', smooth: 1 })).toThrow(/too many to show/)
  })
})

describe('unusual values', () => {
  it('uses quartiles, within each group', () => {
    const rows: Cell[][] = [...[10, 11, 12, 13, 14, 15, 16, 17, 100].map((v): Cell[] => ['a', v]), ...[1, 1, 1].map((v): Cell[] => ['b', v])]
    const r = findUnusual(table(['g', 'v'], rows), { value: 1, group: 0, reach: 1.5 })
    expect(r.found).toMatchObject([{ row: 8, value: 100, side: 'high', group: 'a' }])
    expect(r).toMatchObject({ checked: 9, smallGroups: 1 })
    expect(r.ranges[0].high).toBe(quantile([10, 11, 12, 13, 14, 15, 16, 17, 100], 0.75)! + 1.5 * 4)
    expect(findUnusual(table(['v'], [...Array(9).fill([5]), [6]]), { value: 0, group: null, reach: 1.5 })).toMatchObject({ found: [], flat: 1 })
  })
})

describe('retention', () => {
  it('counts who came back, and averages only what is known', () => {
    const t = table(['who', 'on'], [['a', '2026-01-05'], ['A ', '2026-02-05'], ['b', '2026-01-09'], ['b', '2026-03-31'], ['c', '2026-02-10'], ['c', '2026-03-10'], [null, '2026-01-01']])
    const r = buildRetention(t, { person: 0, date: 1, period: 'month' })
    expect(r.cohorts.map((c) => [c.label, c.size, c.active])).toEqual([['Jan 2026', 2, [2, 1, 1]], ['Feb 2026', 1, [1, 1]]])
    expect(r.average).toEqual([1, 2 / 3, 0.5])
    expect(r).toMatchObject({ people: 3, skipped: 1, partial: false })
  })
  it('leaves an unfinished period out of the average', () => {
    const r = buildRetention(table(['w', 'd'], [['a', '2026-01-05'], ['b', '2026-01-05'], ['a', '2026-02-05'], ['c', '2026-02-06']]), { person: 0, date: 1, period: 'month' })
    expect(r.average).toEqual([1, null])
  })
})

describe('funnel', () => {
  const t = table(['who', 'event', 'at'], [
    ['a', 'visit', '2026-01-01T10:00'], ['a', 'cart', '2026-01-01T10:05'], ['a', 'pay', '2026-01-01T10:15'],
    ['b', 'pay', '2026-01-01T09:00'], ['b', 'visit', '2026-01-01T10:00'], ['b', 'cart', '2026-01-01T10:15'],
    ['c', 'cart', '2026-01-01T10:00'], ['d', 'visit', '2026-01-01T10:00'],
  ])
  it('needs steps in order when there is a time', () => {
    const o = { person: 0, event: 1, steps: ['visit', 'cart', 'pay'] }
    const r = buildFunnel(t, { ...o, time: 2 }).steps
    expect(r.map((s) => s.people)).toEqual([3, 2, 1])
    expect(r[1].wait).toBe(10 * 60_000)
    expect(r[2]).toMatchObject({ ofPrevious: 0.5, ofStart: 1 / 3 })
    expect(buildFunnel(t, { ...o, time: null }).steps.map((s) => s.people)).toEqual([3, 2, 2])
    expect(stepNames(t, 0, 1).at(-1)).toBe('pay')
  })
  it('guesses the order in the example', () => {
    expect(stepNames(eventsExample(), 0, 1)).toEqual(EVENT_STEPS)
    expect(duration(90 * 60_000)).toBe('1.5 hours')
    expect(duration(60_000)).toBe('1 minute')
  })
})

describe('customer groups', () => {
  it('scores by position and counts orders once', () => {
    const rows: Cell[][] = []
    for (let i = 0; i < 10; i++) for (let k = 0; k <= i; k++) rows.push([`c${i}`, `2026-01-${String(10 + i).padStart(2, '0')}`, 10, `o${i}-${k}`], [`c${i}`, `2026-01-${String(10 + i).padStart(2, '0')}`, 5, `o${i}-${k}`])
    const r = groupCustomers(table(['who', 'on', 'amount', 'order'], rows), { person: 0, date: 1, amount: 2, order: 3 })
    expect(r.customers[0]).toMatchObject({ name: 'c9', orders: 10, spent: 150, days: 0, scores: [5, 5, 5], segment: 'best' })
    expect(r.customers.at(-1)).toMatchObject({ name: 'c0', orders: 1, days: 9, scores: [1, 1, 1], segment: 'quiet' })
    expect(customerTable(r.customers, 'x').rows[0]).toEqual(['c9', 'Best customers', '2026-01-19', 0, 10, 150, 5, 5, 5])
  })
  it('gives equal customers the same score', () => {
    const r = groupCustomers(table(['w', 'd'], ['a', 'b', 'c', 'e', 'f'].map((w) => [w, '2026-01-01'])), { person: 0, date: 1, amount: null, order: null })
    expect(new Set(r.customers.map((c) => c.scores.join())).size).toBe(1)
  })
})

describe('80/20', () => {
  it('grades items by running share', () => {
    const r = rankItems(table(['i', 'v'], [['a', 70], ['b', 15], ['c', 10], ['d', 5], ['e', -3], ['f', 'x']]), { item: 0, value: 1 })
    expect(r.items.map((x) => x.name + x.grade)).toEqual(['aA', 'bA', 'cB', 'dC'])
    expect(r).toMatchObject({ total: 100, dropped: 1, skipped: 1 })
    expect(r.items.at(-1)!.running).toBeCloseTo(1)
  })
})

describe('bought together', () => {
  it('measures pairs', () => {
    const b: [string, string][] = [['1', 'x'], ['1', 'y'], ['2', 'x'], ['2', 'y'], ['2', 'x'], ['3', 'x'], ['4', 'z'], ['5', 'z']]
    const r = findPairs(table(['b', 'i'], b), { basket: 0, item: 1, least: 2 })
    expect(r).toMatchObject({ baskets: 5, mixed: 2, items: 3 })
    expect(r.pairs).toEqual([{ a: 'y', b: 'x', both: 2, aToB: 1, bToA: 2 / 3, lift: (2 * 5) / (2 * 3) }])
  })
  it('finds the pair planted in the example', () => {
    const p = findPairs(shopExample(), { basket: 0, item: 5, least: 20 }).pairs
    expect(p.slice(0, 5).map((x) => [x.a, x.b].sort().join('+'))).toEqual(expect.arrayContaining(['Coffee beans+Paper filters']))
  })
})

describe('what changed', () => {
  it('points at the country that fell in the example', () => {
    const t = shopExample()
    const { starts, partial } = periodsIn(t, 1, 'month')
    expect(partial).toBe(false)
    const r = findDrivers(t, { date: 1, value: 8, period: 'month', before: starts[1], after: starts[0], columns: [3, 4, 6] })
    expect(r.after).toBeLessThan(r.before)
    const country = r.breakdowns.find((b) => b.column === 3)!
    expect(r.breakdowns[0]).toBe(country)
    expect(country.score).toBeGreaterThan(2)
    expect([...country.parts].sort((a, b) => a.odd - b.odd)[0].name).toBe('Germany')
    for (const b of r.breakdowns) expect(b.parts.reduce((a, p) => a + p.change, 0)).toBeCloseTo(r.after - r.before, 6)
  })
  it('calls an even change even', () => {
    const t = table(['d', 'g', 'v'], [['2026-01-01', 'a', 10], ['2026-01-01', 'b', 20], ['2026-02-01', 'a', 20], ['2026-02-01', 'b', 40]])
    expect(findDrivers(t, { date: 0, value: 2, period: 'month', before: d('2026-01-01T00:00Z'), after: d('2026-02-01T00:00Z'), columns: [1] }).breakdowns[0].score).toBeLessThan(0)
  })
  it('does not favour a column just because it has many values', () => {
    let s = 9
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    let false_alarms = 0
    for (let k = 0; k < 100; k++) {
      const rows = Array.from({ length: 600 }, (): Cell[] => [rnd() < 0.55 ? '2026-01-05' : '2026-02-05', `p${Math.floor(rnd() * 40)}`, `c${Math.floor(rnd() * 3)}`, 5 + rnd() * 50])
      const top = findDrivers(table(['d', 'p', 'c', 'v'], rows), { date: 0, value: 3, period: 'month', before: d('2026-01-01T00:00Z'), after: d('2026-02-01T00:00Z'), columns: [1, 2] }).breakdowns[0]
      if (top.score > 2) false_alarms++
    }
    expect(false_alarms).toBeLessThan(15)
  })
})

describe('example data', () => {
  it('has the patterns the tools should find', () => {
    const t = shopExample()
    const link = correlate(t, [9, 10], false)[0]
    expect(strength(link)).toMatch(/tends to go down/)
    const trend = buildTrend(t, { date: 1, value: 8, agg: 'sum', period: 'month', smooth: 3 })
    expect(trend.points).toHaveLength(30)
    expect(forecast(trend.points, 'month', 3)).not.toBeNull()
    expect(findUnusual(t, { value: 7, group: null, reach: 3 }).found.length).toBeGreaterThan(0)
    const ids = new Set(groupCustomers(t, { person: 2, date: 1, amount: 8, order: 0 }).customers.map((c) => c.segment))
    expect(ids.size).toBe(5)
  })
})
