import { Boxes, Images, TrendingUp, Users, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import type { CameraSummary, HistoryPoint, Snapshots } from '../api'
import { Card } from './ui'

function Tile({ icon, label, value, hint }: { icon: ReactNode; label: string; value: ReactNode; hint?: string }) {
  return (
    <Card className="px-5 py-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted">
        <span className="text-ink-2">{icon}</span>
        {label}
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular">{value}</div>
      {hint && <div className="mt-1 truncate text-xs text-muted">{hint}</div>}
    </Card>
  )
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Ringkasan semua kamera. */
export function OverviewTiles({ cameras, yoloOn, snapshots }: { cameras: CameraSummary[]; yoloOn: boolean; snapshots: Snapshots | null }) {
  const online = cameras.filter((c) => c.online).length
  const people = cameras.reduce((a, c) => a + (c.counts.person ?? 0), 0)
  const objects = cameras.reduce((a, c) => a + sum(c.counts), 0)
  const withPeople = cameras.filter((c) => c.counts.person).length
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Tile icon={<Video className="size-4" />} label="Kamera online" value={`${online}/${cameras.length}`} hint={online < cameras.length ? `${cameras.length - online} offline` : 'semua online'} />
      <Tile icon={<Users className="size-4" />} label="Orang terlihat" value={yoloOn ? people : '—'} hint={yoloOn ? `di ${withPeople} kamera` : 'YOLO nonaktif'} />
      <Tile icon={<Boxes className="size-4" />} label="Objek terdeteksi" value={yoloOn ? objects : '—'} hint={yoloOn ? 'semua kamera, saat ini' : 'YOLO nonaktif'} />
      <Tile icon={<Images className="size-4" />} label="Snapshot hari ini" value={snapshots?.today ?? '—'} hint={snapshots ? `${snapshots.total} total tersimpan` : undefined} />
    </div>
  )
}

/** Statistik satu kamera. */
export function CameraTiles({
  cam,
  yoloOn,
  history,
  snapshots,
}: {
  cam: CameraSummary
  yoloOn: boolean
  history: HistoryPoint[] | null
  snapshots: Snapshots | null
}) {
  const peak = Math.max(0, ...(history ?? []).map((p) => p.counts?.person ?? 0))
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Tile icon={<Users className="size-4" />} label="Orang terlihat" value={yoloOn ? (cam.counts.person ?? 0) : '—'} hint={yoloOn ? 'saat ini' : 'YOLO nonaktif'} />
      <Tile
        icon={<Boxes className="size-4" />}
        label="Objek terdeteksi"
        value={yoloOn ? sum(cam.counts) : '—'}
        hint={yoloOn ? `${Object.keys(cam.counts).length} jenis` : 'YOLO nonaktif'}
      />
      <Tile icon={<TrendingUp className="size-4" />} label="Puncak orang" value={peak} hint="30 menit terakhir" />
      <Tile icon={<Images className="size-4" />} label="Snapshot hari ini" value={snapshots?.today ?? '—'} hint={snapshots ? `${snapshots.total} total dari kamera ini` : undefined} />
    </div>
  )
}
