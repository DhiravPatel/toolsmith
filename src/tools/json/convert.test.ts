import { describe, expect, it } from 'vitest'
import { csvToJson, inferValue, jsonToCsv, jsonToXml, jsonToYaml, unflattenObject, xmlName, xmlToJson, yamlToJson, type CsvToJsonOptions, type JsonToXmlOptions } from './convert'

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(`expected success: ${JSON.stringify(r)}`)
  return r as Extract<T, { ok: true }>
}
const bad = <T extends { ok: boolean }>(r: T) => {
  if (r.ok) throw new Error('expected failure')
  return r as Extract<T, { ok: false }>
}

describe('JSON → YAML', () => {
  it('converts with indent', () => {
    const r = ok(jsonToYaml('{"a":1,"b":{"c":[1,"x",true,null]}}', { indent: 2, sortKeys: false }))
    expect(r.text).toBe('a: 1\nb:\n  c:\n    - 1\n    - x\n    - true\n    - null\n')
    expect(ok(jsonToYaml('{"b":{"c":1}}', { indent: 4, sortKeys: false })).text).toBe('b:\n    c: 1\n')
  })
  it('sorts keys', () => {
    expect(ok(jsonToYaml('{"b":1,"a":2}', { indent: 2, sortKeys: true })).text).toBe('a: 2\nb: 1\n')
  })
  it('quotes strings that would change type and does not fold long lines', () => {
    const r = ok(jsonToYaml(JSON.stringify({ s: 'true', n: '123', long: 'x '.repeat(80).trim() }), { indent: 2, sortKeys: false }))
    expect(r.text).toContain('s: "true"')
    expect(r.text).toContain('n: "123"')
    expect(r.text.split('\n').find((l) => l.startsWith('long'))!.length).toBeGreaterThan(150)
  })
  it('reports JSON errors', () => {
    const r = bad(jsonToYaml('{"a":}', { indent: 2, sortKeys: false }))
    expect(r.source).toBe('json')
    expect(r.error.line).toBe(1)
  })
})

describe('YAML → JSON', () => {
  const o = { indent: 2 as const, sortKeys: false }
  it('converts a single document', () => {
    const r = ok(yamlToJson('name: app\nreplicas: 3\nports:\n  - 80\n  - 443\nenabled: yes\nnothing: ~\n', o))
    expect(JSON.parse(r.text)).toEqual({ name: 'app', replicas: 3, ports: [80, 443], enabled: 'yes', nothing: null })
    expect(r.documents).toBe(1)
  })
  it('multiple documents become an array', () => {
    const r = ok(yamlToJson('a: 1\n---\nb: 2\n---\nc: 3\n', o))
    expect(JSON.parse(r.text)).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }])
    expect(r.documents).toBe(3)
  })
  it('ignores a trailing empty document', () => {
    expect(JSON.parse(ok(yamlToJson('a: 1\n---\n', o)).text)).toEqual({ a: 1 })
  })
  it('resolves anchors and aliases', () => {
    const r = ok(yamlToJson('base: &b\n  x: 1\nother:\n  <<: *b\n  y: 2\nref: *b\n', o))
    expect(JSON.parse(r.text)).toMatchObject({ base: { x: 1 }, ref: { x: 1 } })
  })
  it('empty input is null', () => {
    expect(ok(yamlToJson('', o)).text).toBe('null')
  })
  it('sorts keys and honours tab indent', () => {
    expect(ok(yamlToJson('b: 1\na: {d: 1, c: 2}', { indent: 'tab', sortKeys: true })).text).toBe('{\n\t"a": {\n\t\t"c": 2,\n\t\t"d": 1\n\t},\n\t"b": 1\n}')
  })
  it('makes non-JSON values safe', () => {
    expect(JSON.parse(ok(yamlToJson('a: .inf\nb: !!set {x, y}\n', o)).text)).toEqual({ a: 'Infinity', b: ['x', 'y'] })
  })
  it('reports errors with line numbers', () => {
    const r = bad(yamlToJson('a: 1\nb: [1, 2\nc: 3\n', o))
    expect(r.source).toBe('yaml')
    expect(r.error.line).toBeGreaterThanOrEqual(2)
    expect(r.error.message.length).toBeGreaterThan(0)
    const dup = bad(yamlToJson('a: 1\na: 2\n', o))
    expect(dup.error.line).toBe(2)
    expect(dup.error.message).toMatch(/unique/i)
  })
  it('reports errors in later documents', () => {
    const r = bad(yamlToJson('a: 1\n---\nb: : :\n  - x\n', o))
    expect(r.error.line).toBeGreaterThanOrEqual(3)
  })
})

