import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraSummary = {
  id: string
  name: string
  model: string
  ip: string
  stream: string
  stream_configured: boolean
  /** Kamera multi-lensa: lensa yang bisa dipilih (kosong = kamera biasa). */
  lenses: { id: string; name: string }[]
  lens: string | null
  online: boolean
  fps: number
  width: number
  height: number
  yolo_fps: number
  counts: Record<string, number>
  controls: { supported: boolean; online: boolean }
}

export type System = {
  go2rtc: { running: boolean }
  yolo: { device: string; gpu: boolean; model: string; enabled: boolean }
  cameras: CameraSummary[]
  time: number
}

export type CameraValues = {
  night_vision?: number
  recording?: number
  indicator?: boolean
  alarm_auto?: boolean
  motion?: boolean
}

export type CameraState = {
  online: boolean
  supported: boolean
  values: CameraValues
  updated_at: number
  error?: string
}

export type YoloConfig = {
  enabled: boolean
  conf: number
  classes: string[]
  save_snapshots: boolean
  save_class: string
  cooldown: number
}

export type YoloState = {
  config: YoloConfig
  device: string
  model: string
  class_names: string[]
}

/** counts = null: tidak ada data di menit itu (server belum jalan / YOLO mati). */
export type HistoryPoint = { t: number; counts: Record<string, number> | null }

export type Snapshot = { name: string; url: string; size: number; time: number; label: string; camera: string }
export type Snapshots = { items: Snapshot[]; total: number; today: number }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = (await res.json()).detail ?? detail
    } catch { /* bukan JSON */ }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

const cam = (id: string) => `/api/cameras/${encodeURIComponent(id)}`

export const api = {
  streamUrl: (id: string, k: number) => `${cam(id)}/stream.mjpeg?k=${k}`,
  frameUrl: (id: string, k: number) => `${cam(id)}/frame.jpg?k=${k}`,
  setCamera: (id: string, name: keyof CameraValues, value: number | boolean) =>
    request<CameraState>(`${cam(id)}/props/${name}`, { method: 'PUT', body: JSON.stringify({ value }) }),
  alarm: (id: string, action: 'play' | 'stop') =>
    request<{ ok: boolean }>(`${cam(id)}/alarm/${action}`, { method: 'POST' }),
  /** Kirim SDP offer WebRTC (audio), terima SDP answer dari go2rtc lewat server. */
  webrtc: async (id: string, offer: string) => {
    const res = await fetch(`${cam(id)}/webrtc`, { method: 'POST', headers: { 'Content-Type': 'application/sdp' }, body: offer })
    if (!res.ok) {
      let detail = res.statusText
      try {
        detail = (await res.json()).detail ?? detail
      } catch { /* bukan JSON */ }
      throw new Error(detail)
    }
    return res.text()
  },
  setLens: (id: string, lens: string) =>
    request<{ lens: string; stream: string }>(`${cam(id)}/lens/${encodeURIComponent(lens)}`, { method: 'PUT' }),
  snapshot: (id: string) => request<{ name: string; url: string }>(`${cam(id)}/snapshot`, { method: 'POST' }),
  setYolo: (cfg: YoloConfig) =>
    request<YoloState>('/api/yolo', { method: 'PUT', body: JSON.stringify(cfg) }),
  deleteSnapshot: (name: string) =>
    request<{ ok: boolean }>(`/api/snapshots/${encodeURIComponent(name)}`, { method: 'DELETE' }),
}

export const paths = {
  state: (id: string) => `${cam(id)}/state`,
  history: (id: string) => `${cam(id)}/history?minutes=30`,
  snapshots: (id: string | null, limit: number) =>
    `/api/snapshots?limit=${limit}${id ? `&camera=${encodeURIComponent(id)}` : ''}`,
}

/** GET berkala. `reload()` memaksa ambil ulang sekarang. path null = tidak polling. */
export function usePoll<T>(path: string | null, intervalMs: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    if (!path) return
    try {
      setData(await request<T>(path))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [path])

  useEffect(() => {
    setData(null)
    if (!path) return
    let alive = true
    const tick = async () => {
      await load()
      if (alive) timer.current = window.setTimeout(tick, intervalMs)
    }
    tick()
    return () => {
      alive = false
      window.clearTimeout(timer.current)
    }
  }, [path, load, intervalMs])

  return { data, error, reload: load, setData }
}
