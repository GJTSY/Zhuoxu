import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { MenuItemConstructorOptions, NativeImage } from 'electron'
import { createCore, type AppCore } from '../core'
import type { DesktopBackend } from '../core/platform/DesktopBackend'
import { MockDesktopBackend } from '../core/platform/MockDesktopBackend'
import { Win32Backend } from '../core/platform/Win32Backend'
import { AppError, toApiError } from '../shared/errors'
import { APP_ID, IPC } from '../shared/constants'
import type {
  AppSettings,
  ApplyOptions,
  CaptureInput,
  IpcResult,
  SnakeConfig,
  SnakeDirection,
  SnakeState
} from '../shared/types'
import { seedDemoLayouts } from './demo'
import { DisplayWatcher } from './displayWatcher'
import { createLogger, type Logger } from './logger'
import { installOpenCode } from './opencode'
import { startApiServer, type ApiServer } from './api/server'
import { SnakeController } from './snake'

const dirname = fileURLToPath(new URL('.', import.meta.url))
const startHidden = process.argv.includes('--hidden')

app.setName('Zhuoxu')
app.setAppUserModelId(APP_ID)
app.setPath('userData', join(app.getPath('appData'), 'Zhuoxu'))

let core: AppCore | null = null
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let displayWatcher: DisplayWatcher | null = null
let snake: SnakeController | null = null
let snakePausedBefore = false
let apiServer: ApiServer | null = null
let logger: Logger | null = null
let isQuitting = false
let closeToTray = true

function getCore(): AppCore {
  if (!core) throw new AppError('INTERNAL_ERROR', '桌序核心尚未初始化', 500)
  return core
}

function getSnake(): SnakeController {
  if (!snake) throw new AppError('INTERNAL_ERROR', '贪吃蛇尚未初始化', 500)
  return snake
}

function broadcastSnakeState(state: SnakeState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.eventSnakeState, state)
  }
}

function notify(title: string, body: string): void {
  try {
    new Notification({ title, body }).show()
  } catch {
    // notifications are optional
  }
}

function loadTrayIcon(): NativeImage {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
  const image = nativeImage.createFromPath(iconPath)
  if (!image.isEmpty()) return image
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1ZkAAAAASUVORK5CYII='
  )
}

function broadcast(channel: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel)
  }
}

function broadcastLayoutsChanged(): void {
  broadcast(IPC.eventLayoutsChanged)
  broadcast(IPC.eventStatusChanged)
}

function broadcastStatusChanged(): void {
  broadcast(IPC.eventStatusChanged)
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function createWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showWindow()
    return
  }

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#0b0f17',
    title: '桌序',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0b0f17',
      symbolColor: '#cbd5e1',
      height: 40
    },
    webPreferences: {
      preload: join(dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (!startHidden) mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && closeToTray) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(dirname, '../renderer/index.html'))
  }
}

async function captureQuick(): Promise<void> {
  try {
    const current = getCore()
    const name = `快速抓取 ${new Date().toLocaleString('zh-CN')}`
    await current.service.capture({ name })
    broadcastLayoutsChanged()
    try {
      new Notification({ title: '桌序', body: `已抓取布局：${name}` }).show()
    } catch {
      // notifications are optional
    }
  } catch (error) {
    dialog.showErrorBox('抓取失败', error instanceof Error ? error.message : String(error))
  }
}

async function refreshTrayMenu(): Promise<void> {
  if (!tray) return
  const settings = await getCore().settings.get()
  const template: MenuItemConstructorOptions[] = [
    { label: '打开桌序', click: showWindow },
    { label: '抓取当前布局', click: () => void captureQuick() },
    { type: 'separator' },
    {
      label: '自动切换',
      type: 'checkbox',
      checked: settings.autoSwitch,
      click: (item) => {
        void (async () => {
          await getCore().settings.update({ autoSwitch: item.checked })
          logger?.(`[settings] autoSwitch=${item.checked}`)
          broadcastStatusChanged()
          await refreshTrayMenu()
        })()
      }
    },
    {
      label: '暂停自动切换',
      type: 'checkbox',
      checked: displayWatcher?.isPaused() ?? false,
      click: (item) => {
        displayWatcher?.pause(item.checked)
        void refreshTrayMenu()
      }
    },
    { type: 'separator' },
    { label: '退出桌序', click: () => { isQuitting = true; app.quit() } }
  ]
  tray.setContextMenu(Menu.buildFromTemplate(template))
}

