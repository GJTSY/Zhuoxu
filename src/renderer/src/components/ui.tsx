import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../lib/cn'

export type BadgeTone = 'default' | 'primary' | 'success' | 'warning' | 'danger'

const badgeTones: Record<BadgeTone, string> = {
  default: 'border-white/10 bg-white/5 text-slate-300',
  primary: 'border-blue-400/20 bg-blue-500/15 text-blue-200',
  success: 'border-emerald-400/20 bg-emerald-500/15 text-emerald-200',
  warning: 'border-amber-400/20 bg-amber-500/15 text-amber-200',
  danger: 'border-rose-400/20 bg-rose-500/15 text-rose-200'
}

export function Badge({
  children,
  tone = 'default',
  className
}: {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}): ReactNode {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5',
        badgeTones[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'border border-blue-400/30 bg-blue-500 text-white shadow-[0_10px_30px_-12px_rgba(59,130,246,0.9)] hover:bg-blue-400 disabled:bg-blue-500/50',
  secondary:
    'border border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 disabled:text-slate-500',
  ghost: 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200',
  danger:
    'border border-rose-400/20 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 disabled:text-rose-200/50'
}

export function Button({
  children,
  variant = 'secondary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
}): ReactNode {
  return (
    <button
      className={cn(
        'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-[13px] font-medium transition disabled:cursor-not-allowed',
        buttonVariants[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function IconButton({
  children,
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  label: string
}): ReactNode {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-40',
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function Switch({
  checked,
  onChange,
  disabled,
  label
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
}): ReactNode {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full border transition',
        checked ? 'border-blue-400/40 bg-blue-500' : 'border-white/10 bg-slate-700/80',
        disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-all',
          checked ? 'left-[18px]' : 'left-0.5'
        )}
      />
    </button>
  )
}

export function Modal({
  open,
  title,
  subtitle,
  children,
  footer,
  onClose,
  width = 'max-w-2xl'
}: {
  open: boolean
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  width?: string
}): ReactNode {
  if (!open) return null
  return (
    <div
      className="app-no-drag fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'glass flex max-h-[86vh] w-full flex-col overflow-hidden rounded-2xl shadow-2xl',
          width
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/5 px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-100">{title}</h2>
            {subtitle ? <p className="mt-1 text-xs leading-5 text-slate-400">{subtitle}</p> : null}
          </div>
          <IconButton label="关闭" onClick={onClose}>
            <span className="text-lg leading-none">×</span>
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-white/5 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function Field({
  label,
  hint,
  children
}: {
  label: string
  hint?: string
  children: ReactNode
}): ReactNode {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] leading-4 text-slate-500">{hint}</span> : null}
    </label>
  )
}

export function SectionTitle({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="mb-2 mt-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500 first:mt-0">
      {children}
    </div>
  )
}

export function SettingsRow({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: ReactNode
}): ReactNode {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-white/5 py-3 last:border-none">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-slate-200">{title}</div>
        {description ? <div className="mt-0.5 text-[11px] leading-4 text-slate-500">{description}</div> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
