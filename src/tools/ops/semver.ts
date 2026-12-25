/** Semver range checks, wrapped for the UI. Pure. */
import semver from 'semver'

export interface VersionCheck {
  input: string
  version: string | null
  matches: boolean
}

export function checkRange(range: string, versions: string, includePrerelease: boolean): { normalized: string; rows: VersionCheck[]; best: string | null } {
  const normalized = semver.validRange(range.trim(), { includePrerelease })
  if (normalized === null) throw new Error(`"${range.trim()}" is not a version range. Try ^1.2.0, ~1.2.0 or >=1.0.0 <2.0.0.`)
  const inputs = [...new Set(versions.split(/[\s,"'[\]]+/).filter(Boolean))]
  const rows = inputs.map((input) => {
    const version = semver.valid(input, { loose: true })
    return { input, version, matches: version !== null && semver.satisfies(version, normalized, { includePrerelease }) }
  })
  rows.sort((a, b) => (a.version && b.version ? semver.rcompare(a.version, b.version) : a.version ? -1 : b.version ? 1 : 0))
  return { normalized: normalized === '*' ? 'any version' : normalized.replace(/\|\|/g, ' or '), rows, best: rows.find((r) => r.matches)?.version ?? null }
}

/** One sentence for the common range shapes. */
export function explainRange(range: string): string | null {
  const m = /^([~^])\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(-[\w.-]+)?$/.exec(range.trim())
  if (!m) return null
  const min = semver.minVersion(range.trim())
  if (!min) return null
  if (m[1] === '~') return m[3] === undefined ? `Any ${m[2]}.x version, but not ${min.major + 1}.0.0.` : `Patch updates only: ${min.version} up to, but not including, ${min.major}.${min.minor + 1}.0.`
  if (min.major > 0 || m[3] === undefined) return `Minor and patch updates: ${min.version} up to, but not including, ${min.major + 1}.0.0.`
  if (min.minor > 0 || m[4] === undefined) return `Below 1.0.0 the minor number counts as breaking: ${min.version} up to, but not including, 0.${min.minor + 1}.0.`
  return `Below 0.1.0 every release counts as breaking, so only ${min.version} matches.`
}

export function nextVersions(version: string): { label: string; version: string }[] {
  const v = semver.valid(version.trim(), { loose: true })
  if (!v) return []
  return (['patch', 'minor', 'major', 'prerelease'] as const).map((k) => ({ label: k[0].toUpperCase() + k.slice(1), version: semver.inc(v, k)! }))
}
