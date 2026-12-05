import type { DesktopBackend } from './platform/DesktopBackend'
import { MockDesktopBackend } from './platform/MockDesktopBackend'
import { createCorePaths } from './paths'
import { ensureDir } from './fs/atomic'
import { SettingsStore } from './storage/SettingsStore'
import { LayoutStore } from './storage/LayoutStore'
import { HistoryService } from './services/HistoryService'
import { LayoutService } from './services/LayoutService'

export interface CreateCoreOptions {
  dataDir?: string
  backend?: DesktopBackend
}

export interface AppCore {
  paths: ReturnType<typeof createCorePaths>
  settings: SettingsStore
  layouts: LayoutStore
  history: HistoryService
  service: LayoutService
  backend: DesktopBackend
}

export async function createCore(options: CreateCoreOptions = {}): Promise<AppCore> {
  const paths = createCorePaths(options.dataDir)
  await ensureDir(paths.dataDir)
  await ensureDir(paths.historyDir)
  await ensureDir(paths.backupsDir)
  await ensureDir(paths.layoutsBackupsDir)
  await ensureDir(paths.registryBackupsDir)
  await ensureDir(paths.logsDir)

  const settings = new SettingsStore(paths)
  await settings.load()
  const layouts = new LayoutStore(paths)
  await layouts.list()
  const history = new HistoryService(paths)
  const backend = options.backend ?? new MockDesktopBackend()
  const service = new LayoutService(paths, backend, settings, layouts, history)
  return { paths, settings, layouts, history, service, backend }
}

export * from './paths'
export * from './platform/DesktopBackend'
export * from './platform/MockDesktopBackend'
export * from './services/ApplyPlanner'
export * from './services/TopologyService'
export * from './services/LayoutService'
export * from './services/HistoryService'
export * from './storage/LayoutStore'
export * from './storage/SettingsStore'
