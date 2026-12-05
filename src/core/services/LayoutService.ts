import { randomUUID } from 'node:crypto'
import { AppError } from '../../shared/errors'
import type {
  AppSettings,
  AppStatus,
  ApplyOptions,
  ApplyPlan,
  ApplyResult,
  CaptureInput,
  DesktopSnapshot,
  HistoryEntry,
  LayoutProfile
} from '../../shared/types'
import type { CorePaths } from '../paths'
import type { DesktopBackend } from '../platform/DesktopBackend'
import { importLegacyProfile } from '../platform/legacyImport'
import { planApply } from './ApplyPlanner'
import type { HistoryService } from './HistoryService'
import type { LayoutStore } from '../storage/LayoutStore'
import type { SettingsStore } from '../storage/SettingsStore'
import { buildTopology } from './TopologyService'
import { createLayoutFromSnapshot } from './LayoutFactory'

export class LayoutService {
  constructor(
    private readonly paths: CorePaths,
    private readonly backend: DesktopBackend,
    private readonly settings: SettingsStore,
    private readonly layouts: LayoutStore,
    private readonly history: HistoryService
  ) {}

  async status(): Promise<AppStatus> {
    let helperVersion: string | null = null
    let snapshot: DesktopSnapshot | null = null
    let lastError: string | null = null
    try {
      const ping = await this.backend.ping()
      helperVersion = ping.version
      snapshot = await this.backend.getState()
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    const settings = await this.settings.get()
    const layouts = await this.layouts.list()
    return {
      appVersion: '0.1.0',
      helperVersion,
      backend: snapshot ? this.backend.kind : 'unavailable',
      platform: process.platform,
      topology: snapshot ? buildTopology(snapshot) : null,
      snapshot,
      layouts: layouts.length,
      autoSwitch: settings.autoSwitch,
      lastError
    }
  }

  async capture(input: CaptureInput): Promise<LayoutProfile> {
    const name = input.name.trim()
    if (!name) throw new AppError('VALIDATION_ERROR', '布局名称不能为空')
    const snapshot = await this.backend.getState()
    return this.layouts.create(createLayoutFromSnapshot(snapshot, { ...input, name }))
  }

  async list(): Promise<LayoutProfile[]> {
    return this.layouts.list()
  }

  async get(idOrName: string): Promise<LayoutProfile> {
    return this.layouts.get(idOrName)
  }

  async rename(id: string, name: string): Promise<LayoutProfile> {
    const trimmed = name.trim()
    if (!trimmed) throw new AppError('VALIDATION_ERROR', '布局名称不能为空')
    return this.layouts.update(id, { name: trimmed })
  }

  async remove(id: string): Promise<void> {
    await this.layouts.remove(id)
  }

  async setAutoSwitch(id: string, enabled: boolean): Promise<LayoutProfile> {
    return this.layouts.update(id, { autoSwitch: enabled })
  }

  async plan(idOrName: string, options: ApplyOptions = {}): Promise<ApplyPlan> {
    const layout = await this.layouts.get(idOrName)
    const snapshot = await this.backend.getState()
    return planApply(layout, snapshot, options)
  }

  async apply(idOrName: string, options: ApplyOptions = {}): Promise<ApplyPlan | ApplyResult> {
    const layout = await this.layouts.get(idOrName)
    const snapshot = await this.backend.getState()
    const plan = planApply(layout, snapshot, options)
    if (options.dryRun) return plan
    if (plan.moves.length === 0) {
      return {
        applied: 0,
        skipped: plan.missing.length,
        failed: 0,
        saveViewState: false,
        undoId: '',
        durationMs: 0,
        plan
      }
    }

    const started = Date.now()
    const undo = await this.history.create(snapshot, 'manual', layout, `应用布局：${layout.name}`)
    try {
      await this.backend.backupRegistry(this.paths.registryBackupsDir)
    } catch (error) {
      plan.warnings.push(`注册表备份失败：${error instanceof Error ? error.message : String(error)}`)
    }

    const result = await this.backend.applyPositions(
      plan.moves.map((move) => ({ index: move.itemIndex, x: move.to.x, y: move.to.y })),
      { saveViewState: true }
    )

    return {
      applied: result.moved,
      skipped: plan.missing.length,
      failed: result.failed,
      saveViewState: result.saveViewState,
      undoId: undo.id,
      durationMs: Date.now() - started,
      plan
    }
  }

  async undo(): Promise<ApplyResult> {
    const entry = await this.history.latest()
    if (!entry) {
      throw new AppError('NOT_FOUND', '没有可撤销的布局记录', 404)
    }
    const snapshot = await this.backend.getState()
    const profile = this.profileFromHistory(entry, snapshot)
    const plan = planApply(profile, snapshot, { missingMonitorPolicy: 'skip' })
    const started = Date.now()
    if (plan.moves.length === 0) {
      return {
        applied: 0,
        skipped: plan.missing.length,
        failed: 0,
        saveViewState: false,
        undoId: entry.id,
        durationMs: 0,
        plan
      }
    }
    const result = await this.backend.applyPositions(
      plan.moves.map((move) => ({ index: move.itemIndex, x: move.to.x, y: move.to.y })),
      { saveViewState: true }
    )
    return {
      applied: result.moved,
      skipped: plan.missing.length,
      failed: result.failed,
      saveViewState: result.saveViewState,
      undoId: entry.id,
      durationMs: Date.now() - started,
      plan
    }
  }

  async captureLegacy(): Promise<LayoutProfile | null> {
    const existing = (await this.layouts.list()).find((layout) => layout.name === '仅第二屏（旧版导入）')
    if (existing) return existing
    const imported = await importLegacyProfile()
    return this.layouts.create(imported.profile)
  }

  async settingsSnapshot(): Promise<AppSettings> {
    return this.settings.get()
  }

  private profileFromHistory(entry: HistoryEntry, snapshot: DesktopSnapshot): LayoutProfile {
    return {
      schemaVersion: 1,
      id: entry.id,
      name: `撤销：${entry.layoutName ?? '上一布局'}`,
      description: entry.note,
      createdAt: entry.createdAt,
      updatedAt: entry.createdAt,
      topology: entry.topology,
      snapshot: {
        viewRect: snapshot.viewRect,
        virtualRect: snapshot.virtualRect,
        monitors: snapshot.monitors,
        iconSize: snapshot.iconSize,
        spacing: snapshot.spacing,
        flags: snapshot.flags
      },
      icons: entry.icons,
      autoSwitch: false
    }
  }
}
