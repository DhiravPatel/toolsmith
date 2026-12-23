import { describe, expect, it } from 'vitest'
import { compile, formatPath, JsonPathError, query, sliceIndices } from './jsonpath'

const store = {
  store: {
    book: [
      { category: 'reference', author: 'Nigel Rees', title: 'Sayings of the Century', price: 8.95 },
      { category: 'fiction', author: 'Evelyn Waugh', title: 'Sword of Honour', price: 12.99, tags: ['war'] },
      { category: 'fiction', author: 'Herman Melville', title: 'Moby Dick', isbn: '0-553-21311-3', price: 8.99, tags: [] },
      { category: 'fiction', author: 'J. R. R. Tolkien', title: 'The Lord of the Rings', isbn: '0-395-19395-8', price: 22.99 },
    ],
    bicycle: { color: 'red', price: 19.95 },
  },
  'odd key': { 'it\'s': 1, 'a.b': 2 },
  expensive: 10,
}

const values = (path: string, data: unknown = store) => query(data, path).map((m) => m.value)
const paths = (path: string, data: unknown = store) => query(data, path).map((m) => m.path)

describe('basic selectors', () => {
  it('root', () => {
    expect(values('$')).toEqual([store])
    expect(paths('$')).toEqual(['$'])
  })
  it('dot and bracket child', () => {
    expect(values('$.store.bicycle.color')).toEqual(['red'])
    expect(values("$['store']['bicycle']['color']")).toEqual(['red'])
    expect(values('$["store"]["bicycle"].price')).toEqual([19.95])
  })
  it('keys that need quoting', () => {
    expect(values("$['odd key']['it\\'s']")).toEqual([1])
    expect(values("$['odd key']['a.b']")).toEqual([2])
    expect(paths("$['odd key'].*")).toEqual(["$['odd key']['it\\'s']", "$['odd key']['a.b']"])
  })
  it('missing keys give no results', () => {
    expect(values('$.nope')).toEqual([])
    expect(values('$.store.book.title')).toEqual([])
    expect(values('$.expensive.foo')).toEqual([])
  })
  it('array index, negative index, out of range', () => {
    expect(values('$.store.book[0].title')).toEqual(['Sayings of the Century'])
    expect(values('$.store.book[-1].title')).toEqual(['The Lord of the Rings'])
    expect(values('$.store.book[-2].author')).toEqual(['Herman Melville'])
    expect(values('$.store.book[10]')).toEqual([])
    expect(values('$.store.book[-10]')).toEqual([])
    expect(values('$.store.bicycle[0]')).toEqual([])
  })
  it('wildcards on arrays and objects', () => {
    expect(values('$.store.book[*].author')).toHaveLength(4)
    expect(values('$.store.book.*.price')).toEqual([8.95, 12.99, 8.99, 22.99])
    expect(values('$.store.bicycle.*')).toEqual(['red', 19.95])
    expect(values('$.expensive.*')).toEqual([])
  })
  it('allows the leading $ to be omitted', () => {
    expect(values('store.bicycle.color')).toEqual(['red'])
    expect(values('.expensive')).toEqual([10])
    expect(values('[0]', [5, 6])).toEqual([5])
  })
  it('tolerates whitespace', () => {
    expect(values('$.store.book[ 0 , 1 ].price')).toEqual([8.95, 12.99])
    expect(values(' $ .store .bicycle ')).toEqual([store.store.bicycle])
  })
})

describe('recursive descent', () => {
  it('..key collects every match in document order', () => {
    expect(values('$..author')).toEqual(['Nigel Rees', 'Evelyn Waugh', 'Herman Melville', 'J. R. R. Tolkien'])
    expect(values('$..price')).toEqual([8.95, 12.99, 8.99, 22.99, 19.95])
  })
  it('..* returns all descendants (not the root)', () => {
    const all = values('$..*', { a: [1, { b: 2 }] })
    expect(all).toEqual([[1, { b: 2 }], 1, { b: 2 }, 2])
  })
  it('..[n] and ..[*]', () => {
    expect(values('$..book[2].title')).toEqual(['Moby Dick'])
    expect(values('$..[0]', { a: [1, [2, 3]] })).toEqual([1, 2])
  })
  it('..[?()] filters descendants', () => {
    expect(values('$..[?(@.price > 20)].title')).toEqual(['The Lord of the Rings'])
  })
  it('reports paths of descendant matches', () => {
    expect(paths('$..color')).toEqual(['$.store.bicycle.color'])
  })
})

