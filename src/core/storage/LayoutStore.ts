import { randomUUID } from 'node:crypto'
import { AppError } from '../../shared/errors'
import { LayoutProfileSchema, LayoutsFileSchema } from '../../shared/schemas'
import type { LayoutProfile } from '../../shared/types'
import type { CorePaths } from '../paths'
import {
  atomicWriteJson,
  ensureDir,
  quarantineCorruptFile,
  readJsonFile
} from '../fs/atomic'
import { withLock } from '../fs/lock'

interface LayoutsFile {
  schemaVersion: 1
  layouts: LayoutProfile[]
}

export class LayoutStore {
  private layouts: LayoutProfile[] | null = null
  public warning: string | null = null

  constructor(private readonly paths: CorePaths) {}

  async list(): Promise<LayoutProfile[]> {
    await this.ensureLoaded()
    return [...(this.layouts ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async get(idOrName: string): Promise<LayoutProfile> {
    await this.ensureLoaded()
    const key = idOrName.trim()
    const found = (this.layouts ?? []).find(
      (layout) =>
        layout.id === key || layout.name.localeCompare(key, 'zh-CN', { sensitivity: 'accent' }) === 0
    )
    if (!found) {
      throw new AppError('NOT_FOUND', `布局不存在：${idOrName}`, 404, '先运行 zhuoxu list 查看可用布局')
    }
    return found
  }

  async findByTopology(hash: string): Promise<LayoutProfile[]> {
    await this.ensureLoaded()
    return (this.layouts ?? []).filter(
      (layout) => layout.topology.hash === hash && layout.autoSwitch
    )
  }

  async create(profile: LayoutProfile): Promise<LayoutProfile> {
    await this.ensureLoaded()
    const parsed = LayoutProfileSchema.parse(profile)
    if (this.nameExists(parsed.name)) {
      throw new AppError('CONFLICT', `布局名称已存在：${parsed.name}`, 409, '换一个名称，或先重命名已有布局')
    }
    const now = new Date().toISOString()
    const next: LayoutProfile = {
      ...parsed,
      id: parsed.id || randomUUID(),
      createdAt: parsed.createdAt || now,
      updatedAt: now
    }
    this.layouts = [next, ...(this.layouts ?? [])]
    await this.persist()
    return next
  }

  async update(id: string, patch: Partial<Pick<LayoutProfile, 'name' | 'description' | 'autoSwitch'>>): Promise<LayoutProfile> {
    await this.ensureLoaded()
    const current = await this.get(id)
    if (patch.name && patch.name !== current.name && this.nameExists(patch.name, current.id)) {
      throw new AppError('CONFLICT', `布局名称已存在：${patch.name}`, 409)
    }
    const next: LayoutProfile = {
      ...current,
      ...patch,
      name: (patch.name ?? current.name).trim(),
      updatedAt: new Date().toISOString()
    }
    const parsed = LayoutProfileSchema.parse(next)
    this.layouts = (this.layouts ?? []).map((layout) => (layout.id === current.id ? parsed : layout))
    await this.persist()
    return parsed
  }

  async remove(id: string): Promise<void> {
    await this.ensureLoaded()
    const current = await this.get(id)
    this.layouts = (this.layouts ?? []).filter((layout) => layout.id !== current.id)
    await this.persist()
  }

  private nameExists(name: string, exceptId?: string): boolean {
    const key = name.trim().toLocaleLowerCase('zh-CN')
    return (this.layouts ?? []).some(
      (layout) => layout.id !== exceptId && layout.name.trim().toLocaleLowerCase('zh-CN') === key
    )
  }

  private async ensureLoaded(): Promise<void> {
    if (this.layouts) return
    await ensureDir(this.paths.dataDir)
    try {
      const file = await readJsonFile<LayoutsFile>(this.paths.layoutsFile, LayoutsFileSchema, {
        schemaVersion: 1 as const,
        layouts: []
      })
      this.layouts = file.layouts
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'STORAGE_ERROR') throw error
      const quarantined = await quarantineCorruptFile(this.paths.layoutsFile)
      this.warning = quarantined
        ? `布局文件损坏，已隔离到 ${quarantined}`
        : '布局文件损坏，已重置为空'
      this.layouts = []
      await this.persist()
    }
  }

  private async persist(): Promise<void> {
    const data: LayoutsFile = { schemaVersion: 1, layouts: this.layouts ?? [] }
    await withLock(this.paths.layoutsLockFile, async () => {
      await atomicWriteJson(this.paths.layoutsFile, data, {
        backupDir: this.paths.layoutsBackupsDir,
        keepBackups: 50,
        backupPrefix: 'layouts'
      })
    })
  }
}
