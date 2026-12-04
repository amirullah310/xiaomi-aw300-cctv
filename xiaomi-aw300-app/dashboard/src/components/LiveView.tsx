import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Camera, Expand, Loader2, Mic, MicOff, ScanEye, VideoOff, Volume2, VolumeX } from 'lucide-react'
import { useCameraAudio } from '../useCameraAudio'
import { api } from '../api'
import type { CameraSummary } from '../api'
import { label } from '../labels'
import { Card, Segmented, cx, useToast } from './ui'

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

  // Suara (hanya tampilan detail): dengar audio kamera / bicara lewat speaker kamera.
  const audio = useCameraAudio(cam.id, compact ? '' : cam.stream)
  const audioOn = audio.mode !== 'off'
  useEffect(() => {
    if (audio.error) toast('critical', `Suara: ${audio.error}`)
  }, [audio.error, toast])
  const { mode: audioMode, setMode: setAudioMode } = audio
  useEffect(() => {
    if (compact && audioMode !== 'off') setAudioMode('off')
  }, [compact, audioMode, setAudioMode])
  const toggleListen = () => audio.setMode(audio.mode === 'off' ? 'listen' : 'off')
  const toggleTalk = () => audio.setMode(audio.mode === 'talk' ? 'listen' : 'talk')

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
            {!compact && audioOn && (
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium backdrop-blur',
                  audio.mode === 'talk' ? 'bg-critical/80 text-white' : 'bg-black/50 text-ink',
                )}
              >
                {audio.status === 'connecting' ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : audio.mode === 'talk' ? (
                  <Mic className="size-3.5" />
                ) : (
                  <Volume2 className="size-3.5 text-accent" />
                )}
                {audio.status === 'connecting' ? 'Menyambungkan suara…' : audio.mode === 'talk' ? 'Bicara' : 'Suara'}
              </span>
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

        {/* info resolusi */}
        {!compact && cam.width > 0 && showOnline && (
          <span className="pointer-events-none absolute bottom-2 left-3 rounded-md bg-black/50 px-2 py-0.5 text-[11px] text-ink-2 backdrop-blur tabular">
            {cam.width}×{cam.height} · {cam.fps.toFixed(0)} fps
          </span>
        )}
      </div>

      {/* baris kontrol seperti Mi Home: selalu terlihat di bawah video */}
      {!compact && (
        <div className="flex flex-wrap items-end justify-center gap-x-6 gap-y-3 border-t border-line px-4 py-4 sm:gap-x-10">
          <RoundButton
            label={audioOn && audio.mode === 'listen' ? 'Suara on' : 'Suara'}
            title={audioOn ? 'Matikan suara kamera' : 'Dengarkan suara kamera'}
            onClick={toggleListen}
            disabled={!online}
            active={audioOn}
            busy={audio.status === 'connecting' && audio.mode === 'listen'}
            icon={audioOn ? <Volume2 /> : <VolumeX />}
          />
          <RoundButton
            label={audio.mode === 'talk' ? 'Stop bicara' : 'Bicara'}
            title={audio.mode === 'talk' ? 'Berhenti bicara' : 'Bicara lewat speaker kamera'}
            onClick={toggleTalk}
            disabled={!online}
            active={audio.mode === 'talk'}
            tone="critical"
            big
            busy={audio.status === 'connecting' && audio.mode === 'talk'}
            icon={audio.mode === 'talk' ? <Mic /> : <MicOff />}
          />
          <RoundButton
            label="Snapshot"
            title="Ambil snapshot"
            onClick={snap}
            disabled={busy || !showOnline}
            busy={busy}
            icon={<Camera />}
          />
          <RoundButton label="Layar penuh" title="Layar penuh" onClick={() => box.current?.requestFullscreen()} icon={<Expand />} />
          {cam.lenses.length > 1 && (
            <div className="flex flex-col items-center gap-1.5">
              <div className="w-40">
                <Segmented
                  label={`Lensa ${cam.name}`}
                  value={switching ?? cam.lens ?? undefined}
                  options={cam.lenses.map((l) => ({ value: l.id, label: l.name }))}
                  onChange={changeLens}
                  pending={!!switching}
                />
              </div>
              <span className="text-xs text-ink-2">Lensa</span>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

/** Tombol bulat berlabel ala Mi Home. */
function RoundButton({
  icon,
  label,
  title,
  onClick,
  disabled,
  active,
  busy,
  big,
  tone = 'accent',
}: {
  icon: ReactNode
  label: string
  title: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
  busy?: boolean
  big?: boolean
  tone?: 'accent' | 'critical'
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className="group/rb flex flex-col items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span
        className={cx(
          'grid place-items-center rounded-full border transition [&>svg]:size-5',
          big ? 'size-16 [&>svg]:size-7' : 'size-12',
          active
            ? tone === 'critical'
              ? 'border-critical bg-critical text-white'
              : 'border-accent bg-accent text-white'
            : 'border-line bg-white/5 text-ink group-hover/rb:bg-white/10 group-enabled/rb:group-hover/rb:border-line-strong',
        )}
      >
        {busy ? <Loader2 className="animate-spin" /> : icon}
      </span>
      <span className={cx('text-xs', active ? 'font-medium text-ink' : 'text-ink-2')}>{label}</span>
    </button>
  )
}
