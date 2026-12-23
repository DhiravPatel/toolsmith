import { describe, expect, it } from 'vitest'
import {
  ArrowType,
  duckErrorMessage,
  assignTableNames,
  bigintToCell,
  columnVector,
  cellConverter,
  fileKind,
  fileReader,
  formatBinary,
  formatDate,
  formatTime,
  formatTimestamp,
  identForEditor,
  planColumn,
  quoteIdent,
  ResultCollector,
  sanitizeIdentifier,
  splitSql,
  stageValue,
  uniqueFileName,
  uniqueIdentifiers,
  type ArrowBatchLike,
  type ArrowTypeLike,
} from './duckdb'

const type = (typeId: number, extra: Partial<ArrowTypeLike> = {}): ArrowTypeLike => ({ typeId, toString: () => `T${typeId}`, ...extra })

describe('sanitizeIdentifier', () => {
  it('lower-cases and replaces punctuation', () => {
    expect(sanitizeIdentifier('Sales 2025 (EU)')).toBe('sales_2025_eu')
    expect(sanitizeIdentifier('sample_orders (2)')).toBe('sample_orders_2')
    expect(sanitizeIdentifier('  --weird--name--  ')).toBe('weird_name')
  })
  it('strips accents', () => {
    expect(sanitizeIdentifier('Café Données')).toBe('cafe_donnees')
  })
  it('handles leading digits, empties and reserved words', () => {
    expect(sanitizeIdentifier('2025 report')).toBe('t_2025_report')
    expect(sanitizeIdentifier('')).toBe('data')
    expect(sanitizeIdentifier('!!!')).toBe('data')
    expect(sanitizeIdentifier('Select')).toBe('select_t')
    expect(sanitizeIdentifier('order')).toBe('order_t')
  })
  it('limits length', () => {
    expect(sanitizeIdentifier('a'.repeat(100))).toHaveLength(63)
  })
})

describe('uniqueIdentifiers', () => {
  it('dedupes case-insensitively', () => {
    expect(uniqueIdentifiers(['a', 'A', 'a'])).toEqual(['a', 'A_2', 'a_3'])
  })
  it('respects already-taken names and fills blanks', () => {
    expect(uniqueIdentifiers(['orders', ''], ['ORDERS'])).toEqual(['orders_2', 'column'])
  })
  it('skips suffixes that are taken', () => {
    expect(uniqueIdentifiers(['x', 'x_2', 'x'])).toEqual(['x', 'x_2', 'x_3'])
  })
})

describe('assignTableNames', () => {
  it('assigns unique sanitised names', () => {
    const m = assignTableNames([
      { id: '1', name: 'Orders' },
      { id: '2', name: 'orders!' },
    ])
    expect([...m.values()]).toEqual(['orders', 'orders_2'])
  })
  it('keeps previous names stable when another dataset is removed', () => {
    const prev = new Map([
      ['1', 'orders'],
      ['2', 'orders_2'],
    ])
    const m = assignTableNames([{ id: '2', name: 'orders' }], prev)
    expect(m.get('2')).toBe('orders_2')
  })
  it('renames when the dataset name changes', () => {
    const m = assignTableNames([{ id: '1', name: 'customers' }], new Map([['1', 'orders']]))
    expect(m.get('1')).toBe('customers')
  })
})

describe('quoting', () => {
  it('quotes identifiers', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"')
    expect(identForEditor('total')).toBe('total')
    expect(identForEditor('Order Date')).toBe('"Order Date"')
    expect(identForEditor('select')).toBe('"select"')
  })
})

describe('splitSql', () => {
  it('splits on semicolons', () => {
    expect(splitSql('select 1; select 2;')).toEqual(['select 1', 'select 2'])
  })
  it('ignores semicolons in strings, identifiers and comments', () => {
    expect(splitSql(`select ';' as "a;b"; -- x; y\nselect 2 /* ; */`)).toEqual([`select ';' as "a;b"`, '-- x; y\nselect 2 /* ; */'])
  })
  it('handles escaped quotes and dollar blocks', () => {
    expect(splitSql("select 'it''s; ok'; select $$a;b$$")).toEqual(["select 'it''s; ok'", 'select $$a;b$$'])
  })
  it('drops empty and comment-only statements', () => {
    expect(splitSql(' ; -- just a comment\n ; /* c */ ')).toEqual([])
    expect(splitSql('')).toEqual([])
  })
})

