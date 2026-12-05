import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { History, Plus, Search, Sparkles } from 'lucide-react'
import { useAppStore } from '../store'
import { formatTime, topologyLabel } from '../lib/format'
import { cn } from '../lib/cn'
import { Badge, Button } from './ui'

export function Sidebar(): ReactNode {
  const layouts = useAppStore((state) => state.layouts)
  const selectedId = useAppStore((state) => state.selectedId)
  const busy = useAppStore((state) => state.busy)
  const select = useAppStore((state) => state.select)
  const openCapture = useAppStore((state) => state.openCapture)
  const captureLegacy = useAppStore((state) => state.captureLegacy)
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase('zh-CN')
    if (!keyword) return layouts
    return layouts.filter((layout) =>
      `${layout.name} ${layout.description}`.toLocaleLowerCase('zh-CN').includes(keyword)
    )
  }, [layouts, query])

  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-r border-white/5 bg-[#0d1320]/70">
      <div className="space-y-3 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-slate-200">布局</span>
            <Badge tone="default">{layouts.length}</Badge>
          </div>
          <span className="text-[10px] tracking-wider text-slate-600">LAYOUTS</span>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索布局"
            className="h-8 w-full rounded-lg border border-white/10 bg-white/5 pl-8 pr-3 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-blue-400/40 focus:bg-white/[0.07]"
          />
        </div>

        <Button
          variant="primary"
          className="w-full"
          disabled={busy}
          onClick={() => openCapture(true)}
        >
          <Plus className="h-4 w-4" />
          抓取当前布局
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {filtered.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 px-4 text-center">
            <Sparkles className="h-5 w-5 text-slate-600" />
            <div className="text-xs text-slate-500">
              {layouts.length === 0 ? '还没有布局' : '没有匹配的布局'}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            {filtered.map((layout) => {
              const selected = layout.id === selectedId
              return (
                <button
                  key={layout.id}
                  onClick={() => select(layout.id)}
                  className={cn(
                    'group w-full rounded-xl border px-3 py-3 text-left transition',
                    selected
                      ? 'border-blue-400/30 bg-blue-500/10 shadow-[inset_0_0_0_1px_rgba(96,165,250,0.08)]'
                      : 'border-transparent bg-transparent hover:border-white/10 hover:bg-white/[0.04]'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-slate-100">
                        {layout.name}
                      </div>
                      <div className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                        {layout.description || '桌面图标布局'}
                      </div>
                    </div>
                    {layout.autoSwitch ? (
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                    ) : null}
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge tone={layout.topology.monitorCount >= 2 ? 'primary' : 'default'}>
                      {topologyLabel(layout.topology)}
                    </Badge>
                    <Badge tone="default">{layout.icons.length} 图标</Badge>
                    <span className="ml-auto text-[10px] text-slate-600">
                      {formatTime(layout.updatedAt)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="border-t border-white/5 p-3">
        <Button
          variant="ghost"
          className="w-full justify-start text-xs"
          disabled={busy}
          onClick={() => void captureLegacy()}
        >
          <History className="h-3.5 w-3.5" />
          导入旧版快照
        </Button>
      </div>
    </aside>
  )
}
