/** Split a pasted shell command into words the way bash would (no expansion). */
export function shellWords(input: string): string[] {
  // Line continuations: bash "\", Windows cmd "^" and PowerShell "`".
  const s = input.replace(/\\\r?\n/g, ' ').replace(/[\^`][ \t]*\r?\n/g, ' ')
  const out: string[] = []
  let cur = ''
  let started = false
  const push = () => {
    if (started) out.push(cur)
    cur = ''
    started = false
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (/\s/.test(c)) push()
    else if (c === '#' && !started) {
      while (i + 1 < s.length && s[i + 1] !== '\n') i++
    } else if (c === '$' && s[i + 1] === "'") {
      started = true
      i += 2
      const start = i
      while (i < s.length && s[i] !== "'") i += s[i] === '\\' ? 2 : 1
      if (i >= s.length) throw new Error("A $'…' quote is never closed.")
      cur += ansiC(s.slice(start, i))
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1)
      if (end < 0) throw new Error("A single quote (') is never closed.")
      started = true
      cur += s.slice(i + 1, end)
      i = end
    } else if (c === '"') {
      started = true
      i++
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && /["\\$`]/.test(s[i + 1] ?? '')) i++
        cur += s[i++]
      }
      if (i >= s.length) throw new Error('A double quote (") is never closed.')
    } else if (c === '\\' && i + 1 < s.length) {
      started = true
      cur += s[++i]
    } else {
      started = true
      cur += c
    }
  }
  push()
  return out
}

function ansiC(s: string): string {
  const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', '0': '\0' }
  return s.replace(/\\(u[\da-fA-F]{1,4}|U[\da-fA-F]{1,8}|x[\da-fA-F]{1,2}|[\s\S])/g, (_, e: string) =>
    /^[uUx]./.test(e) ? String.fromCodePoint(parseInt(e.slice(1), 16)) : (map[e] ?? e),
  )
}

/** Quote a word for bash only when it needs it. */
export const shellQuote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)
