export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface MonitorInfo {
  device: string
  rect: Rect
  workArea: Rect
  primary: boolean
  dpi: number
  scale: number
}

export interface ViewFlags {
  autoArrange: boolean
  snapToGrid: boolean
  raw: number
}

export interface DesktopItem {
  index: number
  name: string
  x: number
  y: number
  screenX: number
  screenY: number
  monitor: string
}

export interface DesktopSnapshot {
  capturedAt: string
  viewRect: Rect
  virtualRect: Rect
  monitors: MonitorInfo[]
  items: DesktopItem[]
  iconSize: number
  spacing: { x: number; y: number }
  flags: ViewFlags
}

export interface LayoutIcon {
  name: string
  index: number
  screenX: number
  screenY: number
  monitor: string
  localX: number
  localY: number
}

export type TopologyClass = 'single' | 'extend' | 'unknown'

export interface TopologyMonitor {
  device: string
  rect: Rect
  primary: boolean
  dpi: number
  scale: number
}

export interface TopologySignature {
  hash: string
  class: TopologyClass
  virtualRect: Rect
  monitors: TopologyMonitor[]
  monitorCount: number
  primaryDevice: string
}

export interface LayoutProfile {
  schemaVersion: 1
  id: string
  name: string
  description: string
  createdAt: string
  updatedAt: string
  topology: TopologySignature
  snapshot: {
    viewRect: Rect
    virtualRect: Rect
    monitors: MonitorInfo[]
    iconSize: number
    spacing: { x: number; y: number }
    flags: ViewFlags
  }
  icons: LayoutIcon[]
  autoSwitch: boolean
}

export interface ApplyMove {
  itemIndex: number
  name: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  monitor: string
  screenX: number
  screenY: number
}

export interface ApplyMissing {
  name: string
  reason: 'not-on-desktop' | 'monitor-missing' | 'out-of-bounds'
}

export interface ApplyPlan {
  layoutId: string
  layoutName: string
  topologyMatch: 'exact' | 'same-monitors' | 'partial' | 'none'
  targetMonitorSummary: string
  moves: ApplyMove[]
  missing: ApplyMissing[]
  unchanged: number
  warnings: string[]
}

export interface ApplyResult {
  applied: number
  skipped: number
  failed: number
  verified: number
  saveViewState: boolean
  undoId: string
  durationMs: number
  plan: ApplyPlan
}

export interface AppStatus {
  appVersion: string
  helperVersion: string | null
  backend: 'win32' | 'mock' | 'unavailable'
  platform: string
  topology: TopologySignature | null
  snapshot: DesktopSnapshot | null
  layouts: number
  autoSwitch: boolean
  lastError: string | null
}

export interface AppSettings {
  autoSwitch: boolean
  autoStart: boolean
  closeToTray: boolean
  theme: 'system' | 'dark' | 'light'
  backupCount: number
  hotkeysEnabled: boolean
  apiEnabled: boolean
  apiPort: number
  apiToken: string
  advancedTools: boolean
  startupRepair: boolean
}

export interface ApiError {
  code: string
  message: string
  hint?: string
  details?: unknown
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError }
export type IpcResult<T> = ApiResult<T>

export interface HistoryEntry {
  id: string
  createdAt: string
  source: 'manual' | 'auto' | 'undo'
  layoutId: string | null
  layoutName: string | null
  topology: TopologySignature
  icons: LayoutIcon[]
  note: string
}

export interface HistorySummary {
  id: string
  createdAt: string
  source: HistoryEntry['source']
  layoutId: string | null
  layoutName: string | null
  note: string
  iconCount: number
  monitorCount: number
}

export type SnakeMode = 'classic' | 'full'
export type SnakeSpeed = 'relaxed' | 'normal' | 'hard'
export type SnakePhase =
  | 'idle'
  | 'starting'
  | 'running'
  | 'paused'
  | 'gameOver'
  | 'restoring'
  | 'error'
export type SnakeDirection = 'up' | 'down' | 'left' | 'right'
export type SnakeParkingMode = 'none' | 'other-monitor' | 'same-monitor'

export interface SnakeCell {
  col: number
  row: number
}

export interface SnakePlayfield {
  device: string
  rect: Rect
  workArea: Rect
  originX: number
  originY: number
  spacing: { x: number; y: number }
  columns: number
  rows: number
  scale: number
}

export interface SnakeConfig {
  mode: SnakeMode
  length: number
  speed: SnakeSpeed
  displayDevice?: string
}

export interface SnakeSetupPlan {
  ok: boolean
  message?: string
  parkingMode: SnakeParkingMode
  playfield: SnakePlayfield | null
  snakeLength: number
  parkedCount: number
  warnings: string[]
}

export interface SnakeState {
  phase: SnakePhase
  score: number
  length: number
  maxLength: number
  speedMs: number
  head: SnakeCell
  body: SnakeCell[]
  food: SnakeCell
  playfield: SnakePlayfield | null
  parkingMode: SnakeParkingMode
  displayLabel: string
  pausedReason?: string
  lastError?: string
}

export interface SnakeStartResult {
  state: SnakeState
  warnings: string[]
}

export interface SnakeSessionIcon {
  index: number
  name: string
  screenX: number
  screenY: number
  monitor: string
  localX: number
  localY: number
}

export interface SnakeSessionFile {
  schemaVersion: 1
  id: string
  startedAt: string
  config: SnakeConfig
  playfield: SnakePlayfield
  icons: SnakeSessionIcon[]
  snakeIcons: number[]
  parkedIcons: number[]
}

export interface CaptureInput {
  name: string
  description?: string
  autoSwitch?: boolean
}

export interface ApplyOptions {
  dryRun?: boolean
  allowMissing?: boolean
  missingMonitorPolicy?: 'skip' | 'primary'
  source?: 'manual' | 'auto'
}
