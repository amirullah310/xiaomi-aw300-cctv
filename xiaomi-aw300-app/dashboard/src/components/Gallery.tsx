import { useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Images, Trash2 } from 'lucide-react'
import { api } from '../api'
import type { Snapshot, Snapshots } from '../api'
import { label } from '../labels'
import { Button, Card, CardHeader, Dialog, timeAgo, useToast } from './ui'

export function Gallery({
  data,
  onChange,
  cameraNames,
  title = 'Snapshot terbaru',
}: {
  data: Snapshots | null
  onChange: () => void
  cameraNames: Record<string, string>
  title?: string
}) {
  const [open, setOpen] = useState<number | null>(null)
  const toast = useToast()
  const items = data?.items ?? []
  const cur: Snapshot | undefined = open !== null ? items[open] : undefined

  const remove = async (s: Snapshot) => {
    try {
      await api.deleteSnapshot(s.name)
      toast('good', 'Snapshot dihapus')
      setOpen(null)
      onChange()
    } catch (e) {
      toast('critical', `Gagal menghapus: ${(e as Error).message}`)
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<Images className="size-4" />}
        title={title}
        subtitle={data ? `${data.total} tersimpan di folder detections/` : 'Memuat…'}
      />
      <div className="px-5 pb-5">
        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Belum ada snapshot</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {items.map((s, i) => (
              <button
                key={s.name}
                onClick={() => setOpen(i)}
                className="group overflow-hidden rounded-xl border border-line bg-black text-left transition hover:border-line-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <div className="aspect-video overflow-hidden">
                  <img
                    src={s.url}
                    alt={`Snapshot ${s.name}`}
                    loading="lazy"
                    className="size-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-ink">
                      {s.label === 'manual' ? 'Manual' : label(s.label)}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted">{timeAgo(s.time)}</span>
                  </div>
                  <div className="truncate text-[11px] text-muted">{cameraNames[s.camera] ?? s.camera}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!cur} onClose={() => setOpen(null)} wide>
        {cur && open !== null && (
          <div>
            <div className="relative bg-black">
              <img src={cur.url} alt={cur.name} className="mx-auto max-h-[70vh] w-full rounded-t-2xl object-contain" />
              {open > 0 && (
                <button
                  onClick={() => setOpen(open - 1)}
                  aria-label="Sebelumnya"
                  className="absolute top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                >
                  <ChevronLeft className="size-5" />
                </button>
              )}
              {open < items.length - 1 && (
                <button
                  onClick={() => setOpen(open + 1)}
                  aria-label="Berikutnya"
                  className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                >
                  <ChevronRight className="size-5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <div className="text-sm font-medium">{cameraNames[cur.camera] ?? cur.camera}</div>
                <div className="text-xs text-muted">
                  {new Date(cur.time).toLocaleString('id-ID')} · {(cur.size / 1024).toFixed(0)} KB · {cur.name}
                </div>
              </div>
              <div className="flex gap-2">
                <a
                  href={cur.url}
                  download={cur.name}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white/5 px-3 py-2 text-sm font-medium text-ink transition hover:bg-white/10"
                >
                  <Download className="size-4" /> Unduh
                </a>
                <Button variant="danger" onClick={() => remove(cur)}>
                  <Trash2 className="size-4" /> Hapus
                </Button>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </Card>
  )
}
