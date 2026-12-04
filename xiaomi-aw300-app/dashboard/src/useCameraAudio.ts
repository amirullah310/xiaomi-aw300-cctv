import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

export type AudioMode = 'off' | 'listen' | 'talk'
export type AudioStatus = 'idle' | 'connecting' | 'on' | 'error'

/** Tunggu ICE gathering selesai (go2rtc tidak memakai trickle ICE di endpoint ini). */
function gathered(pc: RTCPeerConnection, timeoutMs = 2000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check)
      clearTimeout(timer)
      resolve()
    }
    const check = () => pc.iceGatheringState === 'complete' && done()
    const timer = window.setTimeout(done, timeoutMs)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

/**
 * Suara kamera lewat WebRTC go2rtc.
 * - listen: terima audio kamera
 * - talk: terima audio kamera + kirim mikrofon ke speaker kamera
 * `streamKey` berubah (mis. ganti lensa) = sambung ulang ke stream baru.
 */
export function useCameraAudio(camId: string, streamKey: string) {
  const [mode, setMode] = useState<AudioMode>('off')
  const [status, setStatus] = useState<AudioStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const pc = useRef<RTCPeerConnection | null>(null)
  const mic = useRef<MediaStream | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const run = useRef(0) // id koneksi terakhir; koneksi lama yang selesai belakangan diabaikan

  const teardown = useCallback(() => {
    pc.current?.close()
    pc.current = null
    mic.current?.getTracks().forEach((t) => t.stop())
    mic.current = null
    if (audio.current) audio.current.srcObject = null
  }, [])

  const connect = useCallback(
    async (next: AudioMode) => {
      const id = ++run.current
      teardown()
      if (next === 'off') {
        setStatus('idle') // error terakhir dibiarkan supaya bisa ditampilkan
        return
      }
      setError(null)
      setStatus('connecting')
      try {
        if (!audio.current) audio.current = new Audio()
        audio.current.autoplay = true
        const peer = new RTCPeerConnection()
        pc.current = peer
        if (next === 'talk') {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('Mikrofon hanya bisa dipakai lewat http://localhost atau HTTPS')
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          })
          if (id !== run.current) {
            stream.getTracks().forEach((t) => t.stop())
            return
          }
          mic.current = stream
          peer.addTransceiver(stream.getAudioTracks()[0], { direction: 'sendrecv' })
        } else {
          peer.addTransceiver('audio', { direction: 'recvonly' })
        }
        peer.ontrack = (e) => {
          if (!audio.current) return
          audio.current.srcObject = e.streams[0] ?? new MediaStream([e.track])
          audio.current.play().catch(() => { /* diputar setelah interaksi berikutnya */ })
        }
        peer.onconnectionstatechange = () => {
          if (id !== run.current) return
          if (peer.connectionState === 'connected') setStatus('on')
          if (peer.connectionState === 'failed') {
            setStatus('error')
            setError('Koneksi audio terputus')
          }
        }
        await peer.setLocalDescription(await peer.createOffer())
        await gathered(peer)
        const answer = await api.webrtc(camId, peer.localDescription!.sdp)
        if (id !== run.current) return
        await peer.setRemoteDescription({ type: 'answer', sdp: answer })
      } catch (e) {
        if (id !== run.current) return
        teardown()
        const msg = e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Izin mikrofon ditolak browser'
          : (e as Error).message
        setError(msg)
        setMode('off')
      }
    },
    [camId, teardown],
  )

  // Sambung ulang saat mode atau stream (lensa) berubah; tutup saat komponen dilepas.
  useEffect(() => {
    connect(mode)
  }, [mode, streamKey, connect])
  useEffect(
    () => () => {
      run.current++
      teardown()
    },
    [teardown],
  )

  return { mode, setMode, status, error }
}
