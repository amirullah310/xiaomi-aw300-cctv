import { useEffect, useRef, useState } from 'react'
import { Camera, Expand, Loader2, ScanEye, VideoOff } from 'lucide-react'
import { api } from '../api'
import type { CameraSummary } from '../api'
import { label } from '../labels'
import { Button, Card, Segmented, cx, useToast } from './ui'

/** Video MJPEG satu kamera. `compact` = tampilan kecil untuk grid semua kamera. */
export function LiveView({
  cam,
  yoloOn,
  onSnapshot,
  compact,
  onOpen,
}: {
  cam: CameraSummary
  yoloOn: boolean
  onSnapshot?: () => void
  compact?: boolean
  onOpen?: () => void
}) {
  const online = cam.online
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const wasOnline = useRef(online)
  const box = useRef<HTMLDivElement>(null)
  const toast = useToast()

  // Saat stream kembali online, sambungkan ulang <img> MJPEG.
  useEffect(() => {
    if (online && !wasOnline.current) {
      setLoaded(false)
      setReloadKey((k) => k + 1)
    }
    wasOnline.current = online
  }, [online])

  // Mode grid: ambil frame.jpg berulang (bukan MJPEG) supaya tidak menahan koneksi browser.
  // Frame berikutnya diminta setelah frame sebelumnya selesai dimuat.
  const nextFrame = (delay: number) => window.setTimeout(() => setReloadKey((k) => k + 1), delay)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const onImgLoad = () => {
    setLoaded(true)
    if (compact) timer.current = nextFrame(450)
  }
  const onImgError = () => {
    if (compact) setLoaded(false)
    timer.current = nextFrame(compact ? 2000 : 3000)
  }

  // Ganti lensa (kamera dual yang hanya melayani satu sesi). `switching` = lensa yang sedang
  // disambungkan; selesai saat server melaporkan lensa itu aktif dan sudah ada frame lagi.
  const [switching, setSwitching] = useState<string | null>(null)
  useEffect(() => {
    if (switching && cam.lens === switching && online) setSwitching(null)
  }, [switching, cam.lens, online])
  const changeLens = async (lens: string) => {
    setSwitching(lens)
    setLoaded(false)
    try {
      await api.setLens(cam.id, lens)
      setReloadKey((k) => k + 1)
    } catch (e) {
      setSwitching(null)
      toast('critical', `Gagal ganti lensa: ${(e as Error).message}`)
    }
  }
  const lensName = cam.lenses.find((l) => l.id === (switching ?? cam.lens))?.name
  const showOnline = online && !switching

  const snap = async () => {
    setBusy(true)
    try {
      const r = await api.snapshot(cam.id)
      toast('good', `Snapshot disimpan: ${r.name}`)
      onSnapshot?.()
    } catch (e) {
      toast('critical', `Snapshot gagal: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const counts = Object.entries(cam.counts).sort((a, b) => b[1] - a[1])

  return (
    <Card className="overflow-hidden">
      <div ref={box} className="group relative aspect-video w-full bg-black">
        <img
          key={compact ? cam.id : `${cam.id}-${reloadKey}`}
          src={compact ? api.frameUrl(cam.id, reloadKey) : api.streamUrl(cam.id, reloadKey)}
          alt={`Live video ${cam.name}`}
          onLoad={onImgLoad}
          onError={onImgError}
          className={cx('absolute inset-0 size-full object-contain transition-opacity duration-500', loaded && showOnline ? 'opacity-100' : 'opacity-0')}
        />

        {(!loaded || !showOnline) && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-3 px-4 text-center text-ink-2">
              {online || switching ? <Loader2 className="size-8 animate-spin text-accent" /> : <VideoOff className="size-8 text-critical" />}
              <p className="text-sm">
                {switching ? `Mengganti ke lensa ${lensName ?? switching}…` : online ? 'Menyambungkan video…' : 'Video terputus'}
              </p>
              {switching && !compact && <p className="max-w-xs text-xs text-muted">Biasanya 3–10 detik.</p>}
              {!online && !switching && !compact && (
                <p className="max-w-xs text-xs text-muted">
                  {cam.stream_configured
                    ? 'Pastikan kamera menyala dan satu jaringan dengan laptop.'
                    : `Stream "${cam.stream}" belum ada di go2rtc.`}
                </p>
              )}
            </div>
          </div>
        )}

        {onOpen && <button onClick={onOpen} className="absolute inset-0" aria-label={`Buka ${cam.name}`} />}

        {/* overlay atas */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent p-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold tracking-wider',
                showOnline ? 'bg-critical text-white' : 'bg-white/15 text-ink-2',
              )}
            >
              <span className={cx('size-1.5 rounded-full bg-white', showOnline && 'pulse-dot')} />
              {showOnline ? 'LIVE' : switching ? 'GANTI LENSA' : 'OFFLINE'}
            </span>
            {compact && (
              <span className="truncate text-sm font-semibold text-white drop-shadow">
                {cam.name}
                {lensName && <span className="font-normal text-ink-2"> · Lensa {lensName}</span>}
              </span>
            )}
            {!compact && cam.lenses.length > 1 && (
              <div className="pointer-events-auto w-36">
                <Segmented
                  label={`Lensa ${cam.name}`}
                  value={switching ?? cam.lens ?? undefined}
                  options={cam.lenses.map((l) => ({ value: l.id, label: l.name }))}
                  onChange={changeLens}
                  pending={!!switching}
                />
              </div>
            )}
            {!compact && yoloOn && showOnline && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-black/50 px-2 py-1 text-[11px] font-medium text-ink backdrop-blur">
                <ScanEye className="size-3.5 text-accent" /> YOLO {cam.yolo_fps.toFixed(0)} FPS
              </span>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            {counts.slice(0, compact ? 2 : 4).map(([cls, n]) => (
              <span key={cls} className="rounded-md bg-black/55 px-2 py-1 text-[11px] font-medium text-ink backdrop-blur tabular">
                {label(cls)} <b className="text-white">{n}</b>
              </span>
            ))}
          </div>
        </div>

        {/* kontrol bawah */}
        {!compact && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
            <span className="text-xs text-ink-2 tabular">
              {cam.width ? `${cam.width}×${cam.height} · ${cam.fps.toFixed(0)} fps` : ''}
            </span>
            <div className="flex gap-2">
              <Button onClick={snap} disabled={busy || !showOnline} title="Ambil snapshot">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
                Snapshot
              </Button>
              <Button onClick={() => box.current?.requestFullscreen()} title="Layar penuh">
                <Expand className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}
