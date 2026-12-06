import type {
  AppSettings,
  AppStatus,
  ApplyOptions,
  ApplyPlan,
  ApplyResult,
  CaptureInput,
  HistorySummary,
  LayoutProfile
} from './types'

export interface ZhuoxuApi {
  getStatus(): Promise<AppStatus>
  listLayouts(): Promise<LayoutProfile[]>
  getLayout(id: string): Promise<LayoutProfile>
  captureLayout(input: CaptureInput): Promise<LayoutProfile>
  applyLayout(id: string, options?: ApplyOptions): Promise<ApplyPlan | ApplyResult>
  deleteLayout(id: string): Promise<void>
  renameLayout(id: string, name: string): Promise<LayoutProfile>
  setLayoutAutoSwitch(id: string, enabled: boolean): Promise<LayoutProfile>
  listHistory(): Promise<HistorySummary[]>
  undo(historyId?: string): Promise<ApplyResult>
  getSettings(): Promise<AppSettings>
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  openDataDir(): Promise<void>
  installMcp(): Promise<{
    path: string
    shimPath: string
    configPath: string
    snippet: string
  }>
  captureLegacy(): Promise<LayoutProfile | null>
  onLayoutsChanged(callback: () => void): () => void
  onStatusChanged(callback: () => void): () => void
}
