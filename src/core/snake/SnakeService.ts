import { randomUUID } from 'node:crypto'
import { AppError } from '../../shared/errors'
import type {
  DesktopSnapshot,
  Rect,
  SnakeConfig,
  SnakeDirection,
  SnakeSessionFile,
  SnakeSessionIcon,
  SnakeSetupPlan,
  SnakeStartResult,
  SnakeState
} from '../../shared/types'
import type { CorePaths } from '../paths'
import { withLock } from '../fs/lock'
import type { DesktopBackend } from '../platform/DesktopBackend'
import { buildFullSnake, cellToScreen, planSnakeSetup, type SnakePlanResult } from './playfield'
import { SnakeGame } from './SnakeGame'
import { SnakeSessionStore } from './SnakeSessionStore'

interface Runtime {
  game: SnakeGame
  plan: SnakePlanResult
  config: SnakeConfig
  session: SnakeSessionFile
  viewRect: Rect
  headIcon: number
  bodyIcons: number[]
  poolIcons: number[]
  positions: Map<number, { screenX: number; screenY: number }>
  phase: 'running' | 'paused' | 'gameOver' | 'error'
  pausedReason?: string
  lastError?: string
}

function sanitizeConfig(config: SnakeConfig): SnakeConfig {
  const rawLength = Number(config?.length)
  const length = Number.isFinite(rawLength)
    ? Math.min(20, Math.max(4, Math.floor(rawLength)))
    : 12
  const speed = config?.speed === 'relaxed' || config?.speed === 'hard' ? config.speed : 'normal'
  return {
    mode: config?.mode === 'full' ? 'full' : 'classic',
    length,
    speed,
    displayDevice: config?.displayDevice
  }
}

function idleState(): SnakeState {
  return {
    phase: 'idle',
    score: 0,
    length: 0,
    maxLength: 0,
    speedMs: 0,
    head: { col: 0, row: 0 },
    body: [],
    food: { col: 0, row: 0 },
    playfield: null,
    parkingMode: 'none',
    displayLabel: ''
  }
}

function sessionIcon(snapshot: DesktopSnapshot, index: number): SnakeSessionIcon | null {
  const item = snapshot.items.find((entry) => entry.index === index)
  if (!item) return null
  const monitor = snapshot.monitors.find((entry) => entry.device === item.monitor)
  return {
    index: item.index,
    name: item.name,
    screenX: item.screenX,
    screenY: item.screenY,
    monitor: item.monitor,
    localX: monitor ? item.screenX - monitor.rect.left : item.screenX,
    localY: monitor ? item.screenY - monitor.rect.top : item.screenY
  }
}

export class SnakeService {
  private readonly sessions: SnakeSessionStore
  private runtime: Runtime | null = null

  constructor(
    private readonly paths: CorePaths,
    private readonly backend: DesktopBackend
  ) {
    this.sessions = new SnakeSessionStore(paths)
  }

  async hasSession(): Promise<boolean> {
    return this.sessions.exists()
  }

  async plan(config: SnakeConfig): Promise<SnakeSetupPlan> {
    if (await this.sessions.exists()) {
      return {
        ok: false,
        message: '贪吃蛇正在运行，请先退出当前游戏。',
        parkingMode: 'none',
        playfield: null,
        snakeLength: 0,
        parkedCount: 0,
        warnings: []
      }
    }
    const snapshot = await this.backend.getState()
    return planSnakeSetup(snapshot, sanitizeConfig(config)).plan
  }

  async getState(): Promise<SnakeState> {
    return this.runtime ? this.stateOf(this.runtime) : idleState()
  }