function createTray(): void {
  tray = new Tray(loadTrayIcon())
  tray.setToolTip('桌序 — 桌面图标布局管理器')
  tray.on('double-click', showWindow)
  void refreshTrayMenu()
}

function applyAutoStart(enabled: boolean): void {
  if (process.platform !== 'win32' || !app.isPackaged) return
  app.setLoginItemSettings({
    openAtLogin: enabled,
    name: 'Zhuoxu',
    path: process.execPath,
    args: ['--hidden']
  })
}

function applyRuntimeSettings(settings: AppSettings): void {
  closeToTray = settings.closeToTray
  applyAutoStart(settings.autoStart)
  broadcastStatusChanged()
  void refreshTrayMenu()
}

async function wrap<T>(fn: () => Promise<T> | T): Promise<IpcResult<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (error) {
    return { ok: false, error: toApiError(error) }
  }
}

async function restartApi(): Promise<void> {
  if (apiServer) {
    await apiServer.close().catch(() => undefined)
    apiServer = null
  }
  const current = getCore()
  const settings = await current.settings.get()
  if (!settings.apiEnabled) {
    logger?.('[api] disabled')
    return
  }
  try {
    apiServer = await startApiServer(current, {
      port: settings.apiPort,
      token: settings.apiToken,
      onChanged: broadcastLayoutsChanged,
      onSettingsChanged: applyRuntimeSettings,
      log: logger ?? undefined
    })
    broadcastStatusChanged()
  } catch (error) {
    logger?.(`[api] failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.statusGet, () => wrap(() => getCore().service.status()))
  ipcMain.handle(IPC.layoutsList, () => wrap(() => getCore().service.list()))
  ipcMain.handle(IPC.layoutsGet, (_event, id: string) => wrap(() => getCore().service.get(id)))
  ipcMain.handle(IPC.layoutsCapture, (_event, input: CaptureInput) => wrap(async () => {
    const profile = await getCore().service.capture(input)
    broadcastLayoutsChanged()
    return profile
  }))
  ipcMain.handle(IPC.layoutsApply, (_event, id: string, options?: ApplyOptions) => wrap(async () => {
    const result = await getCore().service.apply(id, options)
    broadcastLayoutsChanged()
    return result
  }))
  ipcMain.handle(IPC.layoutsDelete, (_event, id: string) => wrap(async () => {
    await getCore().service.remove(id)
    broadcastLayoutsChanged()
    return undefined
  }))
  ipcMain.handle(IPC.layoutsRename, (_event, id: string, name: string) => wrap(async () => {
    const profile = await getCore().service.rename(id, name)
    broadcastLayoutsChanged()
    return profile
  }))
  ipcMain.handle(IPC.layoutsSetAutoSwitch, (_event, id: string, enabled: boolean) => wrap(async () => {
    const profile = await getCore().service.setAutoSwitch(id, enabled)
    broadcastLayoutsChanged()
    return profile
  }))
  ipcMain.handle(IPC.historyList, () => wrap(() => getCore().history.summaries()))
  ipcMain.handle(IPC.undo, (_event, historyId?: string) => wrap(async () => {
    const result = await getCore().service.undo(historyId)
    broadcastLayoutsChanged()
    return result
  }))
  ipcMain.handle(IPC.snakePlan, (_event, config: SnakeConfig) => wrap(() => getSnake().plan(config)))
  ipcMain.handle(IPC.snakeStart, (_event, config: SnakeConfig) => wrap(() => getSnake().start(config)))
  ipcMain.handle(IPC.snakePause, () => wrap(() => getSnake().pause()))
  ipcMain.handle(IPC.snakeResume, () => wrap(() => getSnake().resume()))
  ipcMain.handle(IPC.snakeStop, () => wrap(() => getSnake().stop()))
  ipcMain.handle(IPC.snakeInput, (_event, direction: SnakeDirection) => wrap(() => getSnake().input(direction)))
  ipcMain.handle(IPC.snakeStateGet, () => wrap(() => getSnake().getState()))
  ipcMain.handle(IPC.settingsGet, () => wrap(() => getCore().service.settingsSnapshot()))
  ipcMain.handle(IPC.settingsUpdate, (_event, patch: Partial<AppSettings>) => wrap(async () => {
    const settings = await getCore().settings.update(patch)
    applyRuntimeSettings(settings)
    logger?.(`[settings] ${Object.keys(patch).join(',')}`)
    if (patch.apiEnabled !== undefined || patch.apiPort !== undefined) {
      void restartApi()
    }
    return settings
  }))
  ipcMain.handle(IPC.openDataDir, () => wrap(async () => {
    const error = await shell.openPath(getCore().paths.dataDir)
    if (error) throw new AppError('INTERNAL_ERROR', error, 500)
  }))
  ipcMain.handle(IPC.installMcp, () => wrap(async () => {
    const result = await installOpenCode({
      appExe: process.execPath,
      resourcesDir: app.isPackaged
        ? process.resourcesPath
        : join(app.getAppPath(), 'resources'),
      appDataDir: getCore().paths.dataDir
    })
    logger?.(`[opencode] mcp config ${result.configPath}`)
    return result
  }))
  ipcMain.handle(IPC.captureLegacy, () => wrap(() => getCore().service.captureLegacy()))
}

function createBackend(): DesktopBackend {
  if (process.platform === 'win32') {
    const helperPath = app.isPackaged
      ? join(process.resourcesPath, 'win32', 'Zhuoxu.Win32.exe')
      : join(app.getAppPath(), 'resources', 'win32', 'Zhuoxu.Win32.exe')
    if (existsSync(helperPath)) {
      return new Win32Backend(helperPath)
    }
  }
  return new MockDesktopBackend()
}

async function bootstrap(): Promise<void> {
  try {
    core = await createCore({
      backend: createBackend()
    })
    const settings = await core.settings.get()
    closeToTray = settings.closeToTray
    applyAutoStart(settings.autoStart)
    logger = createLogger(core.paths.logsDir)
    logger(`[app] started backend=${core.backend.kind}`)
    if (!app.isPackaged && core.backend.kind === 'mock') {
      await seedDemoLayouts(core)
    }
    displayWatcher = new DisplayWatcher(core, logger, broadcastLayoutsChanged, notify)
    snake = new SnakeController({
      core,
      dirname,
      log: (message) => logger?.(message),
      onState: broadcastSnakeState,
      onStarted: () => {
        snakePausedBefore = displayWatcher?.isPaused() ?? false
        displayWatcher?.pause(true)
        mainWindow?.minimize()
      },
      onStopped: () => {
        displayWatcher?.pause(snakePausedBefore)
        if (!isQuitting) showWindow()
      },
      notify
    })
    await snake.recover()
    registerIpc()
    Menu.setApplicationMenu(null)
    createWindow()
    createTray()
    displayWatcher.start()
    await restartApi()
    screen.on('display-added', () => {
      if (snake?.isActive()) void snake.stop().catch(() => undefined)
      broadcastStatusChanged()
    })
    screen.on('display-removed', () => {
      if (snake?.isActive()) void snake.stop().catch(() => undefined)
      broadcastStatusChanged()
    })
    screen.on('display-metrics-changed', () => broadcastStatusChanged())
  } catch (error) {
    dialog.showErrorBox('桌序启动失败', error instanceof Error ? error.message : String(error))
    app.quit()
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  let quitInProgress = false
  app.on('before-quit', (event) => {
    if (quitInProgress) return
    quitInProgress = true
    isQuitting = true
    displayWatcher?.dispose()
    logger?.('[app] quitting')
    if (snake?.isActive()) {
      event.preventDefault()
      void (async () => {
        await snake?.stop().catch(() => undefined)
        await apiServer?.close().catch(() => undefined)
        apiServer = null
        await core?.backend.dispose().catch(() => undefined)
        app.quit()
      })()
      return
    }
    void apiServer?.close()
    apiServer = null
    void core?.backend.dispose()
  })
  app.on('window-all-closed', () => {
    if (!closeToTray) app.quit()
  })
  void app.whenReady().then(bootstrap)
}
