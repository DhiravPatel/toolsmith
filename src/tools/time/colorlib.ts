import { colorsNamed, converter, differenceCiede2000, displayable, formatHex, formatHex8, nearest, parse, toGamut, type Color, type Oklch, type Rgb } from 'culori'
import { TAILWIND_PALETTE, TAILWIND_SPECIAL, TAILWIND_STEPS } from './tailwindPalette'

const toRgb = converter('rgb')
const toHsl = converter('hsl')
const toHwb = converter('hwb')
const toLab = converter('lab')
const toLch = converter('lch')
const toOklab = converter('oklab')
const toOklch = converter('oklch')
const gamutRgb = toGamut('rgb', 'oklch')
const deltaE = differenceCiede2000()

/** Parse any CSS colour; bare hex without "#" is accepted too. */
export function parseColor(input: string): Color | undefined {
  let s = input.trim()
  if (!s) return undefined
  if (/^[0-9a-f]{3,8}$/i.test(s) && [3, 4, 6, 8].includes(s.length)) s = `#${s}`
  try {
    return parse(s) ?? undefined
  } catch {
    return undefined
  }
}

/** sRGB colour mapped into gamut (CSS Color 4 algorithm), alpha kept. */
export function toSrgb(color: Color): Rgb {
  const c = displayable(color) ? toRgb(color) : gamutRgb(color)
  return { mode: 'rgb', r: clamp01(c.r), g: clamp01(c.g), b: clamp01(c.b), alpha: color.alpha }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))

/** Round and strip trailing zeros. */
export const num = (n: number | undefined, digits = 2) => {
  const v = Number.isFinite(n) ? (n as number) : 0
  const r = Number(v.toFixed(digits))
  return String(Object.is(r, -0) ? 0 : r)
}

const alphaPart = (a: number | undefined) => (a === undefined || a >= 1 ? '' : ` / ${num(a * 100, 1)}%`)

export function isInSrgb(color: Color): boolean {
  return displayable(color)
}

export function hex(color: Color): string {
  return formatHex(toSrgb(color))
}

export function hex8(color: Color): string {
  return formatHex8({ ...toSrgb(color), alpha: color.alpha ?? 1 })
}

export interface ColorFormat {
  id: string
  label: string
  value: string
}

export function cmyk(color: Color): { c: number; m: number; y: number; k: number } {
  const { r, g, b } = toSrgb(color)
  const k = 1 - Math.max(r, g, b)
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 }
  return { c: ((1 - r - k) / (1 - k)) * 100, m: ((1 - g - k) / (1 - k)) * 100, y: ((1 - b - k) / (1 - k)) * 100, k: k * 100 }
}

/** Every format shown by the converter. */
export function allFormats(color: Color): ColorFormat[] {
  const rgb = toSrgb(color)
  const a = color.alpha
  const hsl = toHsl(rgb)
  const hwb = toHwb(rgb)
  const lab = toLab(color)
  const lch = toLch(color)
  const oklab = toOklab(color)
  const oklch = toOklch(color)
  const k = cmyk(color)
  return [
    { id: 'hex', label: 'HEX', value: hex(color) },
    { id: 'hex8', label: 'HEX8', value: hex8(color) },
    { id: 'rgb', label: 'RGB', value: `rgb(${Math.round(rgb.r * 255)} ${Math.round(rgb.g * 255)} ${Math.round(rgb.b * 255)}${alphaPart(a)})` },
    { id: 'hsl', label: 'HSL', value: `hsl(${num(hsl.h ?? 0, 1)} ${num(hsl.s * 100, 1)}% ${num(hsl.l * 100, 1)}%${alphaPart(a)})` },
    { id: 'hwb', label: 'HWB', value: `hwb(${num(hwb.h ?? 0, 1)} ${num(hwb.w * 100, 1)}% ${num(hwb.b * 100, 1)}%${alphaPart(a)})` },
    { id: 'lab', label: 'LAB', value: `lab(${num(lab.l, 2)}% ${num(lab.a, 2)} ${num(lab.b, 2)}${alphaPart(a)})` },
    { id: 'lch', label: 'LCH', value: `lch(${num(lch.l, 2)}% ${num(lch.c, 2)} ${num(lch.h ?? 0, 2)}${alphaPart(a)})` },
    { id: 'oklab', label: 'OKLAB', value: `oklab(${num(oklab.l, 4)} ${num(oklab.a, 4)} ${num(oklab.b, 4)}${alphaPart(a)})` },
    { id: 'oklch', label: 'OKLCH', value: `oklch(${num(oklch.l, 4)} ${num(oklch.c, 4)} ${num(oklch.h ?? 0, 2)}${alphaPart(a)})` },
    { id: 'cmyk', label: 'CMYK (approx.)', value: `cmyk(${num(k.c, 0)}% ${num(k.m, 0)}% ${num(k.y, 0)}% ${num(k.k, 0)}%)` },
  ]
}

