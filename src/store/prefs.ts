import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'

interface PrefsState {
  theme: Theme
  /** Tool ids, most recent first. */
  recent: string[]
  favorites: string[]
  /** Persist tool inputs in localStorage between visits. */
  rememberInputs: boolean
  editorFontSize: number
  editorWrap: boolean
  indent: 2 | 4 | 'tab'
  sidebarCollapsed: boolean
  setTheme: (t: Theme) => void
  visit: (id: string) => void
  toggleFavorite: (id: string) => void
  update: (p: Partial<Pick<PrefsState, 'rememberInputs' | 'editorFontSize' | 'editorWrap' | 'indent' | 'sidebarCollapsed'>>) => void
  clearHistory: () => void
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      theme: 'light',
      recent: [],
      favorites: [],
      rememberInputs: true,
      editorFontSize: 13,
      editorWrap: true,
      indent: 2,
      sidebarCollapsed: false,
      setTheme: (theme) => set({ theme }),
      visit: (id) => set((s) => ({ recent: [id, ...s.recent.filter((r) => r !== id)].slice(0, 8) })),
      toggleFavorite: (id) => set((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [...s.favorites, id] })),
      update: (p) => set(p),
      clearHistory: () => set({ recent: [] }),
    }),
    {
      name: 'toolsmith.prefs.v1',
      version: 2,
      // Before v2 'system' was the default, so a stored 'system' was rarely a choice.
      migrate: (stored, version) => {
        const s = stored as PrefsState
        return version < 2 && s.theme === 'system' ? { ...s, theme: 'light' as const } : s
      },
    },
  ),
)

/** Resolve "system" to the actual theme. */
export function resolvedTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
