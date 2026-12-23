/** Checkerboard backdrop so translucent colours read correctly in both themes. */
export const CHECKER = 'bg-[conic-gradient(var(--surface-3)_25%,var(--surface)_0_50%,var(--surface-3)_0_75%,var(--surface)_0)] bg-[length:14px_14px]'

/** Black or white, whichever reads better on `hex` (WCAG luminance). */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})/i.exec(hex)
  if (!m) return '#000'
  const n = parseInt(m[1], 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const y = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return y > 0.179 ? '#000' : '#fff'
}
