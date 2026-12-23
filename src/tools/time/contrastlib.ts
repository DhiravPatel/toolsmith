import { converter, formatHex, type Color } from 'culori'
import { toSrgb } from './colorlib'

const toOklch = converter('oklch')

export interface RGB {
  r: number
  g: number
  b: number
}

/** Opaque sRGB (0–1) of `fg` composited over `bg` (and `bg` over white). */
export function composite(fg: Color, bg: Color): { fg: RGB; bg: RGB } {
  const b = toSrgb(bg)
  const ba = b.alpha ?? 1
  const bgOpaque = { r: b.r * ba + (1 - ba), g: b.g * ba + (1 - ba), b: b.b * ba + (1 - ba) }
  const f = toSrgb(fg)
  const fa = f.alpha ?? 1
  return {
    bg: bgOpaque,
    fg: { r: f.r * fa + bgOpaque.r * (1 - fa), g: f.g * fa + bgOpaque.g * (1 - fa), b: f.b * fa + bgOpaque.b * (1 - fa) },
  }
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** WCAG 2.x relative luminance. */
export function relativeLuminance({ r, g, b }: RGB): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG 2.x contrast ratio, 1–21. */
export function wcagRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export interface WcagResult {
  ratio: number
  normalAA: boolean
  normalAAA: boolean
  largeAA: boolean
  largeAAA: boolean
  uiAA: boolean
}

export function wcagChecks(ratio: number): WcagResult {
  // WCAG compares the unrounded ratio against the thresholds.
  return { ratio, normalAA: ratio >= 4.5, normalAAA: ratio >= 7, largeAA: ratio >= 3, largeAAA: ratio >= 4.5, uiAA: ratio >= 3 }
}

/** Display a ratio like WebAIM: truncated (never rounded up) to 2 decimals. */
export const formatRatio = (r: number) => `${(Math.floor(r * 100) / 100).toFixed(2)}:1`

/* ---------- APCA 0.0.98G-4g ---------- */

const APCA = {
  mainTRC: 2.4,
  sRco: 0.2126729,
  sGco: 0.7151522,
  sBco: 0.072175,
  normBG: 0.56,
  normTXT: 0.57,
  revTXT: 0.62,
  revBG: 0.65,
  blkThrs: 0.022,
  blkClmp: 1.414,
  scaleBoW: 1.14,
  scaleWoB: 1.14,
  loBoWoffset: 0.027,
  loWoBoffset: 0.027,
  deltaYmin: 0.0005,
  loClip: 0.1,
}

/** APCA screen luminance (simple 2.4 power curve, not the sRGB piecewise one). */
export function apcaY({ r, g, b }: RGB): number {
  return APCA.sRco * r ** APCA.mainTRC + APCA.sGco * g ** APCA.mainTRC + APCA.sBco * b ** APCA.mainTRC
}

/** APCA lightness contrast Lc for text on background (positive = dark text on light). */
export function apcaContrast(text: RGB, bg: RGB): number {
  let yt = apcaY(text)
  let yb = apcaY(bg)
  if (Number.isNaN(yt) || Number.isNaN(yb) || Math.min(yt, yb) < 0 || Math.max(yt, yb) > 1.1) return 0
  yt = yt > APCA.blkThrs ? yt : yt + (APCA.blkThrs - yt) ** APCA.blkClmp
  yb = yb > APCA.blkThrs ? yb : yb + (APCA.blkThrs - yb) ** APCA.blkClmp
  if (Math.abs(yb - yt) < APCA.deltaYmin) return 0
  let out: number
  if (yb > yt) {
    const sapc = (yb ** APCA.normBG - yt ** APCA.normTXT) * APCA.scaleBoW
    out = sapc < APCA.loClip ? 0 : sapc - APCA.loBoWoffset
  } else {
    const sapc = (yb ** APCA.revBG - yt ** APCA.revTXT) * APCA.scaleWoB
    out = sapc > -APCA.loClip ? 0 : sapc + APCA.loWoBoffset
  }
  return out * 100
}

/** Short guidance for an APCA Lc value (from the APCA "bronze" use-case levels). */
export function apcaInterpretation(lc: number): { level: string; tone: 'success' | 'warning' | 'danger' | 'info'; text: string } {
  const a = Math.abs(lc)
  if (a >= 90) return { level: 'Lc 90+', tone: 'success', text: 'Preferred for body text and long-form reading, any common size.' }
  if (a >= 75) return { level: 'Lc 75+', tone: 'success', text: 'Minimum for body text (about 18px regular / 14px bold and up).' }
  if (a >= 60) return { level: 'Lc 60+', tone: 'info', text: 'Fine for content text that isn’t body copy (24px regular / 16px bold and up).' }
  if (a >= 45) return { level: 'Lc 45+', tone: 'warning', text: 'Large headlines only (36px regular / 24px bold and up) and pictograms.' }
  if (a >= 30) return { level: 'Lc 30+', tone: 'warning', text: 'Minimum for non-text elements, placeholder or disabled text, very large text.' }
  if (a >= 15) return { level: 'Lc 15+', tone: 'danger', text: 'Only for non-essential dividers and decorative outlines.' }
  return { level: 'Below Lc 15', tone: 'danger', text: 'Effectively invisible for many readers — don’t rely on it.' }
}

/* ---------- Suggest a passing colour ---------- */

/**
 * Nudge the text colour's OKLCH lightness (hue and chroma kept, gamut-mapped)
 * to the nearest value that reaches `target` contrast against `bg`.
 * Returns null when no lightness works.
 */
export function suggestPassing(fg: Color, bg: Color, target: number): { hex: string; ratio: number } | null {
  const { bg: bgRgb } = composite(fg, bg)
  const o = toOklch(fg)
  const start = o.l
  const test = (l: number) => {
    const rgb = toSrgb({ mode: 'oklch', l, c: o.c, h: o.h })
    const ratio = wcagRatio(rgb, bgRgb)
    return { rgb, ratio }
  }
  const current = test(start)
  if (current.ratio >= target) return { hex: formatHex(current.rgb), ratio: current.ratio }
  for (let step = 1; step <= 1000; step++) {
    const d = step / 1000
    for (const l of [start - d, start + d]) {
      if (l < 0 || l > 1) continue
      const t = test(l)
      if (t.ratio >= target) return { hex: formatHex(t.rgb), ratio: t.ratio }
    }
  }
  return null
}

/* ---------- Colour-vision deficiency simulation ---------- */

export type Deficiency = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia'

// Machado, Oliveira & Fernandes (2009), severity 1.0 — applied in linear sRGB.
const MATRICES: Record<Exclude<Deficiency, 'none' | 'achromatopsia'>, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
}

const delin = (c: number) => {
  const v = Math.min(1, Math.max(0, c))
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}

export function simulate(rgb: RGB, type: Deficiency): RGB {
  if (type === 'none') return rgb
  const r = lin(rgb.r)
  const g = lin(rgb.g)
  const b = lin(rgb.b)
  if (type === 'achromatopsia') {
    const y = delin(0.2126 * r + 0.7152 * g + 0.0722 * b)
    return { r: y, g: y, b: y }
  }
  const m = MATRICES[type]
  return {
    r: delin(m[0] * r + m[1] * g + m[2] * b),
    g: delin(m[3] * r + m[4] * g + m[5] * b),
    b: delin(m[6] * r + m[7] * g + m[8] * b),
  }
}

export const rgbHex = (c: RGB) => formatHex({ mode: 'rgb', ...c })
