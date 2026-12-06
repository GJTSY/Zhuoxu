import { BrowserWindow, screen, type Display } from 'electron'
import { join } from 'node:path'
import type { AppCore } from '../core'
import type {
  SnakeConfig,
  SnakeDirection,
  SnakeSetupPlan,
  SnakeStartResult,
  SnakeState
} from '../shared/types'
import { IPC } from '../shared/constants'

type Logger = (message: string) => void

export interface SnakeControllerOptions {
  core: AppCore
  dirname: string
  log: Logger
  onState: (state: SnakeState) => void
  onStarted: () => void
  onStopped: () => void
  notify: (title: string, body: string) => void
}

export class SnakeController {
  private overlay: BrowserWindow | null = null
  private hud: BrowserWindow | null = null
  private timer: NodeJS.Timeout | null = null
  private state: SnakeState | null = null
  private busy = false
  private startedAt = 0
  private stopping = false
  private stopPromise: Promise<SnakeState> | null = null

  constructor(private readonly options: SnakeControllerOptions) {}

  get current(): SnakeState | null {
    return this.state
  }

  isActive(): boolean {
    return Boolean(this.state && this.state.phase !== 'idle')
  }

  async plan(config: SnakeConfig): Promise<SnakeSetupPlan> {
    return this.options.core.snake.plan(config)
  }

  async start(config: SnakeConfig): Promise<SnakeStartResult> {
    if (this.stopping) {
      throw new Error('正在恢复桌面，请稍后再开始')
    }
    if (this.state && this.state.phase !== 'idle') {
      throw new Error('贪吃蛇已经在运行')
    }
    const result = await this.options.core.snake.start(config)
    this.state = result.state
    this.startedAt = Date.now()
    this.options.log(`[snake] started display=${result.state.displayLabel} length=${result.state.length}`)
    try {
      this.options.onStarted()
      this.openWindows()
      this.publish(result.state)
      this.schedule()
      setTimeout(() => this.focusHud(), 300)
      setTimeout(() => {
        if (
          this.hud &&
          !this.hud.isDestroyed() &&
          !this.hud.isFocused() &&
          this.state?.phase === 'running'
        ) {
          void this.pause('控制窗口未获得焦点')
        }
      }, 1_400)
    } catch (error) {
      await this.stop().catch(() => undefined)
      throw error
    }
    return result
  }

  async pause(reason = '手动暂停'): Promise<SnakeState | null> {
    if (!this.state || this.state.phase !== 'running') return this.state
    const state = this.options.core.snake.pause(reason)
    this.clearTimer()
    this.publish(state)
    return state
  }

  async resume(): Promise<SnakeState | null> {
    if (!this.state || this.state.phase !== 'paused') return this.state
    const state = this.options.core.snake.resume()
    this.publish(state)
    this.schedule()
    return state
  }

  async input(direction: SnakeDirection): Promise<SnakeState | null> {
    if (!this.state || this.state.phase !== 'running') return this.state
    return this.options.core.snake.turn(direction)
  }

  stop(): Promise<SnakeState> {
    if (!this.stopPromise) {
      this.stopPromise = this.doStop().finally(() => {
        this.stopPromise = null
      })
    }
    return this.stopPromise
  }

