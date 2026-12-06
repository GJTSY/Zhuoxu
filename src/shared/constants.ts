import type { AppSettings } from './types'

export const APP_NAME = '桌序'
export const APP_NAME_EN = 'Zhuoxu'
export const APP_ID = 'com.zhuoxu.app'
export const MCP_SERVER_NAME = 'zhuoxu'
export const CLI_NAME = 'zhuoxu'
export const DEFAULT_API_PORT = 17321

export const DATA_DIR_NAME = 'Zhuoxu'
export const APP_VERSION = '0.1.0'
export const DEFAULT_API_TOKEN = ''

export const DEFAULT_SETTINGS: AppSettings = {
  autoSwitch: false,
  autoStart: false,
  closeToTray: true,
  theme: 'dark',
  backupCount: 20,
  hotkeysEnabled: false,
  apiEnabled: true,
  apiPort: DEFAULT_API_PORT,
  apiToken: DEFAULT_API_TOKEN,
  advancedTools: false,
  startupRepair: false
}

export const IPC = {
  statusGet: 'status:get',
  layoutsList: 'layouts:list',
  layoutsGet: 'layouts:get',
  layoutsCapture: 'layouts:capture',
  layoutsApply: 'layouts:apply',
  layoutsDelete: 'layouts:delete',
  layoutsRename: 'layouts:rename',
  layoutsSetAutoSwitch: 'layouts:set-auto-switch',
  historyList: 'history:list',
  undo: 'history:undo',
  snakePlan: 'snake:plan',
  snakeStart: 'snake:start',
  snakePause: 'snake:pause',
  snakeResume: 'snake:resume',
  snakeStop: 'snake:stop',
  snakeInput: 'snake:input',
  snakeStateGet: 'snake:state',
  eventSnakeState: 'event:snake-state',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  openDataDir: 'app:open-data-dir',
  installMcp: 'opencode:install-mcp',
  captureLegacy: 'layouts:capture-legacy',
  eventLayoutsChanged: 'event:layouts-changed',
  eventStatusChanged: 'event:status-changed'
} as const
