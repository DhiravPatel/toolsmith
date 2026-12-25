import { describe, expect, it } from 'vitest'
import { decodeShare, encodeShare, isShareHash, sameShape } from './share'

describe('share links', () => {
  it('round-trips and is URL-safe', async () => {
    const v = { input: '{"é":"☕"}'.repeat(200), mode: 'format', on: true }
    const h = await encodeShare(v)
    expect(isShareHash(h)).toBe(true)
    expect(h).toMatch(/^#s=[\w-]+$/)
    expect(h.length).toBeLessThan(300)
    expect(await decodeShare(h)).toEqual(v)
  })
  it('returns null for damaged links and zip bombs', async () => {
    expect(await decodeShare('#s=%%%')).toBeNull()
    expect(await decodeShare('#s=AAAA')).toBeNull()
    expect(await decodeShare(await encodeShare({ input: 'a'.repeat(6_000_000) }))).toBeNull()
  })
  it('only accepts values shaped like the original', () => {
    expect([sameShape('x', ''), sameShape(1, ''), sameShape([], {}), sameShape({ a: 1 }, { a: 2 }), sameShape({}, { a: 2 }), sameShape(null, '')]).toEqual([true, false, false, true, false, false])
  })
})
