/** Unix permission conversions between a numeric mode, octal and symbolic notation. Pure + unit tested. */

export type Who = 'owner' | 'group' | 'others'
export type Perm = 'read' | 'write' | 'execute'
export type Special = 'setuid' | 'setgid' | 'sticky'

export const WHO: Who[] = ['owner', 'group', 'others']
export const PERMS: Perm[] = ['read', 'write', 'execute']

const PERM_BIT: Record<Perm, number> = { read: 4, write: 2, execute: 1 }
const WHO_SHIFT: Record<Who, number> = { owner: 6, group: 3, others: 0 }
export const SPECIAL_BIT: Record<Special, number> = { setuid: 0o4000, setgid: 0o2000, sticky: 0o1000 }

export const MAX_MODE = 0o7777

export const bitFor = (who: Who, perm: Perm) => PERM_BIT[perm] << WHO_SHIFT[who]
export const has = (mode: number, bit: number) => (mode & bit) !== 0
export const toggle = (mode: number, bit: number, on: boolean) => (on ? mode | bit : mode & ~bit) & MAX_MODE

/** "755" or "4755" (four digits only when special bits are set, unless `pad`). */
export function toOctal(mode: number, pad = false): string {
  const s = (mode & MAX_MODE).toString(8)
  return mode > 0o777 || pad ? s.padStart(4, '0') : s.padStart(3, '0')
}

export function parseOctal(input: string): number | null {
  const s = input.trim().replace(/^0o/i, '')
  if (!/^[0-7]{3,4}$/.test(s)) return null
  return parseInt(s, 8)
}

/** Nine-character symbolic form, e.g. rwsr-xr-t. */
export function toSymbolic(mode: number): string {
  let s = ''
  for (const who of WHO) {
    s += has(mode, bitFor(who, 'read')) ? 'r' : '-'
    s += has(mode, bitFor(who, 'write')) ? 'w' : '-'
    const x = has(mode, bitFor(who, 'execute'))
    const special = who === 'owner' ? SPECIAL_BIT.setuid : who === 'group' ? SPECIAL_BIT.setgid : SPECIAL_BIT.sticky
    const sp = has(mode, special)
    const letter = who === 'others' ? 't' : 's'
    s += sp ? (x ? letter : letter.toUpperCase()) : x ? 'x' : '-'
  }
  return s
}

/** Parse "rwxr-xr-x" (optionally prefixed with a file-type char like "-" or "d", as in `ls -l`). */
export function parseSymbolic(input: string): number | null {
  let s = input.trim()
  if (s.length === 10 && /^[-dlbcps]/.test(s)) s = s.slice(1)
  if (s.length !== 9) return null
  let mode = 0
  for (let i = 0; i < 3; i++) {
    const who = WHO[i]
    const [r, w, x] = s.slice(i * 3, i * 3 + 3)
    if (r === 'r') mode |= bitFor(who, 'read')
    else if (r !== '-') return null
    if (w === 'w') mode |= bitFor(who, 'write')
    else if (w !== '-') return null
    const specialLetter = who === 'others' ? 't' : 's'
    const special = who === 'owner' ? SPECIAL_BIT.setuid : who === 'group' ? SPECIAL_BIT.setgid : SPECIAL_BIT.sticky
    if (x === 'x') mode |= bitFor(who, 'execute')
    else if (x === specialLetter) mode |= bitFor(who, 'execute') | special
    else if (x === specialLetter.toUpperCase()) mode |= special
    else if (x !== '-') return null
  }
  return mode
}

/** Symbolic chmod argument, e.g. u=rwx,g=rx,o=rx (u=rwxs / o=rwxt for special bits). */
export function toSymbolicCommand(mode: number): string {
  const part = (who: Who, letter: string, special: number, specialChar: string) => {
    let p = ''
    if (has(mode, bitFor(who, 'read'))) p += 'r'
    if (has(mode, bitFor(who, 'write'))) p += 'w'
    if (has(mode, bitFor(who, 'execute'))) p += 'x'
    if (has(mode, special)) p += specialChar
    return `${letter}=${p}`
  }
  return [part('owner', 'u', SPECIAL_BIT.setuid, 's'), part('group', 'g', SPECIAL_BIT.setgid, 's'), part('others', 'o', SPECIAL_BIT.sticky, 't')].join(',')
}

/** Shell-quote a file name if needed. */
export function shellQuote(name: string): string {
  if (/^[\w@%+=:,./-]+$/.test(name)) return name
  return `'${name.replace(/'/g, `'\\''`)}'`
}

/** Plain-English summary, e.g. "Owner can read, write and execute; group can read". */
export function describe(mode: number): string {
  const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)
  const parts = WHO.map((who) => {
    const can = PERMS.filter((p) => has(mode, bitFor(who, p)))
    const label = who === 'owner' ? 'Owner' : who === 'group' ? 'Group' : 'Others'
    return `${label} ${can.length ? `can ${list(can)}` : 'has no access'}`
  })
  const extras: string[] = []
  if (has(mode, SPECIAL_BIT.setuid)) extras.push('runs as the file owner (setuid)')
  if (has(mode, SPECIAL_BIT.setgid)) extras.push('runs as / inherits the group (setgid)')
  if (has(mode, SPECIAL_BIT.sticky)) extras.push('only owners can delete entries (sticky)')
  return `${parts.join('. ')}.${extras.length ? ` Also ${list(extras)}.` : ''}`
}

export const PRESETS: { mode: number; label: string; hint: string }[] = [
  { mode: 0o644, label: '644', hint: 'Files: owner writes, everyone reads' },
  { mode: 0o755, label: '755', hint: 'Programs & directories' },
  { mode: 0o600, label: '600', hint: 'Private files (e.g. SSH keys)' },
  { mode: 0o700, label: '700', hint: 'Private directories & scripts' },
  { mode: 0o777, label: '777', hint: 'Everyone can do everything (avoid)' },
  { mode: 0o400, label: '400', hint: 'Read-only for owner' },
]
