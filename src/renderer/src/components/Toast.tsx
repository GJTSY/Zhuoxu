import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { useAppStore } from '../store'
import { cn } from '../lib/cn'

const styles = {
  success: 'border-emerald-400/20 bg-emerald-500/12 text-emerald-100',
  error: 'border-rose-400/20 bg-rose-500/12 text-rose-100',
  info: 'border-blue-400/20 bg-blue-500/12 text-blue-100'
}

const icons = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info
}

export function Toast(): ReactNode {
  const toast = useAppStore((state) => state.toast)
  const clearToast = useAppStore((state) => state.clearToast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => clearToast(), 4200)
    return () => window.clearTimeout(timer)
  }, [toast, clearToast])

  if (!toast) return null
  const Icon = icons[toast.type]

  return (
    <div className="app-no-drag pointer-events-none fixed bottom-10 right-5 z-[70]">
      <div
        className={cn(
          'pointer-events-auto flex max-w-sm items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-5 shadow-2xl backdrop-blur-xl',
          styles[toast.type]
        )}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{toast.message}</span>
      </div>
    </div>
  )
}
