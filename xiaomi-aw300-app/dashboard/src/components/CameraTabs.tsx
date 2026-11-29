import { LayoutGrid } from 'lucide-react'
import type { CameraSummary } from '../api'
import { cx } from './ui'

/** Pilihan tampilan: semua kamera (grid) atau satu kamera (detail). Status = titik + teks. */
export function CameraTabs({
  cameras,
  selected,
  onSelect,
}: {
  cameras: CameraSummary[]
  selected: string
  onSelect: (id: string) => void
}) {
  const tab = (active: boolean) =>
    cx(
      'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition',
      active ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-card/60 text-ink-2 hover:border-line-strong hover:text-ink',
    )
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Pilih kamera">
      <button className={tab(selected === 'all')} onClick={() => onSelect('all')} aria-current={selected === 'all'}>
        <LayoutGrid className="size-4" />
        Semua kamera
        <span className="rounded-md bg-white/10 px-1.5 text-xs tabular">{cameras.length}</span>
      </button>
      {cameras.map((c) => (
        <button key={c.id} className={tab(selected === c.id)} onClick={() => onSelect(c.id)} aria-current={selected === c.id}>
          <span className={cx('size-2 rounded-full', c.online ? 'bg-good' : 'bg-critical')} aria-hidden />
          {c.name}
          <span className={cx('text-xs', c.online ? 'text-muted' : 'text-critical')}>{c.online ? 'online' : 'offline'}</span>
        </button>
      ))}
    </nav>
  )
}
