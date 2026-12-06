import { homedir } from 'node:os'
import { join } from 'node:path'
import { DATA_DIR_NAME } from '../shared/constants'

export interface CorePaths {
  dataDir: string
  layoutsFile: string
  settingsFile: string
  historyDir: string
  backupsDir: string
  layoutsBackupsDir: string
  registryBackupsDir: string
  logsDir: string
  pendingApplyFile: string
  snakeSessionFile: string
  layoutsLockFile: string
  desktopLockFile: string
}

export function resolveDataDir(override?: string): string {
  if (override) return override
  if (process.env.ZHUOXU_DATA_DIR) return process.env.ZHUOXU_DATA_DIR
  const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
  return join(appData, DATA_DIR_NAME)
}

export function createCorePaths(dataDir = resolveDataDir()): CorePaths {
  const backupsDir = join(dataDir, 'backups')
  const layoutsBackupsDir = join(backupsDir, 'layouts')
  const registryBackupsDir = join(backupsDir, 'registry')
  return {
    dataDir,
    layoutsFile: join(dataDir, 'layouts.json'),
    settingsFile: join(dataDir, 'settings.json'),
    historyDir: join(dataDir, 'history'),
    backupsDir,
    layoutsBackupsDir,
    registryBackupsDir,
    logsDir: join(dataDir, 'logs'),
    pendingApplyFile: join(dataDir, 'pending-apply.json'),
    snakeSessionFile: join(dataDir, 'snake-session.json'),
    layoutsLockFile: join(dataDir, '.layouts.lock'),
    desktopLockFile: join(dataDir, '.desktop.lock')
  }
}
