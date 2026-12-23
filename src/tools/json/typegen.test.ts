import { describe, expect, it } from 'vitest'
import { buildModel, camelCase, DEFAULT_TYPEGEN, generateTypes, goName, infer, merge, pascalCase, singular, snakeCase, type Lang, type TypegenOptions } from './typegen'

const gen = (v: unknown, o: Partial<TypegenOptions> = {}) => generateTypes(v, { ...DEFAULT_TYPEGEN, ...o })

const order = {
  id: 'ord_1',
  total: 12.5,
  count: 3,
  customer: { name: 'Ada', email: null },
  items: [
    { sku: 'A', qty: 1, price: 129 },
    { sku: 'B', qty: 2, price: 39.5, tags: ['x'] },
  ],
  'first name': 'x',
  categories: [],
}

describe('naming helpers', () => {
  it('pascalCase / camelCase / snakeCase', () => {
    expect(pascalCase('shipping_address')).toBe('ShippingAddress')
    expect(pascalCase('createdAt')).toBe('CreatedAt')
    expect(pascalCase('first name')).toBe('FirstName')
    expect(pascalCase('2fa')).toBe('T2fa')
    expect(pascalCase('')).toBe('Type')
    expect(pascalCase('HTMLParser')).toBe('HTMLParser')
    expect(camelCase('user_id')).toBe('userId')
    expect(snakeCase('createdAt')).toBe('created_at')
    expect(snakeCase('HTTPStatus')).toBe('http_status')
    expect(snakeCase('first name')).toBe('first_name')
    expect(snakeCase('9lives')).toBe('field_9lives')
    expect(snakeCase('!!!')).toBe('field')
  })
  it('singular', () => {
    expect(singular('items')).toBe('item')
    expect(singular('Categories')).toBe('Category')
    expect(singular('boxes')).toBe('box')
    expect(singular('addresses')).toBe('address')
    expect(singular('People')).toBe('Person')
    expect(singular('status')).toBe('status')
    expect(singular('data')).toBe('data')
    expect(singular('Days')).toBe('Day')
  })
  it('goName handles initialisms', () => {
    expect(goName('id')).toBe('ID')
    expect(goName('userId')).toBe('UserID')
    expect(goName('avatar_url')).toBe('AvatarURL')
    expect(goName('3d')).toBe('Field3d')
  })
})

describe('inference', () => {
  it('merges array elements: missing fields become optional, nulls nullable', () => {
    const m = buildModel([{ a: 1, b: 'x' }, { a: 2.5, b: null }, { a: 3 }], 'Row')
    const item = m.decls[0]
    expect(item.name).toBe('RowItem')
    expect(item.count).toBe(3)
    expect(item.fields.get('a')!.shape).toEqual({ number: { integer: false } })
    expect(item.fields.get('b')!.seen).toBe(2)
    expect(item.fields.get('b')!.shape).toEqual({ string: true, null: true })
  })
  it('merge combines kinds', () => {
    expect(merge(infer(1), infer('x'))).toEqual({ number: { integer: true }, string: true })
    expect(merge(infer([1]), infer([]))).toEqual({ array: { number: { integer: true } } })
  })
  it('names nested types from keys, singularises array items, dedupes names and reuses identical shapes', () => {
    const m = buildModel(
      {
        user: { name: 'a' },
        owner: { name: 'b' },
        posts: [{ id: 1 }],
        meta: { user: { id: 1, role: 'x' } },
      },
      'Root',
    )
    const names = m.decls.map((d) => d.name)
    expect(names).toContain('Root')
    expect(names).toContain('User')
    expect(names).toContain('Post')
    // owner has the same shape as user → reuses User
    expect(names).not.toContain('Owner')
    // A different "user" shape gets a unique name
    expect(names).toContain('User2')
  })
})

describe('TypeScript', () => {
  it('interfaces with optional, nullable, unknown[] and quoted keys', () => {
    const out = gen(order)
    expect(out).toContain('export interface Root {')
    expect(out).toContain('  items: Item[]')
    expect(out).toContain('  tags?: string[]')
    expect(out).toContain('  "first name": string')
    expect(out).toContain('  categories: unknown[]')
    expect(out).toContain('export interface Customer {\n  name: string\n  email: null\n}')
  })
  it('type aliases, no export, readonly', () => {
    const out = gen({ a: 1 }, { tsStyle: 'type', exportTypes: false, readonly: true })
    expect(out).toBe('type Root = {\n  readonly a: number\n}\n')
  })
  it('null unions and mixed arrays', () => {
    const out = gen([{ v: 1 }, { v: null }, { v: 'x' }], { rootName: 'rows' })
    expect(out).toContain('export type Rows = RowsItem[]')
    expect(out).toContain('  v: string | number | null')
    expect(gen({ m: [1, 'a'] })).toContain('m: (string | number)[]')
  })
  it('primitive and empty roots', () => {
    expect(gen('x')).toBe('export type Root = string\n')
    expect(gen(null)).toBe('export type Root = null\n')
    expect(gen([])).toBe('export type Root = unknown[]\n')
    expect(gen({})).toBe('export interface Root {\n}\n')
  })
  it('custom root name is PascalCased', () => {
    expect(gen({ a: 1 }, { rootName: 'api response' })).toContain('interface ApiResponse')
  })
})

describe('Zod', () => {
  it('defines dependencies first and uses optional/nullable', () => {
    const out = gen({ user: { name: 'a', nick: null }, list: [{ a: 1 }, {}] }, { lang: 'zod' })
    expect(out.startsWith("import { z } from 'zod'")).toBe(true)
    expect(out.indexOf('const UserSchema')).toBeLessThan(out.indexOf('const RootSchema'))
    expect(out).toContain('nick: z.null(),')
    expect(out).toContain('a: z.number().optional(),')
    expect(out).toContain('list: z.array(ListItemSchema),')
    expect(out).toContain('export type Root = z.infer<typeof RootSchema>')
    expect(gen([{ v: 1 }, { v: 'x' }, { v: null }], { lang: 'zod' })).toContain('v: z.union([z.string(), z.number()]).nullable(),')
  })
})