describe('Arrow value conversion', () => {
  it('converts bigint safely', () => {
    expect(bigintToCell(42n)).toBe(42)
    expect(bigintToCell(-9007199254740991n)).toBe(-9007199254740991)
    expect(bigintToCell(9007199254740993n)).toBe('9007199254740993')
  })
  it('formats dates and timestamps', () => {
    const ms = Date.UTC(2025, 2, 14, 9, 26, 53)
    expect(formatDate(Date.UTC(2025, 0, 2))).toBe('2025-01-02')
    expect(formatTimestamp(ms)).toBe('2025-03-14 09:26:53')
    expect(formatTimestamp(ms + 250)).toBe('2025-03-14 09:26:53.250')
    expect(formatTimestamp(ms, true)).toBe('2025-03-14T09:26:53Z')
  })
  it('formats times in every unit', () => {
    expect(formatTime(3_723_000_000n, 2)).toBe('01:02:03')
    expect(formatTime(3_723_500_000n, 2)).toBe('01:02:03.5')
    expect(formatTime(3723, 0)).toBe('01:02:03')
    expect(formatTime(3_723_007, 1)).toBe('01:02:03.007')
    expect(formatTime(3_723_000_000_001n, 3)).toBe('01:02:03.000000001')
  })
  it('formats binary as hex', () => {
    expect(formatBinary(new Uint8Array([0, 15, 255]))).toBe('\\x000fff')
    expect(formatBinary(new Uint8Array(100)).endsWith('…')).toBe(true)
  })
  it('converts by Arrow type', () => {
    expect(cellConverter(type(ArrowType.Int))(12n)).toBe(12)
    expect(cellConverter(type(ArrowType.Int))(null)).toBeNull()
    expect(cellConverter(type(ArrowType.Float))(1.5)).toBe(1.5)
    expect(cellConverter(type(ArrowType.Float))(NaN)).toBe('NaN')
    expect(cellConverter(type(ArrowType.Float))(-Infinity)).toBe('-Infinity')
    expect(cellConverter(type(ArrowType.Utf8))('hi')).toBe('hi')
    expect(cellConverter(type(ArrowType.Bool))(true)).toBe(true)
    expect(cellConverter(type(ArrowType.Date))(Date.UTC(2024, 1, 29))).toBe('2024-02-29')
    expect(cellConverter(type(ArrowType.Date))(new Date(Date.UTC(2024, 1, 29)))).toBe('2024-02-29')
    expect(cellConverter(type(ArrowType.Timestamp))(Date.UTC(2024, 1, 29, 12))).toBe('2024-02-29 12:00:00')
    expect(cellConverter(type(ArrowType.Timestamp, { timezone: 'UTC' }))(Date.UTC(2024, 1, 29, 12))).toBe('2024-02-29T12:00:00Z')
    expect(cellConverter(type(ArrowType.Time, { unit: 2 }))(45_296_000_000n)).toBe('12:34:56')
    expect(cellConverter(type(ArrowType.Binary))(new Uint8Array([1, 2]))).toBe('\\x0102')
  })
  it('renders raw decimals with their scale', () => {
    const conv = cellConverter(type(ArrowType.Decimal, { scale: 2 }))
    expect(conv(12.5)).toBe(12.5)
    expect(conv({ toString: () => '12345' })).toBe(123.45)
    expect(conv({ toString: () => '-5' })).toBe(-0.05)
  })
  it('turns nested values into JSON text', () => {
    const conv = cellConverter(type(ArrowType.List))
    expect(conv([1n, 2n, 3n])).toBe('[1,2,3]')
    expect(conv(new Int32Array([4, 5]))).toBe('[4,5]')
    expect(cellConverter(type(ArrowType.Struct))({ toJSON: () => ({ a: 1, b: 'x' }) })).toBe('{"a":1,"b":"x"}')
    expect(cellConverter(type(ArrowType.Map))({ k: 9007199254740993n })).toBe('{"k":"9007199254740993"}')
  })
  it('uses the dictionary value type', () => {
    expect(cellConverter(type(ArrowType.Dictionary, { dictionary: type(ArrowType.Utf8) }))('a')).toBe('a')
  })
})

describe('ResultCollector', () => {
  const batch = (a: unknown[], b: unknown[]): ArrowBatchLike => ({
    numRows: a.length,
    schema: { fields: [{ name: 'id', type: type(ArrowType.Int) }, { name: 'd', type: type(ArrowType.Date) }] },
    getChildAt: (i) => {
      const arr = i === 0 ? a : b
      return { length: arr.length, get: (k) => arr[k], [Symbol.iterator]: () => arr[Symbol.iterator]() }
    },
  })
  it('collects batches into rows', () => {
    const c = new ResultCollector(10)
    c.add(batch([1n, 2n], [0, null]))
    c.add(batch([3n], [86_400_000]))
    expect(c.columns).toEqual(['id', 'd'])
    expect(c.types).toEqual(['T2', 'T8'])
    expect(c.rows).toEqual([
      [1, '1970-01-01'],
      [2, null],
      [3, '1970-01-02'],
    ])
    expect(c.truncated).toBe(false)
  })
  it('stops at the row cap', () => {
    const c = new ResultCollector(3)
    c.add(batch([1n, 2n], [0, 0]))
    c.add(batch([3n, 4n], [0, 0]))
    expect(c.rows).toHaveLength(3)
    expect(c.truncated).toBe(true)
    expect(c.full).toBe(true)
  })
})

