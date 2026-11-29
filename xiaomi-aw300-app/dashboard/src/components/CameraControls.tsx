import { useState } from 'react'
import { BellRing, CircleDot, Lightbulb, Moon, Palette, Radar, Siren, Sparkles, Square, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../api'
import type { CameraState, CameraValues } from '../api'
import { Button, Card, CardHeader, Dialog, Segmented, Toggle, timeAgo, useToast } from './ui'

function Row({ icon, title, desc, children }: { icon: ReactNode; title: string; desc: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 text-ink-2">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-medium text-ink">{title}</div>
          <div className="text-xs text-muted">{desc}</div>
        </div>
      </div>
      {children}
    </div>
  )
}

export function CameraControls({
  camId,
  camName,
  camera,
  onChange,
}: {
  camId: string
  camName: string
  camera: CameraState | null
  onChange: (s: CameraState) => void
}) {
  const v = camera?.values ?? {}
  const [pending, setPending] = useState<keyof CameraValues | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [alarmBusy, setAlarmBusy] = useState<'play' | 'stop' | null>(null)
  const toast = useToast()
  const offline = !camera?.online && !Object.keys(v).length

  if (camera && !camera.supported) {
    return (
      <Card>
        <CardHeader icon={<Sparkles className="size-4" />} title="Kontrol kamera" subtitle={camName} />
        <div className="mx-5 mb-5 rounded-xl border border-line bg-black/20 p-4 text-sm text-ink-2">
          <p className="font-medium text-ink">Kontrol belum tersedia untuk kamera ini</p>
          <p className="mt-1 text-xs text-muted">
            {camera.error}. Video dan deteksi YOLO tetap berjalan. Kontrol MIoT perlu pemetaan siid/piid untuk model ini di server.py.
          </p>
        </div>
      </Card>
    )
  }

  const set = async (name: keyof CameraValues, value: number | boolean, text: string) => {
    setPending(name)
    try {
      onChange(await api.setCamera(camId, name, value))
      toast('good', text)
    } catch (e) {
      toast('critical', `Gagal mengubah setting: ${(e as Error).message}`)
    } finally {
      setPending(null)
    }
  }

  const alarm = async (action: 'play' | 'stop') => {
    setAlarmBusy(action)
    setConfirm(false)
    try {
      await api.alarm(camId, action)
      toast('good', action === 'play' ? `Sirene ${camName} dibunyikan` : `Sirene ${camName} dihentikan`)
    } catch (e) {
      toast('critical', `Gagal: ${(e as Error).message}`)
    } finally {
      setAlarmBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<Sparkles className="size-4" />}
        title="Kontrol kamera"
        subtitle={
          camera?.online
            ? `${camName} · diperbarui ${timeAgo(camera.updated_at)}`
            : camera?.error
              ? `${camName} tidak merespons · ${camera.error}`
              : 'Membaca status kamera…'
        }
      />

      <div className="space-y-4 px-5 pb-5">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
            <Moon className="size-3.5" /> Night vision
          </div>
          <Segmented
            label="Night vision"
            value={v.night_vision}
            disabled={offline}
            pending={pending === 'night_vision'}
            onChange={(x) => set('night_vision', x, 'Night vision diubah')}
            options={[
              { value: 0, label: 'Hitam-putih', icon: <CircleDot className="size-3.5" /> },
              { value: 1, label: 'Smart', icon: <Sparkles className="size-3.5" /> },
              { value: 2, label: 'Full color', icon: <Palette className="size-3.5" /> },
            ]}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
            <Video className="size-3.5" /> Rekaman ke kartu memori
          </div>
          <Segmented
            label="Mode rekaman"
            value={v.recording}
            disabled={offline}
            pending={pending === 'recording'}
            onChange={(x) => set('recording', x, 'Mode rekaman diubah')}
            options={[
              { value: 0, label: 'Selalu' },
              { value: 1, label: 'Saat gerakan' },
              { value: 2, label: 'Mati' },
            ]}
          />
        </div>

        <div className="divide-y divide-line rounded-xl border border-line bg-black/20 px-4">
          <Row icon={<Radar className="size-4" />} title="Motion detection" desc="Deteksi gerakan oleh kamera">
            <Toggle
              label="Motion detection"
              checked={v.motion}
              disabled={offline}
              pending={pending === 'motion'}
              onChange={(x) => set('motion', x, x ? 'Motion detection aktif' : 'Motion detection mati')}
            />
          </Row>
          <Row icon={<Lightbulb className="size-4" />} title="Lampu indikator" desc="Lampu status di depan kamera">
            <Toggle
              label="Lampu indikator"
              checked={v.indicator}
              disabled={offline}
              pending={pending === 'indicator'}
              onChange={(x) => set('indicator', x, x ? 'Lampu indikator menyala' : 'Lampu indikator mati')}
            />
          </Row>
          <Row icon={<BellRing className="size-4" />} title="Alarm otomatis" desc="Suara + lampu saat kamera mendeteksi">
            <Toggle
              label="Alarm otomatis"
              checked={v.alarm_auto}
              disabled={offline}
              pending={pending === 'alarm_auto'}
              onChange={(x) => set('alarm_auto', x, x ? 'Alarm otomatis aktif' : 'Alarm otomatis mati')}
            />
          </Row>
        </div>

        <div className="rounded-xl border border-critical/30 bg-critical/[0.06] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Siren className="size-4 text-critical" />
            <span className="text-sm font-medium text-ink">Sirene</span>
            <span className="text-xs text-muted">bunyi keras dari kamera</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="danger" onClick={() => setConfirm(true)} disabled={!!alarmBusy || offline}>
              <Siren className="size-4" /> Bunyikan
            </Button>
            <Button onClick={() => alarm('stop')} disabled={!!alarmBusy || offline}>
              <Square className="size-4" /> Hentikan
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={confirm} onClose={() => setConfirm(false)}>
        <div className="p-6">
          <div className="mb-4 grid size-11 place-items-center rounded-xl bg-critical/15 text-critical">
            <Siren className="size-5" />
          </div>
          <h3 className="text-base font-semibold">Bunyikan sirene {camName} sekarang?</h3>
          <p className="mt-2 text-sm text-ink-2">
            Kamera {camName} akan membunyikan sirene dengan keras dan menyalakan lampu. Orang di sekitar kamera akan mendengarnya.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <Button onClick={() => setConfirm(false)}>Batal</Button>
            <Button variant="danger" onClick={() => alarm('play')}>
              Ya, bunyikan
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  )
}
