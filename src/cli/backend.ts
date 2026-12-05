import { existsSync } from 'node:fs'
import { createCore, type AppCore } from '../core'
import type { DesktopBackend } from '../core/platform/DesktopBackend'
import { MockDesktopBackend } from '../core/platform/MockDesktopBackend'
import { resolveWin32HelperPath, Win32Backend } from '../core/platform/Win32Backend'

export function createCliBackend(): DesktopBackend {
  const helperPath = resolveWin32HelperPath()
  if (helperPath && existsSync(helperPath)) {
    return new Win32Backend(helperPath)
  }
  return new MockDesktopBackend()
}

export async function createCliCore(dataDir?: string): Promise<AppCore> {
  return createCore({ dataDir, backend: createCliBackend() })
}