describe('XML', () => {
  const xo = { attrPrefix: '@_', parseValues: true, indent: 2 as const }
  it('XML → JSON with attributes and typed values', () => {
    const r = ok(xmlToJson('<?xml version="1.0"?>\n<book id="7" available="true"><title lang="en">Dune</title><price>9.99</price><isbn>0042</isbn><tag>a</tag><tag>b</tag></book>', xo))
    expect(JSON.parse(r.text)).toEqual({
      book: { '@_id': 7, '@_available': true, title: { '#text': 'Dune', '@_lang': 'en' }, price: 9.99, isbn: '0042', tag: ['a', 'b'] },
    })
  })
  it('keeps text when value parsing is off and uses a custom prefix', () => {
    const r = ok(xmlToJson('<a n="1"><b>2</b></a>', { ...xo, parseValues: false, attrPrefix: '$' }))
    expect(JSON.parse(r.text)).toEqual({ a: { $n: '1', b: '2' } })
  })
  it('reports invalid XML with line and column', () => {
    const r = bad(xmlToJson('<a>\n  <b>\n</a>', xo))
    expect(r.error.line).toBe(3)
    expect(r.error.message).toMatch(/closing tag/)
    expect(bad(xmlToJson('plain text', xo)).error.line).toBe(1)
  })

  const jo: JsonToXmlOptions = { attrPrefix: '@_', rootName: 'root', autoRoot: true, pretty: true, indent: 2, declaration: false }
  it('JSON → XML uses a single top-level key as the root', () => {
    const r = ok(jsonToXml('{"book":{"@_id":7,"title":"Dune","tag":["a","b"]}}', jo))
    expect(r.root).toBe('book')
    expect(r.text).toBe('<book id="7">\n  <title>Dune</title>\n  <tag>a</tag>\n  <tag>b</tag>\n</book>')
  })
  it('wraps in the root element otherwise, arrays as <item>', () => {
    expect(ok(jsonToXml('{"a":1,"b":2}', { ...jo, rootName: 'data' })).text).toBe('<data>\n  <a>1</a>\n  <b>2</b>\n</data>')
    expect(ok(jsonToXml('[1,2]', { ...jo, pretty: false })).text).toBe('<root><item>1</item><item>2</item></root>')
    expect(ok(jsonToXml('{"book":{"a":1}}', { ...jo, autoRoot: false, pretty: false })).text).toBe('<root><book><a>1</a></book></root>')
  })
  it('escapes text, sanitises names, adds a declaration', () => {
    const r = ok(jsonToXml('{"first name":"a<b","1x":true}', { ...jo, pretty: false, declaration: true }))
    expect(r.text).toBe('<?xml version="1.0" encoding="UTF-8"?><root><first_name>a&lt;b</first_name><_1x>true</_1x></root>')
  })
  it('round-trips', () => {
    const xml = ok(jsonToXml('{"catalog":{"item":[{"@_sku":"A","name":"Pen"},{"@_sku":"B","name":"Ink"}]}}', jo)).text
    expect(JSON.parse(ok(xmlToJson(xml, xo)).text)).toEqual({ catalog: { item: [{ '@_sku': 'A', name: 'Pen' }, { '@_sku': 'B', name: 'Ink' }] } })
  })
  it('xmlName', () => {
    expect(xmlName('ok')).toBe('ok')
    expect(xmlName('a b')).toBe('a_b')
    expect(xmlName('9lives')).toBe('_9lives')
    expect(xmlName('')).toBe('_')
  })
  it('reports JSON errors', () => {
    expect(bad(jsonToXml('{', jo)).source).toBe('json')
  })
})

describe('JSON → CSV', () => {
  it('flattens nested keys and serialises arrays', () => {
    const r = ok(jsonToCsv('[{"id":1,"user":{"name":"Ada","tags":["a","b"]}},{"id":2,"user":{"name":"Bob, Jr."},"extra":true}]', { delimiter: ',', header: true }))
    expect(r.text).toBe('id,user.name,user.tags,extra\n1,Ada,"[""a"",""b""]",\n2,"Bob, Jr.",,true')
    expect(r.table.columns).toEqual(['id', 'user.name', 'user.tags', 'extra'])
  })
  it('delimiters and header off', () => {
    expect(ok(jsonToCsv('[{"a":1,"b":2}]', { delimiter: ';', header: true })).text).toBe('a;b\n1;2')
    expect(ok(jsonToCsv('[{"a":1,"b":2}]', { delimiter: '\t', header: false })).text).toBe('1\t2')
    expect(ok(jsonToCsv('[{"a":"x|y"}]', { delimiter: '|', header: true })).text).toBe('a\n"x|y"')
  })
  it('uses the first array property of an object', () => {
    expect(ok(jsonToCsv('{"items":[{"a":1}]}', { delimiter: ',', header: true })).text).toBe('a\n1')
  })
  it('rejects scalars and invalid JSON', () => {
    expect(bad(jsonToCsv('42', { delimiter: ',', header: true })).error.message).toMatch(/array of objects/)
    expect(bad(jsonToCsv('[', { delimiter: ',', header: true })).source).toBe('json')
  })
})

