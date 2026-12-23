import { describe, expect, it } from 'vitest'
import { allFormats, closestNamed, closestTailwind, exportPalette, harmonies, hex, hex8, isInSrgb, parseColor, shadeScale } from './colorlib'
import { apcaContrast, composite, formatRatio, simulate, suggestPassing, wcagChecks, wcagRatio, type RGB } from './contrastlib'

const rgb = (h: string): RGB => {
  const c = composite(parseColor(h)!, parseColor('#fff')!)
  return c.fg
}
const fmt = (input: string) => Object.fromEntries(allFormats(parseColor(input)!).map((f) => [f.id, f.value]))

describe('parseColor', () => {
  it('accepts every CSS syntax and bare hex', () => {
    for (const s of ['#f00', 'f00', '#ff000080', 'rgb(255 0 0)', 'rgba(255,0,0,0.5)', 'hsl(0 100% 50%)', 'hwb(0 0% 0%)', 'lab(54.29% 80.8 69.89)', 'lch(54.29% 106.84 40.86)', 'oklab(0.628 0.2249 0.1258)', 'oklch(0.628 0.2577 29.23)', 'red', 'rebeccapurple']) {
      expect(parseColor(s), s).toBeDefined()
    }
    expect(parseColor('not-a-colour')).toBeUndefined()
    expect(parseColor('#12345')).toBeUndefined()
    expect(parseColor('')).toBeUndefined()
  })
})

