import { create } from 'zustand'

interface UiState {
  paletteOpen: boolean
  settingsOpen: boolean
  shortcutsOpen: boolean
  mobileNavOpen: boolean
  setPalette: (open: boolean) => void
  setSettings: (open: boolean) => void
  setShortcuts: (open: boolean) => void
  setMobileNav: (open: boolean) => void
}

export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  mobileNavOpen: false,
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setSettings: (settingsOpen) => set({ settingsOpen }),
  setShortcuts: (shortcutsOpen) => set({ shortcutsOpen }),
  setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
}))