describe('slices', () => {
  it('start:end', () => {
    expect(values('$.store.book[0:2].price')).toEqual([8.95, 12.99])
    expect(values('$.store.book[:2].price')).toEqual([8.95, 12.99])
    expect(values('$.store.book[2:].price')).toEqual([8.99, 22.99])
    expect(values('$.store.book[-2:].price')).toEqual([8.99, 22.99])
  })
  it('step and negative step', () => {
    const a = [0, 1, 2, 3, 4, 5, 6]
    expect(values('$[::2]', a)).toEqual([0, 2, 4, 6])
    expect(values('$[1:6:2]', a)).toEqual([1, 3, 5])
    expect(values('$[::-1]', a)).toEqual([6, 5, 4, 3, 2, 1, 0])
    expect(values('$[5:1:-2]', a)).toEqual([5, 3])
    expect(values('$[::0]', a)).toEqual([])
    expect(values('$[:]', a)).toEqual(a)
  })
  it('clamps out-of-range bounds', () => {
    expect(sliceIndices(3, -10, 10, 1)).toEqual([0, 1, 2])
    expect(sliceIndices(3, 10, -10, -1)).toEqual([2, 1, 0])
    expect(sliceIndices(0, null, null, null)).toEqual([])
  })
})

describe('unions', () => {
  it('indices', () => {
    expect(values('$.store.book[0,2].title')).toEqual(['Sayings of the Century', 'Moby Dick'])
    expect(values('$.store.book[-1,0].price')).toEqual([22.99, 8.95])
  })
  it('names', () => {
    expect(values("$.store.bicycle['color','price']")).toEqual(['red', 19.95])
    expect(values('$.store.book[0][author,title]')).toEqual(['Nigel Rees', 'Sayings of the Century'])
  })
  it('mixed selectors including slices', () => {
    expect(values('$[0, 3:5]', [0, 1, 2, 3, 4, 5])).toEqual([0, 3, 4])
  })
})

describe('filters', () => {
  it('numeric comparisons', () => {
    expect(values('$.store.book[?(@.price < 10)].title')).toEqual(['Sayings of the Century', 'Moby Dick'])
    expect(values('$.store.book[?(@.price <= 8.99)].price')).toEqual([8.95, 8.99])
    expect(values('$.store.book[?(@.price > 12.99)].price')).toEqual([22.99])
    expect(values('$.store.book[?(@.price >= 12.99)].price')).toEqual([12.99, 22.99])
  })
  it('equality with strings, numbers, booleans, null', () => {
    expect(values("$.store.book[?(@.category == 'reference')].author")).toEqual(['Nigel Rees'])
    expect(values('$.store.book[?(@.category != "fiction")].author')).toEqual(['Nigel Rees'])
    expect(values('$[?(@.ok == true)].id', [{ id: 1, ok: true }, { id: 2, ok: false }])).toEqual([1])
    expect(values('$[?(@.v == null)].id', [{ id: 1, v: null }, { id: 2, v: 0 }, { id: 3 }])).toEqual([1])
    expect(values('$[?(@ == 2)]', [1, 2, '2'])).toEqual([2])
    expect(values('$[?(@ === 2)]', [1, 2])).toEqual([2])
  })
  it('deep equality for objects and arrays', () => {
    expect(values('$[?(@.t == $.want)].id', Object.assign([{ id: 1, t: [1, 2] }, { id: 2, t: [2, 1] }], {}))).toEqual([])
    const data = { want: [1, 2], items: [{ id: 1, t: [1, 2] }, { id: 2, t: [2, 1] }] }
    expect(values('$.items[?(@.t == $.want)].id', data)).toEqual([1])
  })
  it('does not compare across types with < >', () => {
    expect(values('$[?(@ < 5)]', [1, '1', null, true, 9])).toEqual([1])
    expect(values("$[?(@ > 'b')]", ['a', 'c', 5])).toEqual(['c'])
  })
  it('existence checks', () => {
    expect(values('$.store.book[?(@.isbn)].title')).toEqual(['Moby Dick', 'The Lord of the Rings'])
    expect(values('$.store.book[?(!@.isbn)].title')).toEqual(['Sayings of the Century', 'Sword of Honour'])
    // Empty arrays and null still exist.
    expect(values('$.store.book[?(@.tags)].title')).toEqual(['Sword of Honour', 'Moby Dick'])
  })
  it('&& || ! and parentheses with precedence', () => {
    expect(values('$.store.book[?(@.price < 10 && @.tags)].title')).toEqual(['Moby Dick'])
    expect(values("$.store.book[?(@.price > 20 || @.category == 'reference')].price")).toEqual([8.95, 22.99])
    expect(values("$.store.book[?(@.isbn && (@.price < 9 || @.price > 20))].title")).toEqual(['Moby Dick', 'The Lord of the Rings'])
    // && binds tighter than ||
    expect(values('$[?(@.a || @.b && @.c)].id', [{ id: 1, a: 1 }, { id: 2, b: 1 }, { id: 3, b: 1, c: 1 }])).toEqual([1, 3])
    expect(values('$[?(!(@.a || @.b))].id', [{ id: 1, a: 1 }, { id: 2 }])).toEqual([2])
    expect(values('$[?(!!@.a)].id', [{ id: 1, a: 1 }, { id: 2 }])).toEqual([1])
  })
  it('regex match', () => {
    expect(values('$.store.book[?(@.author =~ /tolkien/i)].title')).toEqual(['The Lord of the Rings'])
    expect(values('$.store.book[?(@.title =~ /^S/)].title')).toEqual(['Sayings of the Century', 'Sword of Honour'])
    expect(values('$[?(@ =~ /a\\/b/)]', ['a/b', 'ab'])).toEqual(['a/b'])
    expect(values('$[?(@ =~ /[/]x/)]', ['/x', 'x'])).toEqual(['/x'])
    // g flag must not make repeated tests stateful.
    expect(values('$[?(@ =~ /a/g)]', ['a', 'a', 'a'])).toHaveLength(3)
    // Non-strings never match.
    expect(values('$[?(@ =~ /1/)]', [1, '1'])).toEqual(['1'])
  })
  it('length of arrays and strings', () => {
    expect(values('$.store.book[?(@.tags.length > 0)].title')).toEqual(['Sword of Honour'])
    expect(values('$[?(@.length == 2)]', ['ab', 'abc', [1, 2]])).toEqual(['ab', [1, 2]])
    expect(values('$.store.book.length')).toEqual([4])
    // An object's own "length" key wins.
    expect(values('$.length', { length: 'own' })).toEqual(['own'])
  })
  it('comparisons against the root ($)', () => {
    expect(values('$.store.book[?(@.price > $.expensive)].price')).toEqual([12.99, 22.99])
  })
  it('filters apply to object members too', () => {
    expect(values('$.store[?(@.color)]')).toEqual([store.store.bicycle])
  })
  it('RFC 9535 style filter without parentheses', () => {
    expect(values('$.store.book[?@.price < 9].price')).toEqual([8.95, 8.99])
  })
  it('nested filters', () => {
    const data = [{ id: 1, items: [{ q: 1 }, { q: 5 }] }, { id: 2, items: [{ q: 2 }] }]
    expect(values('$[?(@.items[?(@.q > 4)])].id', data)).toEqual([1])
  })
  it('literal truthiness and missing comparisons', () => {
    expect(values('$[?(true)]', [1, 2])).toEqual([1, 2])
    expect(values('$[?(false)]', [1, 2])).toEqual([])
    expect(values('$[?(@.missing < 3)]', [{ a: 1 }])).toEqual([])
    expect(values('$[?(@.missing != 3)]', [{ a: 1 }])).toEqual([{ a: 1 }])
  })
  it('scalars and primitives have no children to filter', () => {
    expect(values('$[?(@)]', 5)).toEqual([])
  })
})

