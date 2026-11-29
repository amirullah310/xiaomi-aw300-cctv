import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { BarChart3, LineChart, Table2 } from 'lucide-react'
import type { HistoryPoint } from '../api'
import { label } from '../labels'
import { Card, CardHeader, cx, hhmm } from './ui'

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function niceMax(v: number) {
  if (v <= 4) return 4
  const step = Math.ceil(v / 4)
  return step * 4
}

/* --------------------------------------------- deteksi per menit (garis) */

export function DetectionChart({ history }: { history: HistoryPoint[] | null }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [cls, setCls] = useState('person')
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)

  const classes = useMemo(() => {
    const s = new Set<string>(['person'])
    history?.forEach((p) => p.counts && Object.keys(p.counts).forEach((k) => s.add(k)))
    return [...s]
  }, [history])

  // v = null: tidak ada data di menit itu -> garis diputus, bukan digambar 0.
  const pts = (history ?? []).map((p) => ({ t: p.t, v: p.counts ? (p.counts[cls] ?? 0) : null }))
  const H = 220
  const m = { l: 32, r: 12, t: 12, b: 26 }
  const iw = Math.max(10, width - m.l - m.r)
  const ih = H - m.t - m.b
  const yMax = niceMax(Math.max(0, ...pts.map((p) => p.v ?? 0)))
  const x = (i: number) => m.l + (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * iw)
  const y = (v: number) => m.t + ih - (v / yMax) * ih

  // Pecah jadi segmen berurutan yang punya data.
  const segments: { i: number; v: number }[][] = []
  pts.forEach((p, i) => {
    if (p.v === null) return
    const last = segments[segments.length - 1]
    if (last && last[last.length - 1].i === i - 1) last.push({ i, v: p.v })
    else segments.push([{ i, v: p.v }])
  })
  const linePath = (seg: { i: number; v: number }[]) =>
    seg.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const areaPath = (seg: { i: number; v: number }[]) =>
    `${linePath(seg)}L${x(seg[seg.length - 1].i)},${y(0)}L${x(seg[0].i)},${y(0)}Z`
  const firstData = pts.findIndex((p) => p.v !== null)

  const yTicks = [0, yMax / 4, yMax / 2, (3 * yMax) / 4, yMax]
  const xTickEvery = width < 520 ? 10 : 5
  const total = pts.reduce((a, p) => a + (p.v ?? 0), 0)

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const rel = (e.clientX - r.left) / r.width
    setHover(Math.max(0, Math.min(pts.length - 1, Math.round(rel * (pts.length - 1)))))
  }

  const hp = hover !== null ? pts[hover] : null

  return (
    <Card>
      <CardHeader
        icon={<LineChart className="size-4" />}
        title={`${label(cls)} terdeteksi per menit`}
        subtitle="Jumlah maksimum yang terlihat bersamaan · 30 menit terakhir"
        action={
          <div className="flex items-center gap-2">
            <select
              value={cls}
              onChange={(e) => setCls(e.target.value)}
              className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-xs text-ink outline-none focus:border-accent"
              aria-label="Pilih kelas"
            >
              {classes.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
            <button
              onClick={() => setTable((t) => !t)}
              aria-pressed={table}
              title={table ? 'Tampilkan grafik' : 'Tampilkan tabel'}
              className={cx('grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:text-ink', table && 'bg-white/10 text-ink')}
            >
              <Table2 className="size-4" />
            </button>
          </div>
        }
      />
      <div ref={ref} className="relative px-2 pb-4">
        {!history ? (
          <div className="grid h-[220px] place-items-center text-sm text-muted">Memuat…</div>
        ) : table ? (
          <div className="max-h-[220px] overflow-auto px-3">
            <table className="w-full text-sm tabular">
              <thead className="sticky top-0 bg-card text-left text-xs text-muted">
                <tr>
                  <th className="py-1.5 font-medium">Menit</th>
                  <th className="py-1.5 text-right font-medium">{label(cls)}</th>
                </tr>
              </thead>
              <tbody>
                {[...pts].reverse().map((p) => (
                  <tr key={p.t} className="border-t border-line">
                    <td className="py-1.5 text-ink-2">{hhmm(p.t)}</td>
                    <td className="py-1.5 text-right text-ink">{p.v ?? <span className="text-muted">tidak ada data</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <svg width={width} height={H} role="img" aria-label={`${label(cls)} per menit, total ${total}`} className="block">
              <defs>
                <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {yTicks.map((t) => (
                <g key={t}>
                  <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--color-axis)' : 'var(--color-grid)'} strokeWidth={1} />
                  <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-muted)" className="tabular">
                    {Number.isInteger(t) ? t : ''}
                  </text>
                </g>
              ))}
              {pts.map((p, i) =>
                i % xTickEvery === (pts.length - 1) % xTickEvery ? (
                  <text key={p.t} x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--color-muted)" className="tabular">
                    {hhmm(p.t)}
                  </text>
                ) : null,
              )}
              {firstData > 0 && (
                <text x={(m.l + x(firstData)) / 2} y={m.t + ih / 2} textAnchor="middle" fontSize={11} fill="var(--color-muted)">
                  belum ada data
                </text>
              )}
              {firstData === -1 && (
                <text x={m.l + iw / 2} y={m.t + ih / 2} textAnchor="middle" fontSize={12} fill="var(--color-muted)">
                  Belum ada data deteksi
                </text>
              )}
              {segments.map((seg) => (
                <g key={seg[0].i}>
                  <path d={areaPath(seg)} fill="url(#area)" />
                  {seg.length === 1 ? (
                    <circle cx={x(seg[0].i)} cy={y(seg[0].v)} r={3} fill="var(--color-accent)" />
                  ) : (
                    <path d={linePath(seg)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  )}
                </g>
              ))}
              {hp && hover !== null && (
                <g>
                  <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--color-ink-2)" strokeWidth={1} strokeDasharray="3 3" />
                  {hp.v !== null && (
                    <circle cx={x(hover)} cy={y(hp.v)} r={5} fill="var(--color-accent)" stroke="var(--color-card)" strokeWidth={2} />
                  )}
                </g>
              )}
              <rect
                x={m.l}
                y={m.t}
                width={iw}
                height={ih}
                fill="transparent"
                onPointerMove={onMove}
                onPointerLeave={() => setHover(null)}
              />
            </svg>
            {hp && hover !== null && (
              <div
                className="pointer-events-none absolute top-2 rounded-lg border border-line-strong bg-card-2/95 px-3 py-2 text-xs shadow-xl backdrop-blur"
                style={{ left: Math.min(Math.max(x(hover) - 50, 8), width - 120) }}
              >
                <div className="text-muted tabular">{hhmm(hp.t)}</div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="size-2 rounded-full bg-accent" />
                  <span className="text-ink-2">{label(cls)}</span>
                  <span className="ml-auto font-semibold text-ink tabular">{hp.v ?? 'tidak ada data'}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

/* ---------------------------------------------- objek saat ini (batang) */

export function ObjectBars({ counts, yoloOn }: { counts: Record<string, number>; yoloOn: boolean }) {
  const [hover, setHover] = useState<string | null>(null)
  const rows = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
  const max = Math.max(1, ...rows.map(([, n]) => n))

  return (
    <Card>
      <CardHeader icon={<BarChart3 className="size-4" />} title="Objek di layar sekarang" subtitle="Diperbarui setiap detik" />
      <div className="px-5 pb-5">
        {!yoloOn ? (
          <p className="py-10 text-center text-sm text-muted">YOLO nonaktif</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Tidak ada objek terdeteksi</p>
        ) : (
          <ul className="space-y-[2px]">
            {rows.map(([cls, n]) => (
              <li
                key={cls}
                className={cx('grid grid-cols-[88px_1fr_28px] items-center gap-3 rounded-md px-1 py-1.5', hover === cls && 'bg-white/5')}
                onPointerEnter={() => setHover(cls)}
                onPointerLeave={() => setHover(null)}
                title={`${label(cls)}: ${n}`}
              >
                <span className="truncate text-xs text-ink-2">{label(cls)}</span>
                <span className="h-3 overflow-hidden">
                  <span
                    className="block h-full rounded-r-[4px] bg-accent transition-[width] duration-500"
                    style={{ width: `${(n / max) * 100}%`, opacity: hover && hover !== cls ? 0.45 : 1 }}
                  />
                </span>
                <span className="text-right text-xs font-semibold text-ink tabular">{n}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}
