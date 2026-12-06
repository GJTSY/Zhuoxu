import { create } from 'zustand'
import type {
  AppSettings,
  AppStatus,
  ApplyPlan,
  CaptureInput,
  HistorySummary,
  LayoutProfile
} from '../../shared/types'

export interface ToastState {
  message: string
  type: 'success' | 'error' | 'info'
}

interface AppState {
  status: AppStatus | null
  layouts: LayoutProfile[]
  history: HistorySummary[]
  settings: AppSettings | null
  selectedId: string | null
  busy: boolean
  bootstrapped: boolean
  toast: ToastState | null
  settingsOpen: boolean
  snakeOpen: boolean
  captureOpen: boolean
  applyOpen: boolean
  applyPlan: ApplyPlan | null
  applyLayoutId: string | null
  bootstrap: () => Promise<void>
  refresh: () => Promise<void>
  select: (id: string) => void
  openSettings: (open: boolean) => void
  openSnake: (open: boolean) => void
  openCapture: (open: boolean) => void
  closeApply: () => void
  showToast: (message: string, type?: ToastState['type']) => void
  clearToast: () => void
  capture: (input: CaptureInput) => Promise<void>
  prepareApply: (id: string) => Promise<void>
  confirmApply: () => Promise<void>
  loadHistory: () => Promise<void>
  undo: (historyId?: string) => Promise<void>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
  toggleAutoSwitch: (id: string, enabled: boolean) => Promise<void>
  saveSettings: (patch: Partial<AppSettings>) => Promise<void>
  captureLegacy: () => Promise<void>
  installMcp: () => Promise<{
    path: string
    shimPath: string
    configPath: string
    snippet: string
  } | null>
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const hint = (error as Error & { hint?: string }).hint
    return hint ? `${error.message}：${hint}` : error.message
  }
  return String(error)
}

function api() {
  if (!window.zhuoxu) {
    throw new Error('桌序 preload 未加载，请通过 Electron 启动应用')
  }
  return window.zhuoxu
}