describe('planColumn', () => {
  const col = (...v: unknown[]) => v.map((x) => [x]) as never
  it('detects types over every value', () => {
    expect(planColumn(col(1, 2, null, '3'), 0)).toBe('BIGINT')
    expect(planColumn(col(1, 2.5), 0)).toBe('DOUBLE')
    expect(planColumn(col(1, 2 ** 60), 0)).toBe('DOUBLE')
    expect(planColumn(col(true, 'FALSE'), 0)).toBe('BOOLEAN')
    expect(planColumn(col('2025-01-01', '2025-12-31'), 0)).toBe('DATE')
    expect(planColumn(col('2025-01-01', '2025-01-01 10:00:00', '2025-01-01T10:00:00.5Z'), 0)).toBe('TIMESTAMP')
    expect(planColumn(col(1, 'x'), 0)).toBe('VARCHAR')
    expect(planColumn(col('00123', '00456'), 0)).toBe('VARCHAR')
    expect(planColumn(col('2025-01-01+05:00'), 0)).toBe('VARCHAR')
    expect(planColumn(col(null, ''), 0)).toBe('VARCHAR')
  })
  it('stages values for Arrow', () => {
    expect(stageValue(' 12 ', 'BIGINT')).toBe(12)
    expect(stageValue('True', 'BOOLEAN')).toBe(true)
    expect(stageValue(5, 'VARCHAR')).toBe('5')
    expect(stageValue('', 'DOUBLE')).toBeNull()
  })
})

describe('files', () => {
  it('classifies and reads files', () => {
    expect(fileKind('a.PARQUET')).toBe('parquet')
    expect(fileKind('a.jsonl')).toBe('json')
    expect(fileKind('a.tsv')).toBe('csv')
    expect(fileKind('a.xlsx')).toBeNull()
    expect(fileReader({ name: "o'brien.csv", kind: 'csv' })).toBe("read_csv('o''brien.csv')")
    expect(fileReader({ name: 'x.parquet', kind: 'parquet' })).toBe("read_parquet('x.parquet')")
  })
  it('makes unique file names', () => {
    expect(uniqueFileName('data.csv', ['DATA.csv', 'data_2.csv'])).toBe('data_3.csv')
    expect(uniqueFileName("a'b/c.csv", [])).toBe('a_b_c.csv')
  })
})

describe('duckErrorMessage', () => {
  it('unwraps JSON errors', () => {
    expect(duckErrorMessage(new Error('{"exception_type":"Parser","exception_message":"syntax error at or near \\"x\\""}'))).toBe('Parser Error: syntax error at or near "x"')
    expect(duckErrorMessage(new Error('Catalog Error: nope'))).toBe('Catalog Error: nope')
    expect(duckErrorMessage('{broken')).toBe('{broken')
  })
})

describe('columnVector', () => {
  const rows = [[1, 'héllo', true], [null, null, null], ['2.5', '', 'false'], [4, 7, 'TRUE']] as never
  it('builds numeric columns with nulls', () => {
    const v = columnVector(rows, 0, 0, 4, 'DOUBLE')
    expect(v.toArray().length).toBe(4)
    expect([...v]).toEqual([1, null, 2.5, 4])
    expect(v.nullCount).toBe(1)
  })
  it('builds UTF-8 columns, keeping empty strings', () => {
    const v = columnVector(rows, 1, 0, 4, 'VARCHAR')
    expect([...v]).toEqual(['héllo', null, '', '7'])
  })
  it('builds boolean columns and respects the slice', () => {
    expect([...columnVector(rows, 2, 0, 4, 'BOOLEAN')]).toEqual([true, null, false, true])
    expect([...columnVector(rows, 2, 2, 4, 'BOOLEAN')]).toEqual([false, true])
  })
  it('grows the string buffer for long values', () => {
    const long = Array.from({ length: 3 }, (_, i) => [String(i).repeat(5000)]) as never
    expect([...columnVector(long, 0, 0, 3, 'VARCHAR')].map((s) => (s as string).length)).toEqual([5000, 5000, 5000])
  })
})