  async start(config: SnakeConfig): Promise<SnakeStartResult> {
    if (this.runtime) throw new AppError('GAME_ACTIVE', '贪吃蛇已经在运行', 423)
    if (await this.sessions.exists()) {
      throw new AppError('GAME_ACTIVE', '检测到未结束的贪吃蛇，请先恢复或退出', 423)
    }

    const snapshot = await this.backend.getState()
    const normalized = sanitizeConfig(config)
    const plan = planSnakeSetup(snapshot, normalized)
    if (!plan.plan.ok || !plan.plan.playfield) {
      throw new AppError('VALIDATION_ERROR', plan.plan.message ?? '无法开始贪吃蛇')
    }

    const playfield = plan.plan.playfield
    const full = normalized.mode === 'full'
    const initialLength = full
      ? plan.snakeIconIndices.length
      : Math.min(normalized.length, plan.snakeIconIndices.length)
    if (initialLength < 4) {
      throw new AppError('VALIDATION_ERROR', '可用于游戏的图标不足 4 个')
    }

    const initial = full ? buildFullSnake(playfield, initialLength) : null
    if (full && !initial) {
      throw new AppError('VALIDATION_ERROR', '全员长蛇放不下')
    }
    const game = new SnakeGame({
      columns: playfield.columns,
      rows: playfield.rows,
      length: initialLength,
      maxLength: plan.snakeIconIndices.length,
      speed: normalized.speed,
      initial: initial ?? undefined
    })
    const headIcon = plan.snakeIconIndices[0]
    const bodyIcons = plan.snakeIconIndices.slice(1, initialLength)
    const poolIcons = plan.snakeIconIndices.slice(initialLength)
    const cells = game.cells
    if (headIcon === undefined || bodyIcons.length !== cells.length - 1) {
      throw new AppError('VALIDATION_ERROR', '贪吃蛇图标分配失败')
    }

    const iconIndices = [...new Set([
      ...plan.snakeIconIndices,
      ...plan.parked.map((entry) => entry.index)
    ])]
    const icons: SnakeSessionIcon[] = []
    for (const index of iconIndices) {
      const icon = sessionIcon(snapshot, index)
      if (icon) icons.push(icon)
    }

    const session: SnakeSessionFile = {
      schemaVersion: 1,
      id: randomUUID(),
      startedAt: new Date().toISOString(),
      config: normalized,
      playfield,
      icons,
      snakeIcons: plan.snakeIconIndices,
      parkedIcons: plan.parked.map((entry) => entry.index)
    }

    const startMoves = new Map<number, { screenX: number; screenY: number }>()
    for (const parked of plan.parked) {
      startMoves.set(parked.index, { screenX: parked.screenX, screenY: parked.screenY })
    }
    for (let index = 0; index < cells.length; index += 1) {
      startMoves.set(plan.snakeIconIndices[index], cellToScreen(playfield, cells[index]))
    }

    await this.sessions.write(session)
    try {
      await this.applyScreenPositions(
        snapshot.viewRect,
        [...startMoves.entries()].map(([index, point]) => ({ index, ...point })),
        { fast: false, lock: true }
      )
    } catch (error) {
      try {
        await this.restoreSession(session)
        await this.sessions.clear()
      } catch {
        // Keep the session file when restore fails; startup recovery will retry.
      }
      throw error
    }

    const positions = new Map<number, { screenX: number; screenY: number }>()
    for (const icon of icons) {
      const target = startMoves.get(icon.index)
      positions.set(icon.index, target ?? { screenX: icon.screenX, screenY: icon.screenY })
    }

    this.runtime = {
      game,
      plan,
      config: normalized,
      session,
      viewRect: snapshot.viewRect,
      headIcon,
      bodyIcons,
      poolIcons,
      positions,
      phase: 'running'
    }
    return { state: this.stateOf(this.runtime), warnings: plan.plan.warnings }
  }

  async tick(): Promise<SnakeState> {
    const runtime = this.requireRuntime()
    if (runtime.phase !== 'running') return this.stateOf(runtime)

    const result = runtime.game.tick()
    if (result.event === 'dead') {
      runtime.phase = 'gameOver'
      return this.stateOf(runtime)
    }

    const moves: Array<{ index: number; screenX: number; screenY: number }> = []
    const headPoint = cellToScreen(runtime.plan.plan.playfield!, result.head)
    moves.push({ index: runtime.headIcon, ...headPoint })
    runtime.positions.set(runtime.headIcon, headPoint)

    const previousHeadPoint = cellToScreen(runtime.plan.plan.playfield!, result.previousHead)
    if (result.grew) {
      const newIcon = runtime.poolIcons.shift()
      if (newIcon !== undefined) {
        runtime.bodyIcons.unshift(newIcon)
        moves.push({ index: newIcon, ...previousHeadPoint })
        runtime.positions.set(newIcon, previousHeadPoint)
      }
    } else {
      const tailIcon = runtime.bodyIcons.pop()
      if (tailIcon !== undefined) {
        runtime.bodyIcons.unshift(tailIcon)
        moves.push({ index: tailIcon, ...previousHeadPoint })
        runtime.positions.set(tailIcon, previousHeadPoint)
      }
    }

    try {
      await this.applyScreenPositions(runtime.viewRect, moves, { fast: true, lock: false })
    } catch (error) {
      runtime.phase = 'error'
      runtime.lastError = error instanceof Error ? error.message : String(error)
      throw error
    }
    return this.stateOf(runtime)
  }

