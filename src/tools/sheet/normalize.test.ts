import { describe, expect, it } from 'vitest'
import { detectDateOrder, numericDateOrder, parseDateToIso, parseNumberLoose } from './normalize'

describe('parseDateToIso', () => {
  it.each([
    ['2024-03-05', '2024-03-05'],
    ['2024-3-5', '2024-03-05'],
    ['2024/03/05', '2024-03-05'],
    ['2024.03.05', '2024-03-05'],
    ['2024-03-05T22:15:00Z', '2024-03-05'],
    ['2024-03-05 08:00', '2024-03-05'],
    ['20240305', '2024-03-05'],
    ['Mar 5, 2024', '2024-03-05'],
    ['March 5 2024', '2024-03-05'],
    ['march 5th, 2024', '2024-03-05'],
    ['5 March 2024', '2024-03-05'],
    ['5th of March, 2024', '2024-03-05'],
    ['05-Mar-2024', '2024-03-05'],
    ['05-mar-24', '2024-03-05'],
    ['5 Sept 1999', '1999-09-05'],
    ['Tuesday, March 5, 2024', '2024-03-05'],
    ['Tue, 05 Mar 2024 10:00:00 GMT', '2024-03-05'],
    ['Mar 5, 2024 3:45 PM', '2024-03-05'],
    ['2024 Mar 5', '2024-03-05'],
    ['25/12/2023', '2023-12-25'],
    ['12/25/2023', '2023-12-25'],
    ['25.12.23', '2023-12-25'],
    ['1/2/95', '1995-02-01'],
  ])('%s → %s', (input, expected) => {
    expect(parseDateToIso(input, 'dmy')).toBe(expected)
  })

  it('uses the chosen order for ambiguous values', () => {
    expect(parseDateToIso('03/04/2024', 'dmy')).toBe('2024-04-03')
    expect(parseDateToIso('03/04/2024', 'mdy')).toBe('2024-03-04')
    // Unambiguous values ignore the choice.
    expect(parseDateToIso('13/04/2024', 'mdy')).toBe('2024-04-13')
    expect(parseDateToIso('04/13/2024', 'dmy')).toBe('2024-04-13')
  })

  it('converts Excel serial numbers', () => {
    expect(parseDateToIso(45356, 'dmy')).toBe('2024-03-05')
    expect(parseDateToIso('45356', 'dmy')).toBe('2024-03-05')
    expect(parseDateToIso(45356.75, 'dmy')).toBe('2024-03-05')
    expect(parseDateToIso(1, 'dmy')).toBe('1899-12-31')
  })

  it('converts Unix timestamps in seconds and milliseconds', () => {
    expect(parseDateToIso(1709596800, 'dmy')).toBe('2024-03-05')
    expect(parseDateToIso(1709596800000, 'dmy')).toBe('2024-03-05')
    expect(parseDateToIso('1709596800', 'dmy')).toBe('2024-03-05')
  })

  it('rejects invalid and non-date values', () => {
    for (const v of ['', 'hello', '2024-02-30', '31/31/2024', 'Mar 2024', 'Foo 5 2024', null, true, 2024, -5]) expect(parseDateToIso(v as never, 'dmy')).toBeNull()
  })

  it('handles leap years', () => {
    expect(parseDateToIso('29/02/2024', 'dmy')).toBe('2024-02-29')
    expect(parseDateToIso('29/02/2023', 'dmy')).toBeNull()
  })
})

describe('detectDateOrder', () => {
  it('classifies numeric dates', () => {
    expect(numericDateOrder('25/12/2023')).toBe('dmy')
    expect(numericDateOrder('12/25/2023')).toBe('mdy')
    expect(numericDateOrder('01/02/2023')).toBe('ambiguous')
    expect(numericDateOrder('Mar 5 2024')).toBeNull()
  })

  it('suggests an order from evidence', () => {
    const r = detectDateOrder(['01/02/2024', '25/02/2024', '13/01/2024', null, 'Mar 5, 2024', 'junk'])
    expect(r).toMatchObject({ dmy: 2, mdy: 0, ambiguous: 1, invalid: 1, total: 5, suggestion: 'dmy' })
    expect(detectDateOrder(['01/02/2024']).suggestion).toBeNull()
    expect(detectDateOrder(['02/25/2024']).suggestion).toBe('mdy')
  })
})

describe('parseNumberLoose', () => {
  it.each([
    ['1,234.50', 1234.5],
    ['1.234,50', 1234.5],
    ['1 234', 1234],
    ['1\u00a0234,5', 1234.5],
    ["1'234'567", 1234567],
    ['$12', 12],
    ['-$12.50', -12.5],
    ['$-12.50', -12.5],
    ['€ 9,99', 9.99],
    ['12,5', 12.5],
    ['1,234,567', 1234567],
    ['1.234.567', 1234567],
    ['(15)', -15],
    ['($1,000.00)', -1000],
    ['12%', 0.12],
    ['12.5%', 0.125],
    ['-7%', -0.07],
    ['15-', -15],
    ['+3e4', 30000],
    ['\u22125', -5],
    ['USD 100', 100],
    ['100 EUR', 100],
    ['.5', 0.5],
  ])('%s → %s', (input, expected) => {
    expect(parseNumberLoose(input)).toBe(expected)
  })

  it('passes numbers through and rejects non-numbers', () => {
    expect(parseNumberLoose(42)).toBe(42)
    for (const v of ['', 'abc', '12abc', '1,2,3', '1.2.3', '--', '$', null, true, '1,23,4.5.6']) expect(parseNumberLoose(v as never)).toBeNull()
  })
})
