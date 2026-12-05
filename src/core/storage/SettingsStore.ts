import { randomBytes } from 'node:crypto'
import { AppError } from '../../shared/errors'
import { DEFAULT_SETTINGS } from '../../shared/constants'
import { SettingsFileSchema } from '../../shared/schemas'
import type { AppSettings } from '../../shared/types'
import type { CorePaths } from '../paths'
import { atomicWriteJson, ensureDir, pathExists, quarantineCorruptFile, readJsonFile } from '../fs/atomic'
import { withLock } from '../fs/lock'

export class SettingsStore {
  private settings: AppSettings | null = null

  constructor(private readonly paths: CorePaths) {}

  async load(): Promise<AppSettings> {
    await ensureDir(this.paths.dataDir)
    const existed = await pathExists(this.paths.settingsFile)
    let needsPersist = !existed
    try {
      const file = await readJsonFile(this.paths.settingsFile, SettingsFileSchema, {
        schemaVersion: 1 as const,
        settings: DEFAULT_SETTINGS
      })
      const settings = { ...DEFAULT_SETTINGS, ...file.settings }
      if (!settings.apiToken) {
        settings.apiToken = randomBytes(24).toString('base64url')
        needsPersist = true
      }
      this.settings = settings
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'STORAGE_ERROR') throw error
      await quarantineCorruptFile(this.paths.settingsFile)
      this.settings = {
        ...DEFAULT_SETTINGS,
        apiToken: randomBytes(24).toString('base64url')
      }
      await this.persist(this.settings)
      needsPersist = false
    }
    if (!this.settings) {
      this.settings = {
        ...DEFAULT_SETTINGS,
        apiToken: randomBytes(24).toString('base64url')
      }
      needsPersist = true
    }
    if (needsPersist) {
      await this.persist(this.settings)
    }
    return this.settings
  }

  async get(): Promise<AppSettings> {
    if (!this.settings) return this.load()
    return this.settings
  }

  async update(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.get()
    const next: AppSettings = { ...current, ...patch }
    if (!next.apiToken) next.apiToken = randomBytes(24).toString('base64url')
    await this.persist(next)
    this.settings = next
    return next
  }

  private async persist(settings: AppSettings): Promise<void> {
    await withLock(this.paths.layoutsLockFile, async () => {
      await atomicWriteJson(
        this.paths.settingsFile,
        { schemaVersion: 1, settings },
        {
          backupDir: this.paths.backupsDir,
          keepBackups: 20,
          backupPrefix: 'settings'
        }
      )
    })
  }
}
