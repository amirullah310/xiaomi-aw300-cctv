import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleSlash, Loader2, X, XCircle } from 'lucide-react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cx(
        'rounded-2xl border border-line bg-card/80 shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset] backdrop-blur',
        className,
      )}
    >
      {children}
    </section>
  )
}

export function CardHeader({
  icon,
  title,
  subtitle,
  action,
}: {
  icon?: ReactNode
  title: string
  subtitle?: ReactNode
  action?: ReactNode
}) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">{icon}</span>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  )
}

export type Status = 'good' | 'warning' | 'critical' | 'idle'

const statusStyle: Record<Status, { cls: string; Icon: typeof CheckCircle2 }> = {
  good: { cls: 'text-good bg-good/10 border-good/25', Icon: CheckCircle2 },
  warning: { cls: 'text-warning bg-warning/10 border-warning/25', Icon: AlertTriangle },
  critical: { cls: 'text-critical bg-critical/10 border-critical/30', Icon: XCircle },
  idle: { cls: 'text-muted bg-white/5 border-line', Icon: CircleSlash },
}

/** Status selalu tampil dengan ikon + teks, tidak hanya warna. */
export function StatusPill({ status, label, detail }: { status: Status; label: string; detail?: string }) {
  const { cls, Icon } = statusStyle[status]
  return (
    <span
      className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', cls)}
      title={detail}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="text-ink">{label}</span>
      {detail && <span className="hidden text-ink-2 lg:inline">· {detail}</span>}
    </span>
  )
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
  pending,
  label,
}: {
  value: T | undefined
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
  disabled?: boolean
  pending?: boolean
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-line bg-black/30 p-1">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={active}
            disabled={disabled || pending}
            onClick={() => !active && onChange(o.value)}
            className={cx(
              'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition',
              active ? 'bg-accent text-white shadow-sm' : 'text-ink-2 hover:bg-white/5 hover:text-ink',
              (disabled || pending) && 'cursor-not-allowed opacity-60',
            )}
          >
            {active && pending ? <Loader2 className="size-3.5 animate-spin" /> : o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  disabled,
  pending,
  label,
}: {
  checked: boolean | undefined
  onChange: (v: boolean) => void
  disabled?: boolean
  pending?: boolean
  label: string
}) {
  return (
    <button
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled || pending || checked === undefined}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition',
        checked ? 'border-accent bg-accent' : 'border-line-strong bg-white/10',
        (disabled || pending || checked === undefined) && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        className={cx(
          'grid size-4.5 place-items-center rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-5.5' : 'translate-x-0.5',
        )}
      >
        {pending && <Loader2 className="size-3 animate-spin text-accent" />}
      </span>
    </button>
  )
}

export function Button({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  title,
  className,
  pressed,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'ghost' | 'primary' | 'danger' | 'subtle'
  disabled?: boolean
  title?: string
  className?: string
  /** Tombol on/off: diumumkan ke pembaca layar sebagai aria-pressed. */
  pressed?: boolean
}) {
  const styles = {
    ghost: 'border-line bg-white/5 text-ink hover:bg-white/10',
    subtle: 'border-transparent bg-transparent text-ink-2 hover:bg-white/5 hover:text-ink',
    primary: 'border-accent bg-accent text-white hover:brightness-110',
    danger: 'border-critical/60 bg-critical text-white hover:brightness-110',
  }[variant]
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={pressed}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
        styles,
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ toast */

type Toast = { id: number; kind: 'good' | 'critical'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {})

export function useToast() {
  return useContext(ToastCtx)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, kind, text }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex max-w-sm items-start gap-2 rounded-xl border border-line-strong bg-card-2 px-4 py-3 text-sm shadow-2xl"
          >
            {t.kind === 'good' ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good" />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-critical" />
            )}
            <span className="text-ink">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ----------------------------------------------------------------- dialog */

export function Dialog({
  open,
  onClose,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={cx(
          'relative w-full rounded-2xl border border-line-strong bg-card-2 shadow-2xl',
          wide ? 'max-w-5xl' : 'max-w-md',
        )}
      >
        <button
          onClick={onClose}
          aria-label="Tutup"
          className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-white/10 hover:text-ink"
        >
          <X className="size-4" />
        </button>
        {children}
      </div>
    </div>
  )
}

export function timeAgo(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 60) return `${s} dtk lalu`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} mnt lalu`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} jam lalu`
  return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export const hhmm = (ms: number) =>
  new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