  private async doStop(): Promise<SnakeState> {
    this.stopping = true
    this.clearTimer()
    try {
      for (let attempt = 0; attempt < 200 && this.busy; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      this.clearTimer()
      const state = await this.options.core.snake.stop()
      this.state = null
      this.closeWindows()
      this.publish(state)
      this.options.onStopped()
      this.options.log('[snake] stopped and restored')
      return state
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.options.log(`[snake] restore failed: ${message}`)
      const current = this.state
      if (current) {
        const errorState: SnakeState = { ...current, phase: 'error', lastError: message }
        this.state = errorState
        this.publish(errorState)
      }
      this.options.notify('桌序贪吃蛇', `布局恢复失败：${message}`)
      throw error
    } finally {
      this.stopping = false
    }
  }

  async recover(): Promise<void> {
    try {
      const result = await this.options.core.snake.recover()
      if (result) {
        this.options.log(`[snake] recovered ${result.restored} icons`)
        this.options.notify('桌序', '检测到未结束的贪吃蛇，已恢复桌面布局')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.options.log(`[snake] recovery failed: ${message}`)
      this.options.notify('桌序贪吃蛇', `恢复失败：${message}`)
    }
  }

  async getState(): Promise<SnakeState> {
    return this.state ?? this.options.core.snake.getState()
  }

  focusHud(): void {
    if (this.hud && !this.hud.isDestroyed()) this.hud.focus()
  }

  dispose(): void {
    this.clearTimer()
    this.closeWindows()
  }

  private schedule(): void {
    this.clearTimer()
    if (!this.state || this.state.phase !== 'running') return
    const delay = Math.max(40, this.state.speedMs)
    this.timer = setTimeout(() => {
      void this.runTick()
    }, delay)
  }

  private async runTick(): Promise<void> {
    if (this.busy || this.stopping || !this.state || this.state.phase !== 'running') return
    this.busy = true
    try {
      const state = await this.options.core.snake.tick()
      if (this.stopping || this.state?.phase !== 'running') {
        return
      }
      this.publish(state)
      if (state.phase === 'running') {
        this.schedule()
      } else if (state.phase === 'error') {
        this.options.notify('桌序贪吃蛇', state.lastError ?? '游戏出错')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.options.log(`[snake] tick failed: ${message}`)
      if (this.state) {
        const errorState: SnakeState = { ...this.state, phase: 'error', lastError: message }
        this.state = errorState
        this.publish(errorState)
      }
    } finally {
      this.busy = false
    }
  }

  private publish(state: SnakeState): void {
    this.state = state
    this.options.onState(state)
    for (const window of [this.overlay, this.hud]) {
      if (window && !window.isDestroyed()) {
        window.webContents.send(IPC.eventSnakeState, state)
      }
    }
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private display(): Electron.Display {
    const playfield = this.state?.playfield
    if (!playfield) return screen.getPrimaryDisplay()
    let best = screen.getPrimaryDisplay()
    let bestDelta = Number.POSITIVE_INFINITY
    for (const display of screen.getAllDisplays()) {
      const scale = display.scaleFactor || 1
      const delta =
        Math.abs(display.bounds.x * scale - playfield.rect.left) +
        Math.abs(display.bounds.y * scale - playfield.rect.top) +
        Math.abs(display.bounds.width * scale - playfield.rect.width) +
        Math.abs(display.bounds.height * scale - playfield.rect.height)
      if (delta < bestDelta) {
        best = display
        bestDelta = delta
      }
    }
    return best
  }

  private load(window: BrowserWindow, query: string): void {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl) {
      void window.loadURL(`${devUrl}?snake=${query}`)
    } else {
      void window.loadFile(join(this.options.dirname, '../renderer/index.html'), {
        query: { snake: query }
      })
    }
  }

  private openWindows(): void {
    const display = this.display()
    const playfield = this.state?.playfield
    if (!playfield) return
    const preload = join(this.options.dirname, '../preload/index.mjs')

    this.overlay = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      hasShadow: false,
      show: false,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload,
        sandbox: false,
        contextIsolation: true
      }
    })
    this.overlay.setIgnoreMouseEvents(true)
    this.overlay.setAlwaysOnTop(true, 'screen-saver')
    this.overlay.setMenuBarVisibility(false)
    this.overlay.once('ready-to-show', () => this.overlay?.showInactive())
    this.overlay.webContents.on('did-finish-load', () => {
      if (this.state) this.overlay?.webContents.send(IPC.eventSnakeState, this.state)
    })
    this.load(this.overlay, 'overlay')

    const width = 340
    const height = 196
    this.hud = new BrowserWindow({
      x: display.workArea.x + display.workArea.width - width - 18,
      y: display.workArea.y + display.workArea.height - height - 18,
      width,
      height,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: '#0b0f17',
      title: '桌序贪吃蛇',
      webPreferences: {
        preload,
        sandbox: false,
        contextIsolation: true
      }
    })
    this.hud.setAlwaysOnTop(true, 'screen-saver')
    this.hud.setMenuBarVisibility(false)
    this.hud.webContents.on('did-finish-load', () => {
      this.hud?.focus()
      if (this.state) this.hud?.webContents.send(IPC.eventSnakeState, this.state)
    })
    this.hud.on('blur', () => {
      if (Date.now() - this.startedAt < 1_000) return
      void this.pause('控制窗口失焦')
    })
    this.hud.on('closed', () => {
      this.hud = null
      if (this.state && this.state.phase !== 'gameOver') {
        void this.stop().catch(() => undefined)
      }
    })
    this.load(this.hud, 'hud')
  }

  private closeWindows(): void {
    if (this.overlay && !this.overlay.isDestroyed()) this.overlay.destroy()
    if (this.hud && !this.hud.isDestroyed()) this.hud.destroy()
    this.overlay = null
    this.hud = null
  }
}
