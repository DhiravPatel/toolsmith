import { describe, expect, it } from 'vitest'
import { convert, splitWords, toAlternating, toCamel, toCobol, toDot, toInverse, toKebab, toPascal, toPath, toScreamingSnake, toSentence, toSlug, toSnake, toTitle, toTrain } from './caseLib'

describe('splitWords', () => {
  it('splits on separators and punctuation', () => {
    expect(splitWords('hello world')).toEqual(['hello', 'world'])
    expect(splitWords('foo_bar-baz.qux/quux')).toEqual(['foo', 'bar', 'baz', 'qux', 'quux'])
    expect(splitWords('  --Hello,   World!!  ')).toEqual(['Hello', 'World'])
  })
  it('splits camel and Pascal boundaries', () => {
    expect(splitWords('helloWorld')).toEqual(['hello', 'World'])
    expect(splitWords('HelloWorldAgain')).toEqual(['Hello', 'World', 'Again'])
  })
  it('handles acronyms', () => {
    expect(splitWords('XMLHttpRequest')).toEqual(['XML', 'Http', 'Request'])
    expect(splitWords('parseHTMLString')).toEqual(['parse', 'HTML', 'String'])
    expect(splitWords('getID')).toEqual(['get', 'ID'])
    expect(splitWords('HTML')).toEqual(['HTML'])
  })
  it('keeps digits with the preceding word', () => {
    expect(splitWords('utf8String')).toEqual(['utf8', 'String'])
    expect(splitWords('base64Encode')).toEqual(['base64', 'Encode'])
    expect(splitWords('version 2 release')).toEqual(['version', '2', 'release'])
  })
  it('drops apostrophes inside words and handles unicode', () => {
    expect(splitWords("don't stop")).toEqual(['dont', 'stop'])
    expect(splitWords('crèmeBrûlée')).toEqual(['crème', 'Brûlée'])
  })
  it('returns nothing for empty or symbol-only input', () => {
    expect(splitWords('')).toEqual([])
    expect(splitWords('--- !!')).toEqual([])
  })
})

describe('programmer cases', () => {
  const src = 'XMLHttpRequest handler'
  it('converts', () => {
    expect(toCamel(src)).toBe('xmlHttpRequestHandler')
    expect(toPascal(src)).toBe('XmlHttpRequestHandler')
    expect(toSnake(src)).toBe('xml_http_request_handler')
    expect(toScreamingSnake(src)).toBe('XML_HTTP_REQUEST_HANDLER')
    expect(toKebab(src)).toBe('xml-http-request-handler')
    expect(toCobol(src)).toBe('XML-HTTP-REQUEST-HANDLER')
    expect(toTrain(src)).toBe('Xml-Http-Request-Handler')
    expect(toDot(src)).toBe('xml.http.request.handler')
    expect(toPath(src)).toBe('xml/http/request/handler')
  })
  it('round-trips between cases', () => {
    expect(toCamel(toSnake('myVariableName'))).toBe('myVariableName')
    expect(toPascal('user_id')).toBe('UserId')
  })
})

describe('prose cases', () => {
  it('title case applies the small-words rule', () => {
    expect(toTitle('the lord of the rings')).toBe('The Lord of the Rings')
    expect(toTitle('a tale of two cities')).toBe('A Tale of Two Cities')
    expect(toTitle('what are you looking at')).toBe('What Are You Looking At')
    expect(toTitle('star wars: a new hope')).toBe('Star Wars: A New Hope')
  })
  it('title case expands identifiers', () => {
    expect(toTitle('user_first_name')).toBe('User First Name')
  })
  it('sentence case', () => {
    expect(toSentence('HELLO WORLD. this is GREAT! and i agree')).toBe('Hello world. This is great! And I agree')
  })
  it('alternating and inverse', () => {
    expect(toAlternating('hello world')).toBe('hElLo WoRlD')
    expect(toInverse('Hello World')).toBe('hELLO wORLD')
  })
  it('slug strips accents', () => {
    expect(toSlug('Crème Brûlée & Café!')).toBe('creme-brulee-cafe')
    expect(toSlug('Straße — Ærø')).toBe('strasse-aero')
    expect(toSlug("  Don't Panic  ")).toBe('dont-panic')
    expect(toSlug('helloWorld')).toBe('hello-world')
  })
})

describe('convert', () => {
  it('converts per line when asked', () => {
    expect(convert('foo bar\nbaz qux', toCamel, true)).toBe('fooBar\nbazQux')
    expect(convert('foo bar\nbaz qux', toCamel, false)).toBe('fooBarBazQux')
  })
})
