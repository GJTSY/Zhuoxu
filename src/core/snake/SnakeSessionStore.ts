import { promises as fs } from 'node:fs'
import { SnakeSessionFileSchema } from '../../shared/schemas'
import type { SnakeSessionFile } from '../../shared/types'
import type { CorePaths } from '../paths'
import {
  atomicWriteJson,
  pathExists,
  quarantineCorruptFile,
  readJsonFile
} from '../fs/atomic'

export class SnakeSessionStore {
  constructor(private readonly paths: CorePaths) {}

  async read(): Promise<SnakeSessionFile | null> {
    const file = this.paths.snakeSessionFile
    if (!(await pathExists(file))) return null
    try {
      return await readJsonFile(file, SnakeSessionFileSchema)
    } catch {
      await quarantineCorruptFile(file)
      return null
    }
  }

  async write(session: SnakeSessionFile): Promise<void> {
    await atomicWriteJson(this.paths.snakeSessionFile, session)
  }

  async clear(): Promise<void> {
    const file = this.paths.snakeSessionFile
    if (await pathExists(file)) {
      await fs.unlink(file).catch(() => undefined)
    }
  }

  async exists(): Promise<boolean> {
    return pathExists(this.paths.snakeSessionFile)
  }
}
