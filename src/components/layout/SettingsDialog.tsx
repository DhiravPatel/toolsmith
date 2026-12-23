import { toast } from 'sonner'
import { Trash2 } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Segmented, Switch } from '../ui/Field'
import { useUi } from '@/store/ui'
import { usePrefs, type Theme } from '@/store/prefs'
import { clearToolStorage } from '@/hooks/useToolState'
import { askConfirm } from '@/store/prompts'

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen)
  const setOpen = useUi((s) => s.setSettings)
  const p = usePrefs()

  const clearAll = async () => {
    const ok = await askConfirm({
      title: 'Clear everything stored on this device?',
      description: 'Saved tool inputs, recent tools and favourites will be removed from this browser.',
      confirmLabel: 'Clear data',
      destructive: true,
    })
    if (!ok) return
    const n = clearToolStorage()
    p.clearHistory()
    for (const id of p.favorites) p.toggleFavorite(id)
    toast.success(n ? `Cleared ${n} saved input${n === 1 ? '' : 's'}.` : 'Local data cleared.')
  }

  return (
    <Dialog open={open} onOpenChange={setOpen} title="Settings" description="Preferences are saved in this browser only." footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
      <div className="space-y-6">
        <section className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">Appearance</h3>
          <Segmented<Theme>
            label="Theme"
            showLabel
            size="md"
            value={p.theme}
            onChange={p.setTheme}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'system', label: 'System' },
            ]}
          />
        </section>
        <section className="space-y-4">
          <h3 className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">Editor</h3>
          <Segmented
            label="Font size"
            showLabel
            size="md"
            value={String(p.editorFontSize)}
            onChange={(v) => p.update({ editorFontSize: Number(v) })}
            options={['12', '13', '14', '16'].map((v) => ({ value: v, label: `${v}px` }))}
          />
          <Segmented
            label="Indentation for formatted output"
            showLabel
            size="md"
            value={String(p.indent)}
            onChange={(v) => p.update({ indent: v === 'tab' ? 'tab' : (Number(v) as 2 | 4) })}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'tab', label: 'Tabs' },
            ]}
          />
          <Switch label="Wrap long lines" checked={p.editorWrap} onCheckedChange={(v) => p.update({ editorWrap: v })} />
        </section>
        <section className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">Privacy & storage</h3>
          <Switch
            label="Remember tool inputs"
            description="Keeps what you typed in each tool between visits, in this browser only. Turn off on shared computers."
            checked={p.rememberInputs}
            onCheckedChange={(v) => {
              p.update({ rememberInputs: v })
              if (!v) clearToolStorage()
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 px-4 py-3">
            <p className="text-[13px] text-fg-muted">Saved inputs, recent tools and favourites</p>
            <Button size="sm" icon={<Trash2 aria-hidden />} onClick={clearAll}>
              Clear local data
            </Button>
          </div>
        </section>
      </div>
    </Dialog>
  )
}
