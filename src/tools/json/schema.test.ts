import { describe, expect, it } from 'vitest'
import { readablePath, validateSchema } from './schema'

const schema = { type: 'object', required: ['id', 'items'], additionalProperties: false, properties: { id: { type: 'integer' }, mail: { type: 'string', format: 'email' }, items: { type: 'array', items: { enum: ['a', 'b'] } } } }
describe('validateSchema', () => {
  it('accepts valid data', () => expect(validateSchema(schema, { id: 1, items: ['a'], mail: 'a@b.co' })).toEqual([]))
  it('explains each problem', () => {
    expect(validateSchema(schema, { id: '1', mail: 'x', items: ['c'], z: 1 })).toEqual(
      expect.arrayContaining([
        { path: 'id', message: 'Should be a whole number, but is "1".' },
        { path: 'mail', message: '"x" is not a valid email.' },
        { path: 'items[0]', message: 'Should be one of "a", "b", but is "c".' },
        { path: '(top level)', message: '"z" is not allowed here.' },
      ]),
    )
    expect(validateSchema(schema, {}).map((i) => i.message)).toContain('"id" is missing.')
  })
  it.each(['http://json-schema.org/draft-04/schema#', 'http://json-schema.org/draft-07/schema#', 'https://json-schema.org/draft/2019-09/schema', 'https://json-schema.org/draft/2020-12/schema'])('supports %s', ($schema) => {
    expect(validateSchema({ $schema, type: 'string' }, 1)).toHaveLength(1)
  })
  it('rejects a broken schema', () => expect(() => validateSchema({ type: 'wat' }, 1)).toThrow())
  it('writes paths', () => expect(readablePath('/a/0/b c/d~1e')).toBe('a[0]["b c"]["d/e"]'))
})