export const useAppStore = create<AppState>((set, get) => ({
  status: null,
  layouts: [],
  history: [],
  settings: null,
  selectedId: null,
  busy: false,
  bootstrapped: false,
  toast: null,
  settingsOpen: false,
  snakeOpen: false,
  captureOpen: false,
  applyOpen: false,
  applyPlan: null,
  applyLayoutId: null,

  bootstrap: async () => {
    set({ busy: true })
    try {
      const [status, layouts, settings] = await Promise.all([
        api().getStatus(),
        api().listLayouts(),
        api().getSettings()
      ])
      set({
        status,
        layouts,
        settings,
        selectedId: get().selectedId ?? layouts[0]?.id ?? null,
        busy: false,
        bootstrapped: true
      })
    } catch (error) {
      set({ busy: false, bootstrapped: true, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  refresh: async () => {
    try {
      const [status, layouts, settings] = await Promise.all([
        api().getStatus(),
        api().listLayouts(),
        api().getSettings()
      ])
      const selectedId = get().selectedId
      set({
        status,
        layouts,
        settings,
        selectedId: selectedId && layouts.some((layout) => layout.id === selectedId)
          ? selectedId
          : layouts[0]?.id ?? null
      })
    } catch (error) {
      set({ toast: { message: messageOf(error), type: 'error' } })
    }
  },

  select: (id) => set({ selectedId: id }),
  openSettings: (open) => set({ settingsOpen: open }),
  openSnake: (open) => set({ snakeOpen: open }),
  openCapture: (open) => set({ captureOpen: open }),
  closeApply: () => set({ applyOpen: false, applyPlan: null, applyLayoutId: null }),
  showToast: (message, type = 'info') => set({ toast: { message, type } }),
  clearToast: () => set({ toast: null }),

  capture: async (input) => {
    set({ busy: true })
    try {
      const layout = await api().captureLayout(input)
      await get().refresh()
      set({
        selectedId: layout.id,
        captureOpen: false,
        busy: false,
        toast: { message: `已抓取布局：${layout.name}`, type: 'success' }
      })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  prepareApply: async (id) => {
    set({ busy: true })
    try {
      const result = await api().applyLayout(id, { dryRun: true })
      if ('moves' in result) {
        set({ applyPlan: result, applyLayoutId: id, applyOpen: true, busy: false })
      } else {
        set({ busy: false, toast: { message: '无法生成应用计划', type: 'error' } })
      }
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  confirmApply: async () => {
    const id = get().applyLayoutId
    if (!id) return
    set({ busy: true })
    try {
      const result = await api().applyLayout(id)
      await get().refresh()
      const applied = 'applied' in result ? result.applied : 0
      const failed = 'failed' in result ? result.failed : 0
      const saved = 'saveViewState' in result ? result.saveViewState : false
      const warning = failed > 0 || !saved
      set({
        busy: false,
        applyOpen: false,
        applyPlan: null,
        applyLayoutId: null,
        toast: {
          message: failed > 0
            ? `已移动 ${applied} 个图标，${failed} 个未生效`
            : !saved
              ? `已移动 ${applied} 个图标，但视图状态未保存`
              : applied > 0
                ? `已应用布局，移动 ${applied} 个图标`
                : '布局已经就位，无需移动',
          type: warning ? 'error' : 'success'
        }
      })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  loadHistory: async () => {
    try {
      const history = await api().listHistory()
      set({ history })
    } catch (error) {
      set({ toast: { message: messageOf(error), type: 'error' } })
    }
  },

  undo: async (historyId) => {
    set({ busy: true })
    try {
      const result = await api().undo(historyId)
      await get().refresh()
      const history = await api().listHistory().catch(() => get().history)
      set({
        history,
        busy: false,
        toast: {
          message: result.applied > 0 ? `已撤销，恢复 ${result.applied} 个图标` : '没有需要恢复的图标',
          type: 'success'
        }
      })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  rename: async (id, name) => {
    set({ busy: true })
    try {
      const layout = await api().renameLayout(id, name)
      await get().refresh()
      set({ busy: false, toast: { message: `已重命名为：${layout.name}`, type: 'success' } })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  remove: async (id) => {
    set({ busy: true })
    try {
      await api().deleteLayout(id)
      await get().refresh()
      set({ busy: false, toast: { message: '布局已删除', type: 'success' } })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  toggleAutoSwitch: async (id, enabled) => {
    set({ busy: true })
    try {
      await api().setLayoutAutoSwitch(id, enabled)
      await get().refresh()
      set({
        busy: false,
        toast: {
          message: enabled ? '已标记为自动切换候选（M3 生效）' : '已取消自动切换候选',
          type: 'info'
        }
      })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  saveSettings: async (patch) => {
    set({ busy: true })
    try {
      const settings = await api().updateSettings(patch)
      set({ settings, busy: false, toast: { message: '设置已保存', type: 'success' } })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  captureLegacy: async () => {
    set({ busy: true })
    try {
      const layout = await api().captureLegacy()
      await get().refresh()
      set({
        selectedId: layout?.id ?? get().selectedId,
        busy: false,
        toast: {
          message: layout ? `已导入旧版布局：${layout.name}` : '没有找到旧版布局',
          type: layout ? 'success' : 'info'
        }
      })
    } catch (error) {
      set({ busy: false, toast: { message: messageOf(error), type: 'error' } })
    }
  },

  installMcp: async () => {
    try {
      const result = await api().installMcp()
      await navigator.clipboard.writeText(result.snippet).catch(() => undefined)
      set({
        toast: {
          message: `已注册到 OpenCode：${result.configPath}`,
          type: 'success'
        }
      })
      return result
    } catch (error) {
      set({ toast: { message: messageOf(error), type: 'error' } })
      return null
    }
  }
}))
