import { create } from 'zustand'

/**
 * "Send to tool": one tool puts text here and navigates to another tool,
 * which consumes it on mount via `useHandoff()`.
 */
interface HandoffState {
  target: string | null
  text: string
  from: string | null
  send: (target: string, text: string, from: string) => void
  take: (target: string) => { text: string; from: string | null } | null
}

export const useHandoffStore = create<HandoffState>((set, get) => ({
  target: null,
  text: '',
  from: null,
  send: (target, text, from) => set({ target, text, from }),
  take: (target) => {
    const s = get()
    if (s.target !== target) return null
    set({ target: null, text: '', from: null })
    return { text: s.text, from: s.from }
  },
}))