describe('CSV → JSON', () => {
  const co: CsvToJsonOptions = { delimiter: '', header: true, inferTypes: true, unflatten: false, indent: 2 }
  it('infers types', () => {
    const r = ok(csvToJson('id,name,active,score,zip,note\n1,Ada,true,9.5,02134,\n2,Bob,FALSE,-3,10001,null', co))
    expect(JSON.parse(r.text)).toEqual([
      { id: 1, name: 'Ada', active: true, score: 9.5, zip: '02134', note: null },
      { id: 2, name: 'Bob', active: false, score: -3, zip: 10001, note: null },
    ])
    expect(r.rows).toBe(2)
  })
  it('keeps strings when inference is off', () => {
    expect(JSON.parse(ok(csvToJson('a,b\n1,true', { ...co, inferTypes: false })).text)).toEqual([{ a: '1', b: 'true' }])
  })
  it('auto-detects delimiters', () => {
    const r = ok(csvToJson('a;b\n1;2', co))
    expect(JSON.parse(r.text)).toEqual([{ a: 1, b: 2 }])
    expect(r.delimiter).toBe(';')
    expect(JSON.parse(ok(csvToJson('a\tb\n1\t2', co)).text)).toEqual([{ a: 1, b: 2 }])
  })
  it('no header gives arrays', () => {
    expect(JSON.parse(ok(csvToJson('1,x\n2,y', { ...co, header: false })).text)).toEqual([
      [1, 'x'],
      [2, 'y'],
    ])
  })
  it('unflattens dotted keys and parses JSON cells (round trip)', () => {
    const csv = ok(jsonToCsv('[{"id":1,"user":{"name":"Ada","tags":["a","b"]}}]', { delimiter: ',', header: true })).text
    expect(JSON.parse(ok(csvToJson(csv, { ...co, unflatten: true })).text)).toEqual([{ id: 1, user: { name: 'Ada', tags: ['a', 'b'] } }])
  })
  it('handles quoted fields, BOM, blank lines and duplicate headers', () => {
    const r = ok(csvToJson('\ufeffa,a,b\n"x, y","he said ""hi""",\n\n', co))
    expect(JSON.parse(r.text)).toEqual([{ a: 'x, y', a_2: 'he said "hi"', b: null }])
  })
  it('warns about ragged rows', () => {
    const r = ok(csvToJson('a,b\n1,2,3', co))
    expect(r.warnings[0]).toMatch(/Row 2 has 3 fields/)
  })
  it('reports unterminated quotes with a row', () => {
    const r = bad(csvToJson('a,b\n"oops,1\n2,3', co))
    expect(r.source).toBe('csv')
    expect(r.error.message).toMatch(/quote/i)
  })
  it('empty input', () => {
    expect(ok(csvToJson('', co)).text).toBe('[]')
  })
  it('inferValue edge cases', () => {
    expect(inferValue('9007199254740993')).toBe('9007199254740993')
    expect(inferValue('1e3')).toBe(1000)
    expect(inferValue('{"a":1}')).toEqual({ a: 1 })
    expect(inferValue('[broken')).toBe('[broken')
    expect(inferValue('  ')).toBeNull()
  })
  it('unflattenObject keeps conflicting keys flat', () => {
    expect(unflattenObject({ 'a.b': 1, 'a.c': 2, d: 3 })).toEqual({ a: { b: 1, c: 2 }, d: 3 })
    expect(unflattenObject({ a: 1, 'a.b': 2 })).toEqual({ a: 1, 'a.b': 2 })
    expect(unflattenObject({ 'a.b': 2, a: 1 })).toEqual({ a: 1, 'a.b': 2 })
    expect(unflattenObject({ 'a..b': 1 })).toEqual({ 'a..b': 1 })
  })
})
