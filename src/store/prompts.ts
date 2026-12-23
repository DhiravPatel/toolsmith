import { create } from 'zustand'

interface ConfirmRequest {
  title: string
  description: string
  confirmLabel: string
  destructive: boolean
  resolve: (ok: boolean) => void
}

/** Global, promise-based confirm prompt rendered by <PromptHost />. */
export const usePrompts = create<{ confirm: ConfirmRequest | null }>(() => ({ confirm: null }))

export function askConfirm(opts: { title: string; description: string; confirmLabel?: string; destructive?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    usePrompts.getState().confirm?.resolve(false)
    usePrompts.setState({
      confirm: {
        title: opts.title,
        description: opts.description,
        confirmLabel: opts.confirmLabel ?? 'Continue',
        destructive: opts.destructive ?? false,
        resolve: (ok) => {
          usePrompts.setState({ confirm: null })
          resolve(ok)
        },
      },
    })
  })
}
