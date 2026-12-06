import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Check,
  Clock3,
  HardDrive,
  History,
  Layers,
  Pencil,
  Play,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import type { HistorySummary, LayoutProfile } from '../../../shared/types'
import { useAppStore } from '../store'
import { formatTime } from '../lib/format'
import { Badge, Button, IconButton, Modal, SectionTitle, Switch } from './ui'

function shortDevice(device: string): string {
  return device.replace(/^\\\\\.\\/, '')
}

function sourceLabel(source: HistorySummary['source']): string {
  if (source === 'auto') return '自动'
  if (source === 'undo') return '撤销前'
  return '手动'
}

export function LayoutDetails({ layout }: { layout: LayoutProfile }): ReactNode {
  const busy = useAppStore((state) => state.busy)
  const history = useAppStore((state) => state.history)
  const prepareApply = useAppStore((state) => state.prepareApply)
  const loadHistory = useAppStore((state) => state.loadHistory)
  const undo = useAppStore((state) => state.undo)
  const rename = useAppStore((state) => state.rename)
  const remove = useAppStore((state) => state.remove)
  const toggleAutoSwitch = useAppStore((state) => state.toggleAutoSwitch)

  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(layout.name)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyId, setHistoryId] = useState<string | null>(null)

  useEffect(() => {
    setEditing(false)
    setName(layout.name)
  }, [layout.id, layout.name])

  useEffect(() => {
    if (historyOpen && !historyId && history.length > 0) {
      setHistoryId(history[0].id)
    }
  }, [history, historyId, historyOpen])

  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-white/5 bg-[#0d1320]/60">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">
            布局信息
          </span>
          <Badge tone={layout.autoSwitch ? 'success' : 'default'}>
            {layout.autoSwitch ? '自动切换候选' : '手动'}
          </Badge>
        </div>

        <div className="space-y-2">
          <Button
            variant="primary"
            className="w-full"
            disabled={busy}
            onClick={() => void prepareApply(layout.id)}
          >
            <Play className="h-4 w-4" />
            应用此布局
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            disabled={busy}
            onClick={() => void undo()}
          >
            <Undo2 className="h-4 w-4" />
            撤销上次应用
          </Button>
          <Button
            variant="ghost"
            className="w-full"
            disabled={busy}
            onClick={() => {
              setHistoryId(null)
              setHistoryOpen(true)
              void loadHistory()
            }}
          >
            <History className="h-4 w-4" />
            撤销历史
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-white/5 bg-white/[0.03] px-2 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500">
              <Layers className="h-3 w-3" />
              图标
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-100">{layout.icons.length}</div>
          </div>
          <div className="rounded-lg border border-white/5 bg-white/[0.03] px-2 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500">
              <HardDrive className="h-3 w-3" />
              显示器
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-100">
              {layout.snapshot.monitors.length}
            </div>
          </div>
          <div className="rounded-lg border border-white/5 bg-white/[0.03] px-2 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500">
              <Clock3 className="h-3 w-3" />
              更新
            </div>
            <div className="mt-1 truncate text-[11px] font-medium text-slate-200">
              {formatTime(layout.updatedAt)}
            </div>
          </div>
        </div>

        <SectionTitle>名称</SectionTitle>
        {editing ? (
          <div className="flex items-center gap-1.5">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-blue-400/30 bg-white/5 px-2.5 text-xs text-slate-100 outline-none"
              autoFocus
            />
            <IconButton
              label="保存名称"
              disabled={busy || !name.trim()}
              onClick={() => {
                void rename(layout.id, name)
                setEditing(false)
              }}
            >
              <Check className="h-4 w-4 text-emerald-300" />
            </IconButton>
            <IconButton label="取消" onClick={() => { setEditing(false); setName(layout.name) }}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-100">
              {layout.name}
            </div>
            <IconButton label="重命名" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton label="删除布局" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        )}
        {layout.description ? (
          <p className="mt-2 text-[11px] leading-5 text-slate-500">{layout.description}</p>
        ) : null}

        <SectionTitle>自动切换</SectionTitle>
        <div className="flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2.5">
          <div className="pr-3">
            <div className="text-xs font-medium text-slate-200">用于自动切换</div>
            <div className="mt-0.5 text-[10px] leading-4 text-slate-500">
              当显示器拓扑匹配时自动应用（M3 生效）
            </div>
          </div>
          <Switch
            checked={layout.autoSwitch}
            disabled={busy}
            label="用于自动切换"
            onChange={(checked) => void toggleAutoSwitch(layout.id, checked)}
          />
        </div>

        <SectionTitle>显示器拓扑</SectionTitle>
        <div className="space-y-1.5">
          {layout.snapshot.monitors.map((monitor) => (
            <div
              key={monitor.device}
              className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-medium text-slate-200">
                  {shortDevice(monitor.device)}
                </span>
                {monitor.primary ? <Badge tone="primary">主屏</Badge> : null}
              </div>
              <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500">
                <span>{monitor.rect.width} × {monitor.rect.height}</span>
                <span>DPI {monitor.dpi}</span>
                <span>{monitor.scale}×</span>
              </div>
            </div>
          ))}
        </div>

        <SectionTitle>捕获信息</SectionTitle>
        <div className="space-y-1.5 text-[10px] text-slate-500">
          <div className="flex justify-between gap-3">
            <span>创建时间</span>
            <span className="text-slate-400">{formatTime(layout.createdAt)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>布局 ID</span>
            <span className="mono truncate text-slate-400">{layout.id.slice(0, 8)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>拓扑哈希</span>
            <span className="mono truncate text-slate-400">{layout.topology.hash}</span>
          </div>
        </div>
      </div>

      <Modal
        open={historyOpen}
        title="撤销历史"
        subtitle="选择要恢复的桌面快照。恢复前会先保存当前桌面状态，之后仍可撤销。"
        onClose={() => setHistoryOpen(false)}
        width="max-w-xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setHistoryOpen(false)}>取消</Button>
            <Button
              variant="primary"
              disabled={busy || !historyId}
              onClick={() => {
                if (!historyId) return
                void (async () => {
                  await undo(historyId)
                  setHistoryOpen(false)
                })()
              }}
            >
              <Undo2 className="h-4 w-4" />
              恢复选中快照
            </Button>
          </>
        }
      >
        {history.length === 0 ? (
          <p className="text-xs leading-6 text-slate-400">
            还没有撤销记录。应用布局或自动切换后会在这里生成快照。
          </p>
        ) : (
          <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
            {history.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setHistoryId(entry.id)}
                className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                  historyId === entry.id
                    ? 'border-blue-400/50 bg-blue-400/10'
                    : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-100">
                    {formatTime(entry.createdAt)}
                  </span>
                  <Badge tone={entry.source === 'auto' ? 'success' : entry.source === 'undo' ? 'warning' : 'primary'}>
                    {sourceLabel(entry.source)}
                  </Badge>
                </div>
                <div className="mt-1 truncate text-[11px] text-slate-400">
                  {entry.layoutName ?? '桌面快照'}
                  {entry.note ? ` · ${entry.note}` : ''}
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  {entry.iconCount} 个图标 · {entry.monitorCount} 台显示器
                </div>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={deleteOpen}
        title={`删除「${layout.name}」？`}
        subtitle="只删除布局记录，不会移动或删除任何桌面文件。"
        onClose={() => setDeleteOpen(false)}
        width="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>取消</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                void remove(layout.id)
                setDeleteOpen(false)
              }}
            >
              <Trash2 className="h-4 w-4" />
              删除布局
            </Button>
          </>
        }
      >
        <p className="text-xs leading-6 text-slate-400">
          删除后无法从此列表恢复；应用前保存的撤销快照仍然保留在数据目录中。
        </p>
      </Modal>
    </aside>
  )
}