describe('conversions', () => {
  it('formats a known colour', () => {
    const f = fmt('#ff0000')
    expect(f.hex).toBe('#ff0000')
    expect(f.rgb).toBe('rgb(255 0 0)')
    expect(f.hsl).toBe('hsl(0 100% 50%)')
    expect(f.hwb).toBe('hwb(0 0% 0%)')
    expect(f.cmyk).toBe('cmyk(0% 100% 100% 0%)')
    expect(f.oklch).toMatch(/^oklch\(0\.62\d+ 0\.25\d+ 29\.\d+\)$/)
  })
  it('keeps alpha', () => {
    const f = fmt('rgb(255 0 0 / 50%)')
    expect(f.hex8).toBe('#ff000080')
    expect(f.rgb).toBe('rgb(255 0 0 / 50%)')
  })
  it('round-trips through every format back to the same hex', () => {
    for (const h of ['#3b82f6', '#10b981', '#000000', '#ffffff', '#7f7f7f', '#ea580c', '#663399']) {
      for (const [id, value] of Object.entries(fmt(h))) {
        if (id === 'cmyk') continue
        expect(hex(parseColor(value)!), `${h} via ${id}: ${value}`).toBe(h)
      }
    }
  })
  it('gamut-maps out-of-sRGB colours', () => {
    const wide = parseColor('oklch(0.7 0.4 150)')!
    expect(isInSrgb(wide)).toBe(false)
    expect(hex(wide)).toMatch(/^#[0-9a-f]{6}$/)
    expect(hex8(parseColor('#abc')!)).toBe('#aabbccff')
  })
})

describe('closest matches', () => {
  it('finds exact Tailwind and named colours', () => {
    expect(closestTailwind(parseColor('#3b82f6')!).name).toBe('blue-500')
    expect(closestTailwind(parseColor('#ef4445')!).name).toBe('red-500')
    expect(closestTailwind(parseColor('#000')!).name).toBe('black')
    expect(closestNamed(parseColor('#ff0001')!).name).toBe('red')
    expect(closestNamed(parseColor('#663399')!).name).toBe('rebeccapurple')
  })
})

describe('palettes', () => {
  it('generates an 11-step scale with lightness descending', () => {
    const s = shadeScale(parseColor('#3b82f6')!)
    expect(s.map((x) => x.label)).toEqual(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'])
    expect(s.filter((x) => x.base)).toHaveLength(1)
    const lum = s.map((x) => wcagRatio(rgb(x.hex), { r: 0, g: 0, b: 0 }))
    for (let i = 1; i < lum.length; i++) expect(lum[i]).toBeLessThan(lum[i - 1])
  })
  it('builds harmonies and exports', () => {
    const h = harmonies(parseColor('#3b82f6')!)
    expect(h.find((x) => x.id === 'tetradic')!.swatches).toHaveLength(4)
    const s = shadeScale(parseColor('#3b82f6')!)
    expect(exportPalette('My Brand', s, 'tailwind', false)).toMatch(/^@theme \{\n {2}--color-my-brand-50: #/)
    expect(JSON.parse(exportPalette('x', s, 'json', true)).x['500']).toMatch(/^oklch/)
  })
})

describe('WCAG', () => {
  it('black on white is 21:1', () => {
    expect(wcagRatio({ r: 0, g: 0, b: 0 }, { r: 1, g: 1, b: 1 })).toBeCloseTo(21, 5)
    expect(wcagRatio({ r: 1, g: 1, b: 1 }, { r: 1, g: 1, b: 1 })).toBe(1)
  })
  it('matches known ratios', () => {
    expect(wcagRatio(rgb('#777777'), rgb('#ffffff'))).toBeCloseTo(4.48, 2)
    expect(wcagRatio(rgb('#767676'), rgb('#ffffff'))).toBeCloseTo(4.54, 2)
    const c = wcagChecks(wcagRatio(rgb('#767676'), rgb('#ffffff')))
    expect([c.normalAA, c.normalAAA, c.largeAA, c.uiAA]).toEqual([true, false, true, true])
    expect(formatRatio(4.4999)).toBe('4.49:1')
  })
  it('composites translucent text over the background', () => {
    const c = composite(parseColor('rgb(0 0 0 / 50%)')!, parseColor('#fff')!)
    expect(rgb('#000').r).toBe(0)
    expect(c.fg.r).toBeCloseTo(0.5, 5)
  })
  it('suggests the nearest passing colour', () => {
    const s = suggestPassing(parseColor('#999999')!, parseColor('#ffffff')!, 4.5)!
    expect(s.ratio).toBeGreaterThanOrEqual(4.5)
    expect(s.ratio).toBeLessThan(4.7)
    const aaa = suggestPassing(parseColor('#3b82f6')!, parseColor('#ffffff')!, 7)!
    expect(aaa.ratio).toBeGreaterThanOrEqual(7)
    expect(suggestPassing(parseColor('#000')!, parseColor('#fff')!, 4.5)!.hex).toBe('#000000')
  })
})

describe('APCA 0.0.98G-4g', () => {
  it('matches the reference values', () => {
    expect(apcaContrast(rgb('#000000'), rgb('#ffffff'))).toBeCloseTo(106.04, 1)
    expect(apcaContrast(rgb('#ffffff'), rgb('#000000'))).toBeCloseTo(-107.88, 1)
    expect(apcaContrast(rgb('#888888'), rgb('#ffffff'))).toBeCloseTo(63.06, 1)
    expect(apcaContrast(rgb('#ffffff'), rgb('#888888'))).toBeCloseTo(-68.54, 1)
    expect(apcaContrast(rgb('#000000'), rgb('#aaaaaa'))).toBeCloseTo(58.15, 1)
    expect(apcaContrast(rgb('#aaaaaa'), rgb('#aaaaaa'))).toBe(0)
  })
})

describe('colour-vision simulation', () => {
  it('leaves greys unchanged and removes red/green distinction', () => {
    const grey = simulate({ r: 0.5, g: 0.5, b: 0.5 }, 'protanopia')
    expect(grey.r).toBeCloseTo(0.5, 2)
    const a = simulate({ r: 1, g: 0, b: 0 }, 'achromatopsia')
    expect(a.r).toBe(a.g)
    expect(simulate({ r: 1, g: 0, b: 0 }, 'none')).toEqual({ r: 1, g: 0, b: 0 })
  })
})