describe('paths and formatting', () => {
  it('formats normalised paths', () => {
    expect(formatPath([])).toBe('$')
    expect(formatPath(['items', 2, 'price'])).toBe('$.items[2].price')
    expect(formatPath(['a b', "q'"])).toBe("$['a b']['q\\'']")
    expect(formatPath(['1x'])).toBe("$['1x']")
  })
  it('match exposes keys', () => {
    expect(query(store, '$.store.book[1].price')[0].keys).toEqual(['store', 'book', 1, 'price'])
  })
})

describe('errors', () => {
  const err = (p: string) => {
    try {
      compile(p)
    } catch (e) {
      expect(e).toBeInstanceOf(JsonPathError)
      return (e as JsonPathError).message
    }
    throw new Error(`expected ${p} to fail`)
  }
  it('rejects malformed expressions with a position', () => {
    expect(err('')).toMatch(/Enter a JSONPath/)
    expect(err('$.store[')).toMatch(/ended/)
    expect(err('$.store[0')).toMatch(/Unclosed|Expected/)
    expect(err("$['abc")).toMatch(/Unterminated string/)
    expect(err('$.')).toMatch(/after "\."/)
    expect(err('$..')).toMatch(/after "\.\."/)
    expect(err('$[?(@.a < )]')).toMatch(/Unexpected|Expected/)
    expect(err('$[?(@.a =~ /abc)]')).toMatch(/Unterminated regular expression/)
    expect(err('$[?(@.a =~ /(/)]')).toMatch(/Invalid regular expression/)
    expect(err('$[?(@.a == 1]')).toMatch(/Expected "\)"/)
    expect(err('$.a b')).toMatch(/Unexpected "b"/)
    expect(err('$[?(foo)]')).toMatch(/position/)
  })
  it('never evaluates code', () => {
    expect(() => compile('$[?(alert(1))]')).toThrow(JsonPathError)
    expect(() => compile('$[(@.length-1)]')).toThrow(JsonPathError)
  })
})
