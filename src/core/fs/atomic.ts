import { promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ZodType } from 'zod'

import { AppError } from '../../shared/errors'

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
}

export async function pathExists(file: string): Promise<boolean> {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

export async function pruneBackups(dir: string, keep: number): Promise<void> {
  if (keep <= 0) return
  try {
    const entries = await fs.readdir(dir)
    const files = entries.filter((name) => name.endsWith('.bak')).sort()
    const excess = files.length - keep
    for (let i = 0; i < excess; i += 1) {
      await fs.unlink(join(dir, files[i])).catch(() => undefined)
    }
  } catch {
    // backup pruning must never block the main operation
  }
}

export interface AtomicWriteOptions {
  backupDir?: string
  keepBackups?: number
  backupPrefix?: string
}

export async function atomicWriteFile(
  file: string,
  content: string | Uint8Array,
  options: AtomicWriteOptions = {}
): Promise<void> {
  await ensureDir(dirname(file))

  if (options.backupDir && (await pathExists(file))) {
    await ensureDir(options.backupDir)
    const prefix = options.backupPrefix || basename(file)
    const backup = join(options.backupDir, `${prefix}.${timestamp()}.${randomUUID().slice(0, 8)}.bak`)
    await fs.copyFile(file, backup)
    await pruneBackups(options.backupDir, options.keepBackups ?? 20)
  }

  const tmp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomUUID()}.tmp`)
  const handle = await fs.open(tmp, 'w')
  try {
    await handle.writeFile(content)
    await handle.sync()
  } finally {
    await handle.close()
  }

  let renamed = false
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await fs.rename(tmp, file)
      renamed = true
      break
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') break
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)))
    }
  }

  if (!renamed) {
    await fs.copyFile(tmp, file)
    await fs.unlink(tmp).catch(() => undefined)
  }
}

export async function atomicWriteJson(
  file: string,
  data: unknown,
  options: AtomicWriteOptions = {}
): Promise<void> {
  await atomicWriteFile(file, `${JSON.stringify(data, null, 2)}\n`, options)
}

export async function readJsonFile<T>(
  file: string,
  schema: ZodType<T, any, any>,
  fallback: T | null = null
): Promise<T> {
  if (!(await pathExists(file))) {
    if (fallback !== null) return fallback
    throw new AppError('STORAGE_ERROR', `文件不存在：${file}`, 500)
  }
  try {
    const raw = await fs.readFile(file, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    const result = schema.safeParse(parsed)
    if (!result.success) {
      throw new AppError('STORAGE_ERROR', `数据格式不正确：${basename(file)}`, 500, '请检查数据文件或从备份恢复', result.error.issues)
    }
    return result.data
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('STORAGE_ERROR', `无法读取 ${basename(file)}`, 500, undefined, error)
  }
}

export async function quarantineCorruptFile(file: string): Promise<string | null> {
  if (!(await pathExists(file))) return null
  const dest = `${file}.corrupt-${timestamp()}`
  await fs.rename(file, dest).catch(() => undefined)
  return dest
}
