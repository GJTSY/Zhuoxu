import { screen } from 'electron'
import type { AppCore } from '../core'
import { buildTopology } from '../core/services/TopologyService'
import type { Logger } from './logger'

export type AutoSwitchNotifier = (title: string, body: string) => void

export class DisplayWatcher {
  private timer: NodeJS.Timeout | null = null
  private startupTimer: NodeJS.Timeout | null = null
  private running = false
  private paused = false

  constructor(
    private readonly core: AppCore,
    private readonly log: Logger,
    private readonly onChanged: () => void,
    private readonly notify: AutoSwitchNotifier
  ) {}

  start(): void {
    screen.on('display-added', () => this.schedule('display-added'))
    screen.on('display-removed', () => this.schedule('display-removed'))
    screen.on('display-metrics-changed', () => this.schedule('display-metrics-changed'))
    this.startupTimer = setTimeout(() => {
      void (async () => {
        const settings = await this.core.settings.get().catch(() => null)
        if (settings?.startupRepair) {
          this.log('[auto] startup repair requested')
          this.schedule('startup-repair', { force: true })
        }
      })()
    }, 5000)
  }

  pause(paused: boolean): void {
    this.paused = paused
    this.log(`[auto] ${paused ? 'paused' : 'resumed'}`)
  }

  isPaused(): boolean {
    return this.paused
  }

  schedule(reason: string, options: { force?: boolean } = {}): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      void this.run(reason, options)
    }, 1800)
  }

  private async run(reason: string, options: { force?: boolean } = {}): Promise<void> {
    if (this.paused || this.running) return
    this.running = true
    try {
      await this.waitForStable()
      const outcome = await this.core.autoSwitch.runOnce({ force: options.force })
      this.log(
        `[auto] ${reason} -> ${outcome.reason}` +
          (outcome.layout ? ` (${outcome.layout.name})` : '') +
          (outcome.error ? `: ${outcome.error}` : '')
      )
      if (outcome.applied) {
        this.onChanged()
        this.notify('桌序', `已自动应用「${outcome.layout?.name ?? '布局'}」`)
      } else if (outcome.reason === 'error') {
        this.notify('桌序自动切换失败', outcome.error ?? '未知错误')
      }
    } catch (error) {
      this.log(`[auto] ${reason} failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      this.running = false
    }
  }

  private async waitForStable(): Promise<void> {
    let previous = ''
    let stable = 0
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        const snapshot = await this.core.backend.getState()
        const signature = `${buildTopology(snapshot).hash}:${snapshot.items.length}`
        if (signature === previous) stable += 1
        else {
          previous = signature
          stable = 0
        }
        if (stable >= 1) return
      } catch {
        // Explorer may be restarting; keep polling for a short while.
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    if (this.startupTimer) clearTimeout(this.startupTimer)
    this.timer = null
    this.startupTimer = null
  }
}
