import { useState } from 'react'
import { Cpu, ExternalLink, MonitorSmartphone, Users } from 'lucide-react'
import { paths, usePoll } from '../api'
import type { NodeDevice } from '../api'
import { Dialog } from './ui'

/** Mode sumber (dosen): tombol + dialog daftar perangkat peserta yang ikut stream.
 * Tiap peserta jalankan YOLO sendiri; dosen tinggal klik untuk memantau hasil model mereka. */
export function NodesButton() {
  const [open, setOpen] = useState(false)
  const { data } = usePoll<{ nodes: NodeDevice[] }>(paths.nodes, 5000)
  const n = data?.nodes.length ?? 0
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white/5 px-3 py-1.5 text-xs font-medium text-ink hover:bg-white/10"
        title="Perangkat peserta yang ikut stream"
      >
        <Users className="size-3.5" /> Perangkat
        {n > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-white tabular">{n}</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)}>
        <div className="p-6">
          <div className="mb-1 flex items-center gap-2 text-base font-semibold">
            <MonitorSmartphone className="size-5 text-accent" /> Perangkat peserta
          </div>
          <p className="mb-4 text-sm text-muted">
            Tiap peserta menjalankan model YOLO sendiri pada stream kamera yang sama. Klik untuk membuka monitor mereka.
          </p>
          {n === 0 ? (
            <div className="rounded-xl border border-line bg-black/20 p-4 text-center text-sm text-muted">
              Belum ada perangkat peserta yang tersambung.
            </div>
          ) : (
            <div className="space-y-2">
              {data!.nodes.map((nd) => (
                <a
                  key={nd.url}
                  href={nd.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-line bg-black/20 px-4 py-3 hover:border-line-strong hover:bg-white/5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{nd.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      <Cpu className="size-3.5" />
                      <span className="truncate">{nd.model || 'tanpa model'}</span>
                      <span className="text-ink-2">·</span>
                      <span className="truncate">{nd.url.replace('http://', '')}</span>
                    </div>
                  </div>
                  <ExternalLink className="size-4 shrink-0 text-ink-2" />
                </a>
              ))}
            </div>
          )}
        </div>
      </Dialog>
    </>
  )
}
