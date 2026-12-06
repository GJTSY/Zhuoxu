import type { ReactNode } from 'react'
import { Gamepad2, LayoutGrid, Monitor, Settings } from 'lucide-react'
import { useAppStore } from '../store'
import { describeTopology } from '../lib/format'
import { Badge, IconButton, Switch } from './ui'

function Logo(): ReactNode {
  return (
    <div className="relative grid h-7 w-7 grid-cols-3 gap-[3px] rounded-lg border border-blue-400/20 bg-blue-500/10 p-[5px]">
      {Array.from({ length: 9 }).map((_, index) => (
        <span
          key={index}
          className={
            index === 4
              ? 'rounded-[2px] bg-blue-300 shadow-[0_0_8px_rgba(147,197,253,0.8)]'
              : 'rounded-[2px] bg-slate-500/70'
          }
        />
      ))}
    </div>
  )
}

export function TopBar(): ReactNode {
  const status = useAppStore((state) => state.status)
  const settings = useAppStore((state) => state.settings)
  const busy = useAppStore((state) => state.busy)
  const saveSettings = useAppStore((state) => state.saveSettings)
  const openSettings = useAppStore((state) => state.openSettings)
  const openSnake = useAppStore((state) => state.openSnake)

  const autoSwitch = settings?.autoSwitch ?? false

  return (
    <header className="app-drag flex h-10 shrink-0 items-center gap-4 border-b border-white/5 bg-[#0b0f17]/80 pl-4 pr-[150px] backdrop-blur-xl">
      <div className="flex items-center gap-2.5">
        <Logo />
        <div className="leading-none">
          <div className="text-[13px] font-semibold tracking-wide text-slate-100">桌序</div>
          <div className="mt-1 text-[10px] tracking-[0.14em] text-slate-500">ZHUOXU</div>
        </div>
      </div>

      <div className="h-4 w-px bg-white/10" />

      <Badge tone="default" className="app-no-drag">
        <Monitor className="h-3 w-3" />
        {describeTopology(status?.topology)}
      </Badge>

      <div className="ml-auto flex items-center gap-2">
        <div className="app-no-drag flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
          <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
          <span className="text-[11px] text-slate-400">自动切换</span>
          <Switch
            checked={autoSwitch}
            disabled={busy || !settings}
            label="自动切换"
            onChange={(checked) => void saveSettings({ autoSwitch: checked })}
          />
        </div>
        <IconButton label="贪吃蛇" className="app-no-drag" onClick={() => openSnake(true)}>
          <Gamepad2 className="h-4 w-4 text-cyan-300" />
        </IconButton>
        <IconButton label="设置" className="app-no-drag" onClick={() => openSettings(true)}>
          <Settings className="h-4 w-4" />
        </IconButton>
      </div>
    </header>
  )
}
