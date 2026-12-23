import { toast } from 'sonner'

/** Copy text and show a toast. Returns whether it worked. */
export async function copyText(text: string, what = 'Copied to clipboard'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(what)
    return true
  } catch {
    // Fallback for browsers/contexts without the async clipboard API.
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (ok) toast.success(what)
      else toast.error('Copy failed. Select the text and copy manually.')
      return ok
    } catch {
      toast.error('Copy failed. Select the text and copy manually.')
      return false
    }
  }
}

/** Read text from the clipboard (needs a user gesture + permission). */
export async function pasteText(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText()
  } catch {
    toast.error('Clipboard access was blocked. Press Ctrl/⌘ + V in the editor instead.')
    return null
  }
}
