import { describe, expect, it } from 'vitest'
import { format } from 'sql-formatter'
import { DIALECTS, minifySql } from './sqlLib'

describe('minifySql', () => {
  it('collapses whitespace and strips comments', () => {
    const sql = `SELECT a,   b -- trailing comment
    FROM   t /* block
    comment */ WHERE  x = 1 ;`
    expect(minifySql(sql)).toBe('SELECT a,b FROM t WHERE x = 1;')
  })
  it('preserves strings and quoted identifiers', () => {
    expect(minifySql(`SELECT 'a  --  b', "my   col" FROM t`)).toBe(`SELECT 'a  --  b',"my   col" FROM t`)
    expect(minifySql(`SELECT 'it''s   ok'`)).toBe(`SELECT 'it''s   ok'`)
    expect(minifySql('SELECT `a  b`')).toBe('SELECT `a  b`')
  })
  it('honours backslash escapes only when asked', () => {
    expect(minifySql(`SELECT 'a\\'  b'   FROM t`, { backslashEscapes: true })).toBe(`SELECT 'a\\'  b' FROM t`)
    expect(minifySql(`SELECT 'C:\\'   FROM t`)).toBe(`SELECT 'C:\\' FROM t`)
  })
  it('preserves dollar-quoted bodies', () => {
    const body = '$$ BEGIN\n  RETURN 1; -- keep\nEND $$'
    expect(minifySql(`CREATE FUNCTION f() RETURNS int AS ${body} LANGUAGE plpgsql`)).toBe(`CREATE FUNCTION f() RETURNS int AS ${body} LANGUAGE plpgsql`)
    expect(minifySql('SELECT $tag$ a  b $tag$')).toBe('SELECT $tag$ a  b $tag$')
  })
  it('keeps optimizer hints', () => {
    expect(minifySql('SELECT /*+ INDEX(t i) */   a FROM t')).toBe('SELECT /*+ INDEX(t i) */ a FROM t')
  })
  it('tightens parentheses and separates statements', () => {
    expect(minifySql('SELECT COUNT( * ) FROM t ;\n\nSELECT 1')).toBe('SELECT COUNT(*) FROM t; SELECT 1')
  })
  it('does not merge tokens when removing comments', () => {
    expect(minifySql('SELECT a/*x*/FROM t')).toBe('SELECT a FROM t')
    expect(minifySql('SELECT a--x\nFROM t')).toBe('SELECT a FROM t')
  })
  it('keeps positional parameters', () => {
    expect(minifySql('SELECT * FROM t WHERE id = $1')).toBe('SELECT * FROM t WHERE id = $1')
  })
  it('handles empty input and unterminated strings', () => {
    expect(minifySql('   ')).toBe('')
    expect(minifySql("SELECT 'oops")).toBe("SELECT 'oops")
  })
})

describe('DIALECTS', () => {
  it('are all accepted by sql-formatter', () => {
    for (const d of DIALECTS) expect(() => format('SELECT 1', { language: d.value })).not.toThrow()
  })
})
