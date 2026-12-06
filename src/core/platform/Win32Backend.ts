import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { AppError } from '../../shared/errors'
import { DesktopSnapshotSchema } from '../../shared/schemas'
import type { DesktopSnapshot } from '../../shared/types'
import type {
  ApplyBackendOptions,
  ApplyBackendResult,
  ApplyPosition,
  DesktopBackend,
  RegistryBackupResult
} from './DesktopBackend'

interface RpcResponse {
  id?: number | string | null
  ok: boolean
  data?: unknown
  error?: {
    code?: string
    message?: string
    details?: unknown
  }
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
  timer: NodeJS.Timeout
}

export function resolveWin32HelperPath(): string {
  const candidates = [
    process.env.ZHUOXU_WIN32_HELPER,
    process.env.ZHUOXU_RESOURCES
      ? join(process.env.ZHUOXU_RESOURCES, 'win32', 'Zhuoxu.Win32.exe')
      : undefined,
    join(process.cwd(), 'resources', 'win32', 'Zhuoxu.Win32.exe')
  ].filter((value): value is string => Boolean(value))
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0] ?? ''
}

export class Win32Backend implements DesktopBackend {
  readonly kind = 'win32' as const
  private child: ChildProcessWithoutNullStreams | null = null
  private readonly pending = new Map<number, Pending>()
  private nextId = 0
  private stdoutBuffer = ''
  private lastStderr = ''

  constructor(private readonly helperPath: string, private readonly timeoutMs = 30_000) {}

  async ping(): Promise<{ version: string; protocolVersion: number }> {
    return this.call('ping')
  }

  async getState(): Promise<DesktopSnapshot> {
    const data = await this.call<unknown>('getState')
    const parsed = DesktopSnapshotSchema.safeParse(data)
    if (!parsed.success) {
      throw new AppError(
        'DESKTOP_BACKEND_UNAVAILABLE',
        'Win32 helper 返回了无效的桌面数据',
        500,
        '请检查 helper 版本与桌序版本是否匹配',
        parsed.error.issues
      )
    }
    return parsed.data
  }

  async applyPositions(
    positions: ApplyPosition[],
    options: ApplyBackendOptions
  ): Promise<ApplyBackendResult> {
    const data = await this.call<{
      moved?: number
      skipped?: number
      failed?: number
      saveViewState?: boolean
      helperVersion?: string
      warnings?: string[]
    }>('applyPositions', {
      positions,
      options: {
        saveViewState: options.saveViewState,
        dryRun: options.dryRun ?? false,
        fast: options.fast ?? false
      }
    })
    return {
      moved: Number(data.moved ?? 0),
      skipped: Number(data.skipped ?? 0),
      failed: Number(data.failed ?? 0),
      saveViewState: Boolean(data.saveViewState),
      helperVersion: String(data.helperVersion ?? ''),
      warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : []
    }
  }

  async saveViewState(): Promise<void> {
    await this.call('saveViewState')
  }

  async backupRegistry(destDir: string): Promise<RegistryBackupResult> {
    const data = await this.call<{ binPath?: string; regPath?: string }>('backupRegistry', { destDir })
    if (!data.binPath) {
      throw new AppError('STORAGE_ERROR', 'Win32 helper 没有返回注册表备份路径', 500)
    }
    return { binPath: data.binPath, regPath: data.regPath }
  }

  async dispose(): Promise<void> {
    const child = this.child
    this.child = null
    if (!child) return
    try {
      child.stdin.end()
      child.kill()
    } catch {
      // best effort
    }
    this.rejectAll(new AppError('DESKTOP_BACKEND_UNAVAILABLE', 'Win32 helper 已关闭', 503))
  }

  private async start(): Promise<void> {
    if (this.child) return
    if (!existsSync(this.helperPath)) {
      throw new AppError(
        'DESKTOP_BACKEND_UNAVAILABLE',
        '没有找到 Win32 组件',
        503,
        `请运行 npm run build:win32，或检查 ${this.helperPath}`
      )
    }

    const child = spawn(this.helperPath, ['--serve'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
    this.child = child
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.onStdout(chunk))
    child.stderr.on('data', (chunk: string) => {
      this.lastStderr = chunk.trim()
      if (this.lastStderr) console.error(`[zhuoxu-helper] ${this.lastStderr}`)
    })
    child.on('error', (error) => {
      this.child = null
      this.rejectAll(
        new AppError('DESKTOP_BACKEND_UNAVAILABLE', `Win32 helper 启动失败：${error.message}`, 503)
      )
    })
    child.on('exit', (code) => {
      this.child = null
      this.rejectAll(
        new AppError(
          'DESKTOP_BACKEND_UNAVAILABLE',
          `Win32 helper 已退出（code ${code ?? 'unknown'}）`,
          503,
          this.lastStderr || undefined
        )
      )
    })
  }

  private onStdout(chunk: string): void {
    this.stdoutBuffer += chunk
    while (true) {
      const index = this.stdoutBuffer.indexOf('\n')
      if (index < 0) break
      const line = this.stdoutBuffer.slice(0, index).trim()
      this.stdoutBuffer = this.stdoutBuffer.slice(index + 1)
      if (!line) continue
      this.handleLine(line)
    }
  }

  private handleLine(line: string): void {
    let response: RpcResponse
    try {
      response = JSON.parse(line) as RpcResponse
    } catch {
      console.error(`[zhuoxu-helper] invalid JSON: ${line.slice(0, 200)}`)
      return
    }
    if (typeof response.id !== 'number') return
    const pending = this.pending.get(response.id)
    if (!pending) return
    this.pending.delete(response.id)
    clearTimeout(pending.timer)
    if (response.ok) {
      pending.resolve(response.data)
    } else {
      pending.reject(
        new AppError(
          response.error?.code ?? 'DESKTOP_BACKEND_UNAVAILABLE',
          response.error?.message ?? 'Win32 helper 调用失败',
          500,
          undefined,
          response.error?.details
        )
      )
    }
  }

  private async call<T>(method: string, params?: unknown): Promise<T> {
    await this.start()
    const child = this.child
    if (!child) {
      throw new AppError('DESKTOP_BACKEND_UNAVAILABLE', 'Win32 helper 未运行', 503)
    }
    const id = ++this.nextId
    const payload = `${JSON.stringify({ id, method, params })}\n`
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(
          new AppError(
            'DESKTOP_BACKEND_UNAVAILABLE',
            `Win32 helper 调用超时：${method}`,
            504,
            'Explorer 可能正在重启，请稍后重试'
          )
        )
      }, this.timeoutMs)
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      })
      child.stdin.write(payload, (error) => {
        if (!error) return
        const pending = this.pending.get(id)
        if (!pending) return
        this.pending.delete(id)
        clearTimeout(pending.timer)
        reject(new AppError('DESKTOP_BACKEND_UNAVAILABLE', `无法写入 Win32 helper：${error.message}`, 503))
      })
    })
  }

  private rejectAll(error: unknown): void {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id)
      clearTimeout(pending.timer)
      pending.reject(error)
    }
  }
}
