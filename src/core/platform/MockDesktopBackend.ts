import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type {
  DesktopItem,
  DesktopSnapshot,
  MonitorInfo,
  Rect
} from '../../shared/types'
import { ensureDir } from '../fs/atomic'
import { monitorAt, rectFrom } from '../services/TopologyService'
import type {
  ApplyBackendOptions,
  ApplyBackendResult,
  ApplyPosition,
  DesktopBackend,
  RegistryBackupResult
} from './DesktopBackend'

export interface MockBackendOptions {
  iconCount?: number
  withInternalMonitor?: boolean
}

function externalMonitor(): MonitorInfo {
  return {
    device: '\\\\.\\DISPLAY6',
    rect: rectFrom(0, 0, 2560, 1440),
    workArea: rectFrom(0, 0, 2560, 1392),
    primary: true,
    dpi: 96,
    scale: 1
  }
}

function internalMonitor(): MonitorInfo {
  return {
    device: '\\\\.\\DISPLAY1',
    rect: rectFrom(-2560, 77, 2560, 1600),
    workArea: rectFrom(-2560, 77, 2560, 1552),
    primary: false,
    dpi: 144,
    scale: 1.5
  }
}

function virtualRect(monitors: MonitorInfo[]): Rect {
  const left = Math.min(...monitors.map((monitor) => monitor.rect.left))
  const top = Math.min(...monitors.map((monitor) => monitor.rect.top))
  const right = Math.max(...monitors.map((monitor) => monitor.rect.right))
  const bottom = Math.max(...monitors.map((monitor) => monitor.rect.bottom))
  return rectFrom(left, top, right - left, bottom - top)
}

export class MockDesktopBackend implements DesktopBackend {
  readonly kind = 'mock' as const
  private items: DesktopItem[]
  private readonly monitors: MonitorInfo[]
  private readonly view: Rect

  constructor(options: MockBackendOptions = {}) {
    const iconCount = options.iconCount ?? 156
    this.monitors = options.withInternalMonitor === false
      ? [externalMonitor()]
      : [internalMonitor(), externalMonitor()]
    this.view = virtualRect(this.monitors)
    const external = this.monitors.find((monitor) => monitor.primary) ?? this.monitors[0]
    const columns = 12
    const spacingX = 75
    const spacingY = 98
    this.items = Array.from({ length: iconCount }, (_, index) => {
      const col = index % columns
      const row = Math.floor(index / columns)
      const screenX = external.rect.left + 13 + col * spacingX
      const screenY = external.rect.top + 2 + row * spacingY
      return {
        index,
        name: `图标 ${String(index + 1).padStart(3, '0')}`,
        x: screenX - this.view.left,
        y: screenY - this.view.top,
        screenX,
        screenY,
        monitor: external.device
      }
    })
  }

  async getState(): Promise<DesktopSnapshot> {
    const items = this.items.map((item) => ({ ...item }))
    return {
      capturedAt: new Date().toISOString(),
      viewRect: { ...this.view },
      virtualRect: { ...this.view },
      monitors: this.monitors.map((monitor) => ({ ...monitor, rect: { ...monitor.rect }, workArea: { ...monitor.workArea } })),
      items,
      iconSize: 48,
      spacing: { x: 75, y: 98 },
      flags: { autoArrange: false, snapToGrid: true, raw: 0x40200224 }
    }
  }

  async applyPositions(
    positions: ApplyPosition[],
    options: ApplyBackendOptions
  ): Promise<ApplyBackendResult> {
    if (options.dryRun) {
      return {
        moved: 0,
        skipped: 0,
        failed: 0,
        saveViewState: false,
        helperVersion: 'mock-0.1.0',
        warnings: ['dryRun：未移动图标']
      }
    }
    let moved = 0
    let failed = 0
    for (const position of positions) {
      const item = this.items.find((entry) => entry.index === position.index)
      if (!item) {
        failed += 1
        continue
      }
      item.x = position.x
      item.y = position.y
      item.screenX = position.x + this.view.left
      item.screenY = position.y + this.view.top
      const monitor = monitorAt(this.monitors, item.screenX, item.screenY)
      item.monitor = monitor?.device ?? ''
      moved += 1
    }
    return {
      moved,
      skipped: 0,
      failed,
      saveViewState: options.saveViewState,
      helperVersion: 'mock-0.1.0',
      warnings: []
    }
  }

  async saveViewState(): Promise<void> {
    // mock backend has no registry state
  }

  async backupRegistry(destDir: string): Promise<RegistryBackupResult> {
    await ensureDir(destDir)
    const binPath = join(destDir, `mock-registry-${Date.now()}.json`)
    await fs.writeFile(
      binPath,
      JSON.stringify({ note: 'mock registry backup', items: this.items }, null, 2),
      'utf8'
    )
    return { binPath }
  }

  async ping(): Promise<{ version: string; protocolVersion: number }> {
    return { version: 'mock-0.1.0', protocolVersion: 1 }
  }

  async dispose(): Promise<void> {
    // nothing to dispose
  }
}
