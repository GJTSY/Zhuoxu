import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '../shared/constants'
import type { ZhuoxuApi } from '../shared/ipc'
import type {
  AppSettings,
  ApplyOptions,
  CaptureInput,
  IpcResult,
  SnakeConfig,
  SnakeDirection,
  SnakeState
} from '../shared/types'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & {
      code?: string
      hint?: string
      details?: unknown
    }
    error.code = result.error.code
    error.hint = result.error.hint
    error.details = result.error.details
    throw error
  }
  return result.data
}

const api: ZhuoxuApi = {
  getStatus: () => invoke(IPC.statusGet),
  listLayouts: () => invoke(IPC.layoutsList),
  getLayout: (id: string) => invoke(IPC.layoutsGet, id),
  captureLayout: (input: CaptureInput) => invoke(IPC.layoutsCapture, input),
  applyLayout: (id: string, options?: ApplyOptions) => invoke(IPC.layoutsApply, id, options),
  deleteLayout: (id: string) => invoke(IPC.layoutsDelete, id),
  renameLayout: (id: string, name: string) => invoke(IPC.layoutsRename, id, name),
  setLayoutAutoSwitch: (id: string, enabled: boolean) => invoke(IPC.layoutsSetAutoSwitch, id, enabled),
  listHistory: () => invoke(IPC.historyList),
  undo: (historyId?: string) => invoke(IPC.undo, historyId),
  planSnake: (config: SnakeConfig) => invoke(IPC.snakePlan, config),
  startSnake: (config: SnakeConfig) => invoke(IPC.snakeStart, config),
  pauseSnake: () => invoke(IPC.snakePause),
  resumeSnake: () => invoke(IPC.snakeResume),
  stopSnake: () => invoke(IPC.snakeStop),
  snakeInput: (direction: SnakeDirection) => invoke(IPC.snakeInput, direction),
  getSnakeState: () => invoke(IPC.snakeStateGet),
  onSnakeState: (callback: (state: SnakeState) => void) => {
    const listener = (_event: unknown, state: SnakeState): void => callback(state)
    ipcRenderer.on(IPC.eventSnakeState, listener)
    return () => {
      ipcRenderer.removeListener(IPC.eventSnakeState, listener)
    }
  },
  getSettings: () => invoke(IPC.settingsGet),
  updateSettings: (patch: Partial<AppSettings>) => invoke(IPC.settingsUpdate, patch),
  openDataDir: () => invoke(IPC.openDataDir),
  installMcp: () => invoke(IPC.installMcp),
  captureLegacy: () => invoke(IPC.captureLegacy),
  onLayoutsChanged: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on(IPC.eventLayoutsChanged, listener)
    return () => {
      ipcRenderer.removeListener(IPC.eventLayoutsChanged, listener)
    }
  },
  onStatusChanged: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on(IPC.eventStatusChanged, listener)
    return () => {
      ipcRenderer.removeListener(IPC.eventStatusChanged, listener)
    }
  }
}

contextBridge.exposeInMainWorld('zhuoxu', api)
