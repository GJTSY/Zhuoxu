import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, Square, Trophy } from 'lucide-react'
import type { SnakeDirection, SnakeState } from '../../../shared/types'

const directionKeys: Record<string, SnakeDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right'
}

export function SnakeHud(): ReactNode {
  const [state, setState] = useState<SnakeState | null>(null)
  const [busy, setBusy] = useState(false)
  const stateRef = useRef<SnakeState | null>(null)
  const busyRef = useRef(false)
  stateRef.current = state
  busyRef.current = busy

  useEffect(() => {
    document.body.classList.add('snake-hud-body')
    void window.zhuoxu.getSnakeState().then(setState).catch(() => undefined)
    const off = window.zhuoxu.onSnakeState(setState)
    const onKeyDown = (event: KeyboardEvent): void => {
      const current = stateRef.current
      if (!current) return
      const direction = directionKeys[event.key]
      if (direction) {
        event.preventDefault()
        void window.zhuoxu.snakeInput(direction)
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (busyRef.current) return
        busyRef.current = true
        setBusy(true)
        void (async () => {
          try {
            const next = current.phase === 'paused'
              ? await window.zhuoxu.resumeSnake()
              : await window.zhuoxu.pauseSnake()
            setState(next)
          } finally {
            busyRef.current = false
            setBusy(false)
          }
        })()
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (busyRef.current) return
        busyRef.current = true
        setBusy(true)
        void window.zhuoxu.stopSnake().finally(() => {
          busyRef.current = false
          setBusy(false)
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      off()
      window.removeEventListener('keydown', onKeyDown)
      document.body.classList.remove('snake-hud-body')
    }
  }, [])

  const toggle = async (): Promise<void> => {
    if (!state || busy) return
    setBusy(true)
    try {
      const next = state.phase === 'paused'
        ? await window.zhuoxu.resumeSnake()
        : await window.zhuoxu.pauseSnake()
      setState(next)
    } finally {
      setBusy(false)
    }
  }

  const stop = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      await window.zhuoxu.stopSnake()
    } finally {
      setBusy(false)
    }
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-slate-500">
        正在连接贪吃蛇…
      </div>
    )
  }

  const paused = state.phase === 'paused'
  const over = state.phase === 'gameOver' || state.phase === 'error'

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0b0f17] text-slate-100 shadow-2xl">
      <div className="app-drag flex h-8 shrink-0 items-center justify-between border-b border-white/5 px-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
          <span className="text-[11px] font-medium tracking-wide text-slate-200">桌序贪吃蛇</span>
        </div>
        <span className="text-[10px] text-slate-500">{state.displayLabel || '—'}</span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">分数</div>
            <div className="text-3xl font-semibold tabular-nums leading-none text-white">{state.score}</div>
          </div>
          <div className="text-right text-[10px] leading-5 text-slate-500">
            <div>长度 {state.length}/{state.maxLength}</div>
            <div>速度 {state.speedMs}ms</div>
          </div>
        </div>

        {over ? (
          <div className="rounded-lg border border-rose-400/20 bg-rose-400/10 px-2 py-1.5 text-[11px] text-rose-200">
            {state.phase === 'error' ? (state.lastError ?? '游戏出错') : '撞到了，游戏结束'}
          </div>
        ) : paused ? (
          <div className="rounded-lg border border-amber-400/20 bg-amber-400/10 px-2 py-1.5 text-[11px] text-amber-200">
            {state.pausedReason ?? '已暂停'}，点击继续
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.03] px-2 py-1.5 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <ArrowUp className="h-3 w-3" />
              <ArrowDown className="h-3 w-3" />
              <ArrowLeft className="h-3 w-3" />
              <ArrowRight className="h-3 w-3" />
              方向键 / WASD
            </span>
            <span>空格暂停</span>
          </div>
        )}

        <div className="mt-auto flex items-center gap-2">
          <button
            type="button"
            className="app-no-drag flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 text-[11px] text-slate-200 hover:bg-white/10"
            disabled={busy || over}
            onClick={() => void toggle()}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {paused ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            className="app-no-drag flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-400/20 bg-rose-400/10 text-[11px] text-rose-200 hover:bg-rose-400/15"
            disabled={busy}
            onClick={() => void stop()}
          >
            {over ? <Trophy className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
            {over ? '退出并恢复' : '退出'}
          </button>
        </div>
        <div className="text-center text-[9px] text-slate-600">Esc 退出并恢复桌面</div>
      </div>
    </div>
  )
}
