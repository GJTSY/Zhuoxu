import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import { AppError } from '../../shared/errors'
import { ensureDir, pathExists } from './atomic'

export class FileLock {
  constructor(
    private readonly lockFile: string,
    private readonly staleMs = 30_000
  ) {}

  async acquire(timeoutMs = 5_000): Promise<void> {
    await ensureDir(dirname(this.lockFile))
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
      try {
        const handle = await fs.open(this.lockFile, 'wx')
        try {
          await handle.writeFile(
            JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2)
          )
        } finally {
          await handle.close()
        }
        return
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'EEXIST') {
          throw new AppError('STORAGE_ERROR', `无法获取文件锁：${this.lockFile}`, 500, undefined, error)
        }
        if (await this.isStale()) {
          await fs.unlink(this.lockFile).catch(() => undefined)
          continue
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    throw new AppError('BUSY', '另一个桌序操作正在进行，请稍后重试', 423, '如果长时间无响应，可以删除数据目录下的锁文件', this.lockFile)
  }

  async release(): Promise<void> {
    if (await pathExists(this.lockFile)) {
      await fs.unlink(this.lockFile).catch(() => undefined)
    }
  }

  private async isStale(): Promise<boolean> {
    try {
      const stat = await fs.stat(this.lockFile)
      return Date.now() - stat.mtimeMs > this.staleMs
    } catch {
      return true
    }
  }
}

export async function withLock<T>(
  lockFile: string,
  fn: () => Promise<T>,
  timeoutMs = 5_000
): Promise<T> {
  const lock = new FileLock(lockFile)
  await lock.acquire(timeoutMs)
  try {
    return await fn()
  } finally {
    await lock.release()
  }
}
