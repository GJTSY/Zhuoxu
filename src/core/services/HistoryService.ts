import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AppError } from '../../shared/errors'
import { HistoryFileSchema } from '../../shared/schemas'
import type {
  DesktopSnapshot,
  HistoryEntry,
  HistorySummary,
  LayoutIcon,
  LayoutProfile
} from '../../shared/types'
import type { CorePaths } from '../paths'
import { atomicWriteJson, ensureDir, readJsonFile } from '../fs/atomic'
import { buildTopology } from './TopologyService'

function iconsFromSnapshot(snapshot: DesktopSnapshot): LayoutIcon[] {
  return snapshot.items.map((item) => {
    const monitor = snapshot.monitors.find((entry) => entry.device === item.monitor)
    return {
      name: item.name,
      index: item.index,
      screenX: item.screenX,
      screenY: item.screenY,
      monitor: item.monitor,
      localX: monitor ? item.screenX - monitor.rect.left : item.screenX,
      localY: monitor ? item.screenY - monitor.rect.top : item.screenY
    }
  })
}

export class HistoryService {
  constructor(
    private readonly paths: CorePaths,
    private readonly keep = 20
  ) {}

  async create(
    snapshot: DesktopSnapshot,
    source: HistoryEntry['source'],
    layout: LayoutProfile | null,
    note = ''
  ): Promise<HistoryEntry> {
    await ensureDir(this.paths.historyDir)
    const entry: HistoryEntry = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      source,
      layoutId: layout?.id ?? null,
      layoutName: layout?.name ?? null,
      topology: buildTopology(snapshot),
      icons: iconsFromSnapshot(snapshot),
      note
    }
    const file = join(this.paths.historyDir, `${entry.createdAt.replace(/[:.]/g, '-')}-${entry.id}.json`)
    await atomicWriteJson(file, { schemaVersion: 1, entry })
    await this.prune()
    return entry
  }

  async list(limit = 20): Promise<HistoryEntry[]> {
    await ensureDir(this.paths.historyDir)
    const entries = await fs.readdir(this.paths.historyDir).catch(() => [])
    const files = entries.filter((name) => name.endsWith('.json')).sort().reverse().slice(0, limit)
    const result: HistoryEntry[] = []
    for (const file of files) {
      try {
        const parsed = await readJsonFile(join(this.paths.historyDir, file), HistoryFileSchema)
        result.push(parsed.entry)
      } catch {
        // ignore corrupt history file; it must not block the app
      }
    }
    return result
  }

  async summaries(limit = 20): Promise<HistorySummary[]> {
    const entries = await this.list(limit)
    return entries.map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      source: entry.source,
      layoutId: entry.layoutId,
      layoutName: entry.layoutName,
      note: entry.note,
      iconCount: entry.icons.length,
      monitorCount: entry.topology.monitorCount
    }))
  }

  async latest(): Promise<HistoryEntry | null> {
    const entries = await this.list(1)
    return entries[0] ?? null
  }

  async get(id: string): Promise<HistoryEntry> {
    const entries = await this.list(this.keep)
    const found = entries.find((entry) => entry.id === id)
    if (!found) {
      throw new AppError('NOT_FOUND', '撤销记录不存在', 404)
    }
    return found
  }

  async prune(): Promise<void> {
    await ensureDir(this.paths.historyDir)
    const entries = await fs.readdir(this.paths.historyDir).catch(() => [])
    const files = entries.filter((name) => name.endsWith('.json')).sort()
    const excess = files.length - this.keep
    for (let i = 0; i < excess; i += 1) {
      await fs.unlink(join(this.paths.historyDir, files[i])).catch(() => undefined)
    }
  }
}
