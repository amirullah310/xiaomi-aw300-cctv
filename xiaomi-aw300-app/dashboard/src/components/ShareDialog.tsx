import { useEffect, useState } from 'react'
import { Check, Copy, QrCode, Share2, Wifi } from 'lucide-react'
import QRCode from 'qrcode'
import { paths, usePoll } from '../api'
import type { AccessInfo } from '../api'
import { Dialog, cx } from './ui'

/** Tombol "Bagikan" + dialog berisi alamat LAN dan QR code, untuk dibuka perangkat lain di lab. */
export function ShareButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white/5 px-3 py-1.5 text-xs font-medium text-ink hover:bg-white/10"
        title="Bagikan akses ke perangkat lain di Wi-Fi yang sama"
      >
        <Share2 className="size-3.5" /> Bagikan
      </button>
      <Dialog open={open} onClose={() => setOpen(false)}>
        <ShareBody />
      </Dialog>
    </>
  )
}

function ShareBody() {
  const { data } = usePoll<AccessInfo>(paths.access, 30000)
  const urls = data?.urls ?? []
  const [url, setUrl] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // Pilih alamat pertama begitu tersedia; biarkan pengguna ganti kalau ada beberapa interface.
  useEffect(() => {
    if (!url && urls.length) setUrl(urls[0])
  }, [urls, url])

  useEffect(() => {
    if (!url) return
    QRCode.toDataURL(url, { margin: 1, width: 320 }).then(setQr).catch(() => setQr(null))
  }, [url])

  const copy = () => {
    if (!url) return
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className="p-6">
      <div className="mb-1 flex items-center gap-2 text-base font-semibold">
        <QrCode className="size-5 text-accent" /> Buka di perangkat lain
      </div>
      <p className="mb-5 text-sm text-muted">
        Sambungkan perangkat ke Wi-Fi yang sama, lalu pindai QR atau ketik alamat ini di browser. Tanpa akun, tanpa aplikasi.
      </p>

      {urls.length === 0 ? (
        <div className="rounded-xl border border-line bg-black/20 p-4 text-center text-sm text-muted">
          Alamat jaringan belum terbaca. Pastikan laptop tersambung ke Wi-Fi.
        </div>
      ) : (
        <>
          <div className="grid place-items-center">
            <div className="rounded-2xl bg-white p-3">
              {qr ? <img src={qr} alt="QR code alamat dashboard" className="size-48" /> : <div className="size-48 animate-pulse rounded bg-black/10" />}
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg border border-line bg-black/30 px-3 py-2 text-sm text-ink">{url}</code>
            <button
              onClick={copy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white/5 px-3 py-2 text-sm font-medium hover:bg-white/10"
              title="Salin alamat"
            >
              {copied ? <Check className="size-4 text-good" /> : <Copy className="size-4" />}
              {copied ? 'Tersalin' : 'Salin'}
            </button>
          </div>

          {urls.length > 1 && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted">
                <Wifi className="size-3.5" /> Beberapa jaringan terdeteksi — pilih yang sesuai Wi-Fi kamera:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {urls.map((u) => (
                  <button
                    key={u}
                    onClick={() => setUrl(u)}
                    className={cx(
                      'rounded-lg border px-2.5 py-1 text-xs font-medium transition',
                      u === url ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:text-ink',
                    )}
                  >
                    {u.replace('http://', '')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
