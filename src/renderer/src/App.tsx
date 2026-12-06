import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { History, LayoutGrid, Plus, Sparkles } from 'lucide-react'
import { useAppStore } from './store'
import { TopBar } from './components/TopBar'
import { Sidebar } from './components/Sidebar'
import { Preview } from './components/Preview'
import { LayoutDetails } from './components/LayoutDetails'
import { CaptureDialog, ApplyDialog, SettingsDialog } from './components/Dialogs'
import { SnakeSetup } from './snake/SnakeSetup'
import { Toast } from './components/Toast'
import { Badge, Button } from './components/ui'
import { formatTime, topologyLabel } from './lib/format'

function LogoMark({ size = 'large' }: { size?: 'large' }): ReactNode {
  void size
  return (
    <div className="relative grid h-14 w-14 grid-cols-3 gap-1 rounded-2xl border border-blue-400/20 bg-blue-500/10 p-2 shadow-[0_0_60px_-15px_rgba(59,130,246,0.7)]">
      {Array.from({ length: 9 }).map((_, index) => (
        <span
          key={index}
          className={
            index === 4
              ? 'rounded-[3px] bg-blue-300 shadow-[0_0_10px_rgba(147,197,253,0.9)]'
              : 'rounded-[3px] bg-slate-500/60'
          }
        />
      ))}
    </div>
  )
}

function LoadingScreen(): ReactNode {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 bg-[#0b0f17]">
      <LogoMark />
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" />
        正在读取桌面布局…
      </div>
    </div>
  )
}

function EmptyState(): ReactNode {
  const openCapture = useAppStore((state) => state.openCapture)
  const captureLegacy = useAppStore((state) => state.captureLegacy)
  const busy = useAppStore((state) => state.busy)

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-8">
      <div className="flex max-w-md flex-col items-center text-center">
        <LogoMark />
        <h1 className="mt-5 text-xl font-semibold text-slate-100">还没有布局</h1>
        <p className="mt-2 text-xs leading-6 text-slate-500">
          抓取当前桌面，把图标位置保存下来。之后切换显示器模式时，可以一键恢复。
        </p>
        <div className="mt-5 flex items-center gap-2">
          <Button variant="primary" disabled={busy} onClick={() => openCapture(true)}>
            <Plus className="h-4 w-4" />
            抓取当前布局
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => void captureLegacy()}>
            <History className="h-4 w-4" />
            导入旧版快照
          </Button>
        </div>
        <div className="mt-6 flex items-center gap-2 text-[10px] text-slate-600">
          <Sparkles className="h-3 w-3" />
          只读取图标显示名称和坐标，不读取文件内容
        </div>
      </div>
    </div>
  )
}

function StatusBar(): ReactNode {
  const status = useAppStore((state) => state.status)
  const settings = useAppStore((state) => state.settings)
  const backend = status?.backend ?? 'unavailable'
  const backendLabel = backend === 'win32' ? 'Win32 后端' : backend === 'mock' ? '演示后端' : '后端不可用'
  const backendTone = backend === 'win32' ? 'success' : backend === 'mock' ? 'warning' : 'danger'
  const iconCount = status?.snapshot?.items.length ?? 0
  const monitorCount = status?.topology?.monitorCount ?? 0

  return (
    <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-white/5 bg-[#0b0f17]/80 px-4 text-[10px] text-slate-500">
      <Badge tone={backendTone} className="px-1.5 py-0 text-[10px]">
        {backendLabel}
      </Badge>
      <span>{iconCount} 个图标</span>
      <span>{monitorCount} 台显示器</span>
      <span className="text-slate-700">|</span>
      <span>API {settings?.apiEnabled ? '已启用' : '关闭'}</span>
      <span>MCP 可安装</span>
      <span className="ml-auto">v{status?.appVersion ?? '0.1.0'}</span>
      <span className="mono">{status?.helperVersion ?? '—'}</span>
    </footer>
  )
}

export default function App(): ReactNode {
  const bootstrapped = useAppStore((state) => state.bootstrapped)
  const bootstrap = useAppStore((state) => state.bootstrap)
  const refresh = useAppStore((state) => state.refresh)
  const layouts = useAppStore((state) => state.layouts)
  const selectedId = useAppStore((state) => state.selectedId)
  const status = useAppStore((state) => state.status)

  useEffect(() => {
    void bootstrap()
    const offLayouts = window.zhuoxu?.onLayoutsChanged(() => {
      void refresh()
    })
    const offStatus = window.zhuoxu?.onStatusChanged(() => {
      void refresh()
    })
    return () => {
      offLayouts?.()
      offStatus?.()
    }
  }, [bootstrap, refresh])

  if (!bootstrapped) return <LoadingScreen />

  const selected = layouts.find((layout) => layout.id === selectedId) ?? layouts[0] ?? null

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <div className="flex min-h-0 flex-1">
              <section className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <LayoutGrid className="h-4 w-4 text-blue-300" />
                      <h1 className="truncate text-lg font-semibold text-slate-100">{selected.name}</h1>
                      <Badge tone={selected.topology.monitorCount >= 2 ? 'primary' : 'default'}>
                        {topologyLabel(selected.topology)}
                      </Badge>
                      {selected.autoSwitch ? <Badge tone="success">自动</Badge> : null}
                    </div>
                    <p className="mt-1 text-[11px] leading-5 text-slate-500">
                      {selected.description || `捕获于 ${formatTime(selected.updatedAt)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[10px] text-slate-600">
                    <span>{selected.icons.length} 个图标</span>
                    <span>·</span>
                    <span>{selected.snapshot.monitors.length} 台显示器</span>
                  </div>
                </div>
                <Preview layout={selected} currentTopology={status?.topology} />
              </section>
              <LayoutDetails layout={selected} />
            </div>
          ) : (
            <EmptyState />
          )}
          <StatusBar />
        </main>
      </div>

      <CaptureDialog />
      <ApplyDialog />
      <SettingsDialog />
      <SnakeSetup />
      <Toast />
    </div>
  )
}
