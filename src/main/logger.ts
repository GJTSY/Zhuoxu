import { promises as fs } from 'node:fs'
import { join } from 'node:path'

export type Logger = (message: string) => void

export function createLogger(logDir: string): Logger {
  let queue: Promise<void> = Promise.resolve()
  return (message: string) => {
    const line = `${new Date().toISOString()} ${message}\n`
    queue = queue
      .then(async () => {
        await fs.mkdir(logDir, { recursive: true }).catch(() => undefined)
        await fs.appendFile(join(logDir, 'app.log'), line, 'utf8').catch(() => undefined)
      })
      .catch(() => undefined)
  }
}
