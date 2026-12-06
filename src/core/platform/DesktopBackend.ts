import type { DesktopSnapshot } from '../../shared/types'

export interface ApplyPosition {
  index: number
  x: number
  y: number
}

export interface ApplyBackendOptions {
  saveViewState: boolean
  dryRun?: boolean
  fast?: boolean
}

export interface ApplyBackendResult {
  moved: number
  skipped: number
  failed: number
  saveViewState: boolean
  helperVersion: string
  warnings: string[]
}

export interface RegistryBackupResult {
  binPath: string
  regPath?: string
}

export interface DesktopBackend {
  readonly kind: 'win32' | 'mock'
  getState(): Promise<DesktopSnapshot>
  applyPositions(positions: ApplyPosition[], options: ApplyBackendOptions): Promise<ApplyBackendResult>
  saveViewState(): Promise<void>
  backupRegistry(destDir: string): Promise<RegistryBackupResult>
  ping(): Promise<{ version: string; protocolVersion: number }>
  dispose(): Promise<void>
}
