import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { SnakeState } from '../../../shared/types'

function useSnakeState(): SnakeState | null {
  const [state, setState] = useState<SnakeState | null>(null)
  useEffect(() => {
    document.body.classList.add('snake-overlay-body')
    void window.zhuoxu.getSnakeState().then(setState).catch(() => undefined)
    const off = window.zhuoxu.onSnakeState(setState)
    return () => {
      off()
      document.body.classList.remove('snake-overlay-body')
    }
  }, [])
  return state
}

export function SnakeOverlay(): ReactNode {
  const state = useSnakeState()
  const playfield = state?.playfield
  if (!state || !playfield) return null

  const scale = playfield.scale || 1
  const left = (playfield.originX - playfield.rect.left) / scale
  const top = (playfield.originY - playfield.rect.top) / scale
  const cellWidth = playfield.spacing.x / scale
  const cellHeight = playfield.spacing.y / scale

  const cellStyle = (col: number, row: number): CSSProperties => ({
    left,
    top,
    width: cellWidth,
    height: cellHeight,
    transform: `translate(${col * cellWidth}px, ${row * cellHeight}px)`
  })

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {state.food.col >= 0 ? (
        <div
          className="absolute flex items-center justify-center"
          style={cellStyle(state.food.col, state.food.row)}
        >
          <span className="snake-food block h-7 w-7 rounded-full bg-rose-400 shadow-[0_0_30px_rgba(251,113,133,0.9)]" />
        </div>
      ) : null}

      {state.body.map((cell, index) => (
        <div
          key={`${cell.col}-${cell.row}-${index}`}
          className="absolute flex items-center justify-center"
          style={cellStyle(cell.col, cell.row)}
        >
          <span className="block h-8 w-8 rounded-lg border border-cyan-300/35 bg-cyan-400/10 shadow-[0_0_16px_rgba(34,211,238,0.25)]" />
        </div>
      ))}

      <div
        className="absolute flex items-center justify-center"
        style={cellStyle(state.head.col, state.head.row)}
      >
        <span className="snake-head block h-[52px] w-[52px] rounded-2xl border-2 border-cyan-300/80 shadow-[0_0_36px_rgba(34,211,238,0.7)]" />
      </div>

      <div className="absolute left-1/2 top-6 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0b0f17]/70 px-5 py-2 text-center backdrop-blur-md">
        <div className="text-[11px] tracking-[0.2em] text-cyan-200/80">ZHUOXU SNAKE</div>
        <div className="mt-0.5 text-2xl font-semibold tabular-nums text-white">{state.score}</div>
        <div className="text-[10px] text-slate-400">
          {state.length}/{state.maxLength} 节 · {state.speedMs}ms
        </div>
      </div>

      {state.phase === 'paused' ? (
        <div className="absolute inset-0 flex items-center justify-center bg-[#030712]/35">
          <div className="rounded-2xl border border-white/10 bg-[#0b0f17]/85 px-8 py-5 text-center">
            <div className="text-lg font-semibold text-white">已暂停</div>
            <div className="mt-1 text-xs text-slate-400">{state.pausedReason ?? '点击 HUD 继续'}</div>
          </div>
        </div>
      ) : null}

      {state.phase === 'gameOver' ? (
        <div className="absolute inset-0 flex items-center justify-center bg-[#030712]/45">
          <div className="rounded-2xl border border-white/10 bg-[#0b0f17]/90 px-10 py-6 text-center">
            <div className="text-lg font-semibold text-rose-200">游戏结束</div>
            <div className="mt-2 text-4xl font-semibold tabular-nums text-white">{state.score}</div>
            <div className="mt-1 text-xs text-slate-400">在 HUD 退出并恢复桌面</div>
          </div>
        </div>
      ) : null}

      {state.phase === 'error' ? (
        <div className="absolute inset-0 flex items-center justify-center bg-[#030712]/55">
          <div className="max-w-md rounded-2xl border border-rose-400/30 bg-[#0b0f17]/95 px-8 py-5 text-center">
            <div className="text-lg font-semibold text-rose-200">游戏出错</div>
            <div className="mt-2 text-xs text-slate-400">{state.lastError ?? '请在 HUD 退出并恢复'}</div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
