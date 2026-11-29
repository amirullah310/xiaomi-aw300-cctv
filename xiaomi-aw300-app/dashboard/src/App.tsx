import { useEffect, useMemo, useState } from 'react'
import { VideoOff } from 'lucide-react'
import { paths, usePoll } from './api'
import type { CameraState, CameraSummary, HistoryPoint, Snapshots, System, YoloState } from './api'
import { CameraControls } from './components/CameraControls'
import { CameraTabs } from './components/CameraTabs'
import { DetectionChart, ObjectBars } from './components/Charts'
import { Gallery } from './components/Gallery'
import { Header } from './components/Header'
import { LiveView } from './components/LiveView'
import { CameraTiles, OverviewTiles } from './components/StatTiles'
import { YoloSettings } from './components/YoloSettings'
import { Card, ToastProvider } from './components/ui'

function useHashSelection() {
  const read = () => decodeURIComponent(window.location.hash.slice(1)) || 'all'
  const [sel, setSel] = useState(read)
  useEffect(() => {
    const on = () => setSel(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const select = (id: string) => {
    window.location.hash = id === 'all' ? '' : encodeURIComponent(id)
    setSel(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return [sel, select] as const
}

export default function App() {
  const system = usePoll<System>('/api/system', 1500)
  const yolo = usePoll<YoloState>('/api/yolo', 10000)
  const [selected, select] = useHashSelection()

  const cameras = system.data?.cameras ?? []
  const names = useMemo(() => Object.fromEntries(cameras.map((c) => [c.id, c.name])), [cameras])
  const cam = cameras.find((c) => c.id === selected) ?? null
  const view = selected !== 'all' && (cam || !system.data) ? 'detail' : 'all'
  const yoloOn = system.data?.yolo.enabled ?? true

  return (
    <ToastProvider>
      <Header system={system.data} error={system.error} />
      <main className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6">
        <CameraTabs cameras={cameras} selected={view === 'all' ? 'all' : selected} onSelect={select} />
        {view === 'all' ? (
          <Overview cameras={cameras} loading={!system.data} yoloOn={yoloOn} names={names} onOpen={select} yolo={yolo} />
        ) : cam ? (
          <Detail key={cam.id} cam={cam} yoloOn={yoloOn} names={names} yolo={yolo} />
        ) : (
          <Card className="grid h-64 place-items-center text-sm text-muted">Memuat kamera…</Card>
        )}
      </main>
      <footer className="pb-8 text-center text-xs text-muted">
        Politeknik Negeri Lhokseumawe · Komit · Video: go2rtc → RTSP → OpenCV + YOLO · Kontrol: MIoT lokal
      </footer>
    </ToastProvider>
  )
}

type YoloPoll = ReturnType<typeof usePoll<YoloState>>

function Overview({
  cameras,
  loading,
  yoloOn,
  names,
  onOpen,
  yolo,
}: {
  cameras: CameraSummary[]
  loading: boolean
  yoloOn: boolean
  names: Record<string, string>
  onOpen: (id: string) => void
  yolo: YoloPoll
}) {
  const snaps = usePoll<Snapshots>(paths.snapshots(null, 12), 10000)
  return (
    <>
      <OverviewTiles cameras={cameras} yoloOn={yoloOn} snapshots={snaps.data} />
      {loading ? (
        <Card className="grid h-64 place-items-center text-sm text-muted">Memuat kamera…</Card>
      ) : cameras.length === 0 ? (
        <Card className="grid h-64 place-items-center text-center text-sm text-muted">
          <div className="flex flex-col items-center gap-2">
            <VideoOff className="size-8" />
            Belum ada kamera di cameras.json
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className={`grid content-start gap-4 self-start xl:col-span-8 ${cameras.length > 1 ? 'md:grid-cols-2' : ''}`}>
            {cameras.map((c) => (
              <LiveView key={c.id} cam={c} yoloOn={yoloOn} compact={cameras.length > 1} onOpen={() => onOpen(c.id)} />
            ))}
          </div>
          <aside className="xl:col-span-4">
            <YoloSettings yolo={yolo.data} onChange={yolo.setData} />
          </aside>
        </div>
      )}
      <Gallery data={snaps.data} onChange={snaps.reload} cameraNames={names} title="Snapshot terbaru · semua kamera" />
    </>
  )
}

function Detail({ cam, yoloOn, names, yolo }: { cam: CameraSummary; yoloOn: boolean; names: Record<string, string>; yolo: YoloPoll }) {
  const state = usePoll<CameraState>(paths.state(cam.id), 5000)
  const history = usePoll<HistoryPoint[]>(paths.history(cam.id), 15000)
  const snaps = usePoll<Snapshots>(paths.snapshots(cam.id, 12), 10000)
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <LiveView cam={cam} yoloOn={yoloOn} onSnapshot={snaps.reload} />
          <CameraTiles cam={cam} yoloOn={yoloOn} history={history.data} snapshots={snaps.data} />
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <DetectionChart history={history.data} />
            </div>
            <div className="lg:col-span-2">
              <ObjectBars counts={cam.counts} yoloOn={yoloOn} />
            </div>
          </div>
        </div>
        <aside className="space-y-6 xl:col-span-4">
          <CameraControls camId={cam.id} camName={cam.name} camera={state.data} onChange={state.setData} />
          <YoloSettings yolo={yolo.data} onChange={yolo.setData} />
        </aside>
      </div>
      <Gallery data={snaps.data} onChange={snaps.reload} cameraNames={names} title={`Snapshot terbaru · ${cam.name}`} />
    </>
  )
}