export function oklchCss(color: Color): string {
  const o = toOklch(color)
  return `oklch(${num(o.l, 3)} ${num(o.c, 3)} ${num(o.h ?? 0, 1)}${alphaPart(color.alpha)})`
}

const NAMED = Object.keys(colorsNamed)
const nearestNamed = nearest(NAMED, deltaE)

export function closestNamed(color: Color): { name: string; hex: string; distance: number } {
  const opaque = { ...toSrgb(color), alpha: undefined }
  const name = nearestNamed(opaque, 1)[0]
  const named = parse(name)!
  return { name, hex: formatHex(named), distance: deltaE(opaque, named) }
}

interface TwEntry {
  name: string
  hex: string
}
const TW: TwEntry[] = [
  ...Object.entries(TAILWIND_PALETTE).flatMap(([family, hexes]) => hexes.map((h, i) => ({ name: `${family}-${TAILWIND_STEPS[i]}`, hex: h }))),
  ...Object.entries(TAILWIND_SPECIAL).map(([name, h]) => ({ name, hex: h })),
]
const nearestTw = nearest(TW, deltaE, (e) => e.hex)

export function closestTailwind(color: Color): { name: string; hex: string; distance: number } {
  const opaque = { ...toSrgb(color), alpha: undefined }
  const hit = nearestTw(opaque, 1)[0]
  return { ...hit, distance: deltaE(opaque, parse(hit.hex)!) }
}

/* ---------- Scales & harmonies ---------- */

export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const
// OKLCH lightness per step (close to Tailwind v4's defaults).
const SCALE_L = [0.975, 0.94, 0.885, 0.81, 0.71, 0.635, 0.555, 0.48, 0.41, 0.355, 0.26]
// Chroma relative to the base colour: muted at the extremes, full in the middle.
const SCALE_C = [0.12, 0.25, 0.45, 0.72, 0.92, 1, 1, 0.92, 0.8, 0.68, 0.5]

export interface Swatch {
  label: string
  hex: string
  css: string
  /** True for the step closest to the input colour. */
  base?: boolean
}

function oklchSwatch(label: string, o: Oklch): Swatch {
  const rgb = toSrgb(o)
  return { label, hex: formatHex(rgb), css: oklchCss(gamutRgb(o)) }
}

/** 50–950 shades and tints generated in OKLCH around the colour's hue. */
export function shadeScale(color: Color): Swatch[] {
  const o = toOklch(color)
  const baseC = Math.max(o.c, 0)
  // Scale chroma so the mid step reaches the base's chroma (rich colours stay rich).
  const swatches = SCALE_STEPS.map((step, i) => oklchSwatch(String(step), { mode: 'oklch', l: SCALE_L[i], c: baseC * SCALE_C[i], h: o.h }))
  let best = 0
  for (let i = 1; i < SCALE_L.length; i++) if (Math.abs(SCALE_L[i] - o.l) < Math.abs(SCALE_L[best] - o.l)) best = i
  // The closest step becomes the input colour itself, so the scale contains it exactly.
  swatches[best] = { ...oklchSwatch(swatches[best].label, { ...o, alpha: undefined }), base: true }
  return swatches
}

export interface Harmony {
  id: string
  label: string
  swatches: Swatch[]
}

export function harmonies(color: Color): Harmony[] {
  const o = toOklch(color)
  const h = o.h ?? 0
  const rot = (deg: number, label: string) => oklchSwatch(label, { ...o, mode: 'oklch', h: (((h + deg) % 360) + 360) % 360, alpha: undefined })
  const self = oklchSwatch('Base', { ...o, alpha: undefined })
  return [
    { id: 'complementary', label: 'Complementary', swatches: [self, rot(180, '+180°')] },
    { id: 'analogous', label: 'Analogous', swatches: [rot(-30, '−30°'), self, rot(30, '+30°')] },
    { id: 'split', label: 'Split complementary', swatches: [self, rot(150, '+150°'), rot(210, '+210°')] },
    { id: 'triadic', label: 'Triadic', swatches: [self, rot(120, '+120°'), rot(240, '+240°')] },
    { id: 'tetradic', label: 'Tetradic', swatches: [self, rot(90, '+90°'), rot(180, '+180°'), rot(270, '+270°')] },
  ]
}

/* ---------- Palette export ---------- */

export type PaletteFormat = 'css' | 'tailwind' | 'json'

export function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'brand'
  )
}

export function exportPalette(name: string, scale: Swatch[], format: PaletteFormat, useOklch: boolean): string {
  const slug = slugify(name)
  const val = (s: Swatch) => (useOklch ? s.css : s.hex)
  if (format === 'json') return JSON.stringify({ [slug]: Object.fromEntries(scale.map((s) => [s.label, val(s)])) }, null, 2)
  const lines = scale.map((s) => `  --color-${slug}-${s.label}: ${val(s)};`)
  return format === 'css' ? `:root {\n${lines.join('\n')}\n}` : `@theme {\n${lines.join('\n')}\n}`
}

export { toOklch, toRgb }
