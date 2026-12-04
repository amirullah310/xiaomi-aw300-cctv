import { useEffect, useState } from 'react'
import { Radio, Server } from 'lucide-react'
import type { System } from '../api'
import { NodesButton } from './NodesDialog'
import { ShareButton } from './ShareDialog'
import { StatusPill, cx } from './ui'

export function Header({ system, error }: { system: System | null; error: string | null }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const cams = system?.cameras ?? []
  const online = cams.filter((c) => c.online).length
  const role = system?.role
  const sourceHost = system?.source_url?.replace(/^https?:\/\//, '') ?? ''

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <img src="/logos/pnl.png" alt="Politeknik Negeri Lhokseumawe" className="h-10 w-auto" />
            <img src="/logos/komit.png" alt="Komit" className="h-9 w-auto" />
          </div>
          <div className="border-l border-line pl-3 leading-tight">
            <h1 className="text-sm font-semibold tracking-tight">CCTV Monitor</h1>
            <p className="text-xs text-muted">Politeknik Negeri Lhokseumawe · Komit</p>
          </div>
          {role && (
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium',
                role === 'source' ? 'border-accent/40 bg-accent-soft text-ink' : 'border-line bg-white/5 text-ink-2',
              )}
              title={role === 'source' ? 'Laptop ini menyediakan stream kamera' : `Ikut stream dari ${sourceHost}`}
            >
              {role === 'source' ? <Server className="size-3.5 text-accent" /> : <Radio className="size-3.5" />}
              {role === 'source' ? 'Sumber' : `Node → ${sourceHost}`}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-wrap items-center gap-2">
          {error ? (
            <StatusPill status="critical" label="Backend terputus" detail="jalankan server.py" />
          ) : (
            <>
              <StatusPill
                status={!system ? 'idle' : system.go2rtc.running ? 'good' : 'critical'}
                label={role === 'node' ? 'Sumber' : 'go2rtc'}
                detail={
                  !system
                    ? 'memeriksa'
                    : system.go2rtc.running
                      ? role === 'node'
                        ? 'tersambung'
                        : 'aktif'
                      : role === 'node'
                        ? 'terputus'
                        : 'tidak berjalan'
                }
              />
              <StatusPill
                status={!system ? 'idle' : online === cams.length && cams.length ? 'good' : online ? 'warning' : 'critical'}
                label="Kamera"
                detail={!system ? 'memeriksa' : `${online}/${cams.length} online`}
              />
              <StatusPill
                status={!system ? 'idle' : !system.yolo.enabled ? 'idle' : system.yolo.gpu ? 'good' : 'warning'}
                label="YOLO"
                detail={!system ? 'memeriksa' : system.yolo.enabled ? system.yolo.device : 'nonaktif'}
              />
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {role === 'source' && <NodesButton />}
          <ShareButton />
          <div className="text-right leading-tight tabular">
            <div className="text-sm font-semibold">{now.toLocaleTimeString('id-ID')}</div>
            <div className="text-xs text-muted">
              {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}