describe('JSON Schema', () => {
  it('produces a valid 2020-12 document with $defs and required', () => {
    const s = JSON.parse(gen(order, { lang: 'jsonschema' }))
    expect(s.$schema).toBe('https://json-schema.org/draft/2020-12/schema')
    expect(s.type).toBe('object')
    expect(s.properties.count).toEqual({ type: 'integer' })
    expect(s.properties.total).toEqual({ type: 'number' })
    expect(s.properties.items).toEqual({ type: 'array', items: { $ref: '#/$defs/Item' } })
    expect(s.properties.categories).toEqual({ type: 'array' })
    expect(s.$defs.Item.required).toEqual(['sku', 'qty', 'price'])
    expect(s.$defs.Customer.properties.email).toEqual({ type: 'null' })
    expect(s.required).toContain('first name')
  })
  it('unions use type arrays or anyOf', () => {
    const s = JSON.parse(gen([{ v: 1 }, { v: null }, { v: { a: 1 } }], { lang: 'jsonschema' }))
    expect(s.type).toBe('array')
    const item = s.$defs[s.items.$ref.split('/').pop()]
    expect(item.properties.v.anyOf).toEqual([{ $ref: '#/$defs/V' }, { type: ['integer', 'null'] }])
  })
})

describe('Go', () => {
  it('structs with json tags, pointers and omitempty', () => {
    const out = gen({ user_id: 1, profile: { avatar_url: 'x' }, list: [{ a: 1, o: { z: 1 } }, { a: 2 }], maybe: null, n: 1.5 }, { lang: 'go' })
    expect(out).toContain('package main')
    expect(out).toMatch(/UserID\s+int64\s+`json:"user_id"`/)
    expect(out).toMatch(/Profile\s+Profile\s+`json:"profile"`/)
    expect(out).toMatch(/AvatarURL string `json:"avatar_url"`/)
    expect(out).toMatch(/O\s+\*O\s+`json:"o,omitempty"`/)
    expect(out).toMatch(/Maybe\s+any\s+`json:"maybe"`/)
    expect(out).toMatch(/N\s+float64/)
    expect(gen([1, 2], { lang: 'go' })).toContain('type Root []int64')
  })
  it('nullable primitives become pointers and duplicate field names are suffixed', () => {
    const out = gen([{ a: 'x', 'a!': 1 }, { a: null, 'a!': 2 }], { lang: 'go' })
    expect(out).toMatch(/A\s+\*string/)
    expect(out).toMatch(/A2\s+int64\s+`json:"a!"`/)
  })
})

describe('Python', () => {
  it('pydantic v2 models with aliases, keywords and optional defaults', () => {
    const out = gen([{ firstName: 'a', class: 1, tags: ['x'] }, { firstName: 'b', class: 2 }], { lang: 'python', pyStyle: 'pydantic' })
    expect(out).toContain('from pydantic import BaseModel, ConfigDict, Field')
    expect(out).toContain('class RootItem(BaseModel):')
    expect(out).toContain('model_config = ConfigDict(populate_by_name=True)')
    expect(out).toContain('first_name: str = Field(alias="firstName")')
    expect(out).toContain('class_: int = Field(alias="class")')
    expect(out).toContain('tags: list[str] | None = None')
    expect(out).toContain('Root = list[RootItem]')
  })
  it('dataclasses put optional fields last and define dependencies first', () => {
    const out = gen({ items: [{ opt: 1 }, { req: 'x' }, { req: 'y', opt: 2 }], meta: {} }, { lang: 'python', pyStyle: 'dataclass' })
    expect(out).toContain('from dataclasses import dataclass')
    expect(out.indexOf('class Item:')).toBeLessThan(out.indexOf('class Root:'))
    expect(out).toContain('@dataclass\nclass Item:\n    opt: int | None = None\n    req: str | None = None')
    expect(out).toContain('class Meta:\n    pass')
  })
  it('imports Any only when needed', () => {
    expect(gen({ a: 1 }, { lang: 'python' })).not.toContain('typing')
    expect(gen({ a: [] }, { lang: 'python' })).toContain('from typing import Any')
  })
})

describe('Rust', () => {
  it('serde structs with renames, options and keywords', () => {
    const out = gen([{ userName: 'a', type: 't', n: null }, { userName: 'b', type: 'u', n: 1, extra: true }], { lang: 'rust' })
    expect(out).toContain('use serde::{Deserialize, Serialize};')
    expect(out).toContain('pub type Root = Vec<RootItem>;')
    expect(out).toContain('#[serde(rename = "userName")]\n    pub user_name: String,')
    expect(out).toContain('pub r#type: String,')
    expect(out).toContain('pub n: Option<i64>,')
    expect(out).toContain('#[serde(default, skip_serializing_if = "Option::is_none")]\n    pub extra: Option<bool>,')
  })
})

describe('all languages', () => {
  it('handle awkward input without throwing', () => {
    const weird = { '': 1, 'a-b': [[1, 2], [3]], nested: [[{ x: 1 }]], 'π': 'pi', '"q"': true }
    for (const lang of ['typescript', 'zod', 'jsonschema', 'go', 'python', 'rust'] as Lang[]) {
      const out = gen(weird, { lang })
      expect(out.length).toBeGreaterThan(10)
      expect(out).not.toContain('undefined')
    }
  })
})