  turn(direction: SnakeDirection): SnakeState {
    const runtime = this.runtime
    if (!runtime) return idleState()
    runtime.game.turn(direction)
    return this.stateOf(runtime)
  }

  pause(reason = '手动暂停'): SnakeState {
    const runtime = this.runtime
    if (!runtime) return idleState()
    if (runtime.phase === 'running') {
      runtime.phase = 'paused'
      runtime.pausedReason = reason
    }
    return this.stateOf(runtime)
  }

  resume(): SnakeState {
    const runtime = this.runtime
    if (!runtime) return idleState()
    if (runtime.phase === 'paused') {
      runtime.phase = 'running'
      runtime.pausedReason = undefined
    }
    return this.stateOf(runtime)
  }

  async stop(): Promise<SnakeState> {
    const runtime = this.runtime
    const session = runtime?.session ?? (await this.sessions.read())
    if (session) {
      await this.restoreSession(session)
      await this.sessions.clear()
    }
    this.runtime = null
    return idleState()
  }

  async recover(): Promise<{ restored: number } | null> {
    const session = await this.sessions.read()
    if (!session) return null
    await this.restoreSession(session)
    await this.sessions.clear()
    return { restored: session.icons.length }
  }

  private requireRuntime(): Runtime {
    if (!this.runtime) throw new AppError('NOT_FOUND', '贪吃蛇没有开始', 404)
    return this.runtime
  }

  private stateOf(runtime: Runtime): SnakeState {
    const playfield = runtime.plan.plan.playfield
    return {
      phase: runtime.phase,
      score: runtime.game.score,
      length: runtime.game.length,
      maxLength: runtime.game.maxLength,
      speedMs: runtime.game.speedMs,
      head: runtime.game.cells[0],
      body: runtime.game.cells.slice(1),
      food: runtime.game.foodCell,
      playfield,
      parkingMode: runtime.plan.plan.parkingMode,
      displayLabel: playfield?.device ?? '',
      pausedReason: runtime.pausedReason,
      lastError: runtime.lastError
    }
  }

  private async applyScreenPositions(
    viewRect: Rect,
    moves: Array<{ index: number; screenX: number; screenY: number }>,
    options: { fast: boolean; lock: boolean }
  ): Promise<void> {
    if (moves.length === 0) return
    const viewPositions = moves.map((move) => ({
      index: move.index,
      x: move.screenX - viewRect.left,
      y: move.screenY - viewRect.top
    }))
    const apply = async (): Promise<void> => {
      const result = await this.backend.applyPositions(viewPositions, {
        saveViewState: false,
        fast: options.fast
      })
      if (result.failed > 0) {
        throw new AppError('SNAKE_MOVE_FAILED', `有 ${result.failed} 个游戏图标移动失败`)
      }
    }
    if (options.lock) {
      await withLock(this.paths.desktopLockFile, apply)
    } else {
      await apply()
    }
  }

  private async restoreSession(session: SnakeSessionFile): Promise<void> {
    const snapshot = await this.backend.getState()
    const moves = session.icons.map((icon) => {
      const monitor = snapshot.monitors.find((entry) => entry.device === icon.monitor)
      return {
        index: icon.index,
        screenX: monitor ? monitor.rect.left + icon.localX : icon.screenX,
        screenY: monitor ? monitor.rect.top + icon.localY : icon.screenY
      }
    })
    if (moves.length === 0) return
    const viewPositions = moves.map((move) => ({
      index: move.index,
      x: move.screenX - snapshot.viewRect.left,
      y: move.screenY - snapshot.viewRect.top
    }))
    await withLock(this.paths.desktopLockFile, async () => {
      const result = await this.backend.applyPositions(viewPositions, {
        saveViewState: true,
        fast: false
      })
      if (result.failed > 0) {
        throw new AppError('SNAKE_RESTORE_FAILED', '游戏布局恢复失败，会话已保留，可重启后再试')
      }
    })
  }
}
