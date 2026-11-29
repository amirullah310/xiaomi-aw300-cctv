import { useEffect, useState } from 'react'
import { BrainCircuit, Check, Loader2 } from 'lucide-react'
import { api } from '../api'
import type { YoloConfig, YoloState } from '../api'
import { QUICK_CLASSES, label } from '../labels'
import { Button, Card, CardHeader, Toggle, cx, useToast } from './ui'

export function YoloSettings({ yolo, onChange }: { yolo: YoloState | null; onChange: (s: YoloState) => void }) {
  const [draft, setDraft] = useState<YoloConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  // Isi draf dari server sekali, lalu biarkan pengguna mengedit tanpa ditimpa polling.
  useEffect(() => {
    if (yolo && !draft) setDraft(yolo.config)
  }, [yolo, draft])

  if (!yolo || !draft) {
    return (
      <Card>
        <CardHeader icon={<BrainCircuit className="size-4" />} title="Deteksi YOLO" subtitle="Memuat…" />
      </Card>
    )
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(yolo.config)

  const save = async (cfg: YoloConfig) => {
    setSaving(true)
    try {
      const s = await api.setYolo(cfg)
      onChange(s)
      setDraft(s.config)
      toast('good', 'Pengaturan YOLO disimpan')
    } catch (e) {
      toast('critical', `Gagal menyimpan: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const toggleClass = (c: string) =>
    setDraft({ ...draft, classes: draft.classes.includes(c) ? draft.classes.filter((x) => x !== c) : [...draft.classes, c] })

  const pct = ((draft.conf - 0.05) / 0.9) * 100

  return (
    <Card>
      <CardHeader
        icon={<BrainCircuit className="size-4" />}
        title="Deteksi YOLO"
        subtitle={`${yolo.model} · berlaku untuk semua kamera`}
        action={
          <Toggle
            label="Aktifkan YOLO"
            checked={draft.enabled}
            pending={saving && draft.enabled !== yolo.config.enabled}
            onChange={(x) => {
              const cfg = { ...draft, enabled: x }
              setDraft(cfg)
              save(cfg)
            }}
          />
        }
      />

      <div className={cx('space-y-5 px-5 pb-5', !draft.enabled && 'opacity-50')}>
        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-muted">Ambang keyakinan</span>
            <span className="font-semibold text-ink tabular">{Math.round(draft.conf * 100)}%</span>
          </div>
          <input
            type="range"
            className="range w-full"
            min={0.05}
            max={0.95}
            step={0.05}
            value={draft.conf}
            style={{ ['--pct' as string]: `${pct}%` }}
            onChange={(e) => setDraft({ ...draft, conf: Number(e.target.value) })}
            aria-label="Ambang keyakinan"
          />
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>lebih banyak deteksi</span>
            <span>lebih yakin</span>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-muted">Objek yang dideteksi</span>
            <button
              className="text-accent hover:underline disabled:text-muted disabled:no-underline"
              disabled={!draft.classes.length}
              onClick={() => setDraft({ ...draft, classes: [] })}
            >
              {draft.classes.length ? 'Semua kelas' : 'Semua 80 kelas aktif'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CLASSES.map((c) => {
              const on = draft.classes.includes(c)
              return (
                <button
                  key={c}
                  onClick={() => toggleClass(c)}
                  aria-pressed={on}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition',
                    on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-line-strong hover:text-ink',
                  )}
                >
                  {on && <Check className="size-3 text-accent" />}
                  {label(c)}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-black/20 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Simpan snapshot otomatis</div>
              <div className="text-xs text-muted">Saat {label(draft.save_class).toLowerCase()} terdeteksi</div>
            </div>
            <Toggle
              label="Simpan snapshot otomatis"
              checked={draft.save_snapshots}
              onChange={(x) => setDraft({ ...draft, save_snapshots: x })}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-muted">Jeda antar snapshot</span>
            <div className="flex items-center gap-1">
              {[5, 10, 30, 60].map((s) => (
                <button
                  key={s}
                  onClick={() => setDraft({ ...draft, cooldown: s })}
                  className={cx(
                    'rounded-md px-2 py-1 font-medium tabular transition',
                    draft.cooldown === s ? 'bg-accent text-white' : 'text-ink-2 hover:bg-white/5',
                  )}
                >
                  {s}d
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="subtle" disabled={!dirty || saving} onClick={() => setDraft(yolo.config)}>
            Batal
          </Button>
          <Button variant="primary" disabled={!dirty || saving} onClick={() => save(draft)}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan
          </Button>
        </div>
      </div>
    </Card>
  )
}
