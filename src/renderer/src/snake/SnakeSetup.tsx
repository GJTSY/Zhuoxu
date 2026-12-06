import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Gamepad2, Play, ShieldAlert } from 'lucide-react'
import type { SnakeConfig, SnakeMode, SnakeSetupPlan, SnakeSpeed } from '../../../shared/types'
import { useAppStore } from '../store'
import { Badge, Button, Modal, SectionTitle } from '../components/ui'

const lengths = [8, 12, 16]
const speeds: Array<{ id: SnakeSpeed; label: string; detail: string }> = [
  { id: 'relaxed', label: '轻松', detail: '190ms' },
  { id: 'normal', label: '标准', detail: '140ms' },
  { id: 'hard', label: '挑战', detail: '100ms' }
]

function parkingLabel(mode: SnakeSetupPlan['parkingMode']): string {
  if (mode === 'other-monitor') return '临时停到其它屏'
  if (mode === 'same-monitor') return '同屏右侧停车'
  return '空屏，无需停车'
}

export function SnakeSetup(): ReactNode {
  const open = useAppStore((state) => state.snakeOpen)
  const openSnake = useAppStore((state) => state.openSnake)
  const busy = useAppStore((state) => state.busy)
  const showToast = useAppStore((state) => state.showToast)
  const [mode, setMode] = useState<SnakeMode>('classic')
  const [length, setLength] = useState(12)
  const [speed, setSpeed] = useState<SnakeSpeed>('normal')
  const [plan, setPlan] = useState<SnakeSetupPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setPlanning(true)
    const config: SnakeConfig = { mode, length, speed }
    const timer = setTimeout(() => {
      void window.zhuoxu.planSnake(config)
        .then((result) => {
          if (!cancelled) setPlan(result)
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setPlan(null)
            showToast(error instanceof Error ? error.message : String(error), 'error')
          }
        })
        .finally(() => {
          if (!cancelled) setPlanning(false)
        })
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, mode, length, speed, showToast])

  const start = async (): Promise<void> => {
    if (!plan?.ok || starting) return
    setStarting(true)
    try {
      const result = await window.zhuoxu.startSnake({ mode, length, speed })
      openSnake(false)
      showToast(`贪吃蛇开始：${result.state.length} 节，${result.state.speedMs}ms`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setStarting(false)
    }
  }

  return (
    <Modal
      open={open}
      title="贪吃蛇"
      subtitle="用真实桌面图标当蛇身。图标只是临时移动，退出后会恢复。"
      onClose={() => openSnake(false)}
      width="max-w-xl"
      footer={
        <>
          <span className="mr-auto text-[10px] text-slate-500">
            自动选择空闲屏；没有空屏时临时停车
          </span>
          <Button variant="ghost" onClick={() => openSnake(false)}>取消</Button>
          <Button
            variant="primary"
            disabled={busy || planning || starting || !plan?.ok}
            onClick={() => void start()}
          >
            <Play className="h-4 w-4" />
            {starting ? '正在布置…' : '开始游戏'}
          </Button>
        </>
      }
    >
      <div className="flex items-center gap-2">
        <Gamepad2 className="h-4 w-4 text-cyan-300" />
        <span className="text-xs font-medium text-slate-200">桌序贪吃蛇</span>
        <Badge tone="primary">M6</Badge>
        {plan ? (
          <Badge tone={plan.ok ? 'success' : 'danger'}>
            {plan.ok ? '可以开始' : '不可用'}
          </Badge>
        ) : null}
      </div>

      <SectionTitle>玩法</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMode('classic')}
          className={`rounded-xl border px-3 py-3 text-left transition ${
            mode === 'classic'
              ? 'border-cyan-400/50 bg-cyan-400/10'
              : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
          }`}
        >
          <div className="text-xs font-medium text-slate-100">经典短蛇</div>
          <div className="mt-1 text-[10px] leading-4 text-slate-500">8–16 节，边吃边长</div>
        </button>
        <button
          type="button"
          onClick={() => setMode('full')}
          className={`rounded-xl border px-3 py-3 text-left transition ${
            mode === 'full'
              ? 'border-cyan-400/50 bg-cyan-400/10'
              : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
          }`}
        >
          <div className="text-xs font-medium text-slate-100">全员长蛇</div>
          <div className="mt-1 text-[10px] leading-4 text-slate-500">全部图标排成一条长蛇</div>
        </button>
      </div>

      {mode === 'classic' ? (
        <>
          <SectionTitle>蛇长</SectionTitle>
          <div className="grid grid-cols-3 gap-2">
            {lengths.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setLength(value)}
                className={`rounded-xl border px-3 py-3 text-left transition ${
                  length === value
                    ? 'border-cyan-400/50 bg-cyan-400/10'
                    : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
                }`}
              >
                <div className="text-lg font-semibold tabular-nums text-slate-100">{value}</div>
                <div className="text-[10px] text-slate-500">节蛇身</div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-xl border border-cyan-400/15 bg-cyan-400/5 px-3 py-2 text-[10px] leading-5 text-slate-400">
          全员长蛇会把当前所有桌面图标排成蛇身，开始和退出时移动的图标最多。
        </div>
      )}

      <SectionTitle>速度</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        {speeds.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSpeed(item.id)}
            className={`rounded-xl border px-3 py-2.5 text-left transition ${
              speed === item.id
                ? 'border-cyan-400/50 bg-cyan-400/10'
                : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
            }`}
          >
            <div className="text-xs font-medium text-slate-100">{item.label}</div>
            <div className="text-[10px] text-slate-500">{item.detail}</div>
          </button>
        ))}
      </div>

      <SectionTitle>游戏屏</SectionTitle>
      <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
        {planning ? (
          <div className="text-[11px] text-slate-500">正在读取桌面网格…</div>
        ) : plan?.playfield ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-100">{plan.playfield.device}</span>
              <Badge tone="default">{plan.playfield.columns} × {plan.playfield.rows} 格</Badge>
            </div>
            <div className="text-[10px] text-slate-500">
              停车方式：{parkingLabel(plan.parkingMode)}
              {plan.parkedCount > 0 ? ` · ${plan.parkedCount} 个图标` : ''}
            </div>
          </div>
        ) : (
          <div className="text-[11px] leading-5 text-rose-200">
            {plan?.message ?? '无法读取游戏屏信息'}
          </div>
        )}
      </div>

      {plan?.warnings.length ? (
        <div className="mt-2 space-y-1">
          {plan.warnings.slice(0, 3).map((warning) => (
            <div key={warning} className="text-[10px] leading-4 text-amber-200/80">
              {warning}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="text-[10px] leading-5 text-slate-400">
          游戏会把蛇身和停车图标临时移动；退出或游戏结束会恢复原布局。
          请勿在游戏中断开显示器或强制结束进程；异常退出后下次启动会自动恢复。
        </div>
      </div>
    </Modal>
  )
}
