import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  Play,
  Sparkles,
  Terminal
} from 'lucide-react'
import { APP_NAME_EN } from '../../../shared/constants'
import type { ApplyPlan } from '../../../shared/types'
import { useAppStore } from '../store'
import { formatTime } from '../lib/format'
import {
  Badge,
  Button,
  Field,
  Modal,
  SectionTitle,
  SettingsRow,
  Switch
} from './ui'

export function CaptureDialog(): ReactNode {
  const open = useAppStore((state) => state.captureOpen)
  const busy = useAppStore((state) => state.busy)
  const status = useAppStore((state) => state.status)
  const openCapture = useAppStore((state) => state.openCapture)
  const capture = useAppStore((state) => state.capture)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [autoSwitch, setAutoSwitch] = useState(false)

  useEffect(() => {
    if (!open) return
    const mode = (status?.topology?.monitorCount ?? 0) >= 2 ? '扩展布局' : '单屏布局'
    const stamp = new Date().toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
    setName(`${mode} · ${stamp}`)
    setDescription('')
    setAutoSwitch(false)
  }, [open, status?.topology?.monitorCount])

  return (
    <Modal
      open={open}
      title="抓取当前桌面布局"
      subtitle="保存图标的显示名称和屏幕坐标；不会读取、修改任何桌面文件内容。"
      onClose={() => openCapture(false)}
      width="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => openCapture(false)}>取消</Button>
          <Button
            variant="primary"
            disabled={busy || !name.trim()}
            onClick={() => void capture({ name, description, autoSwitch })}
          >
            <Sparkles className="h-4 w-4" />
            抓取并保存
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 rounded-lg border border-blue-400/15 bg-blue-500/10 px-3 py-2 text-[11px] leading-5 text-blue-200">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          当前检测到 {status?.snapshot?.items.length ?? 0} 个图标、{status?.topology?.monitorCount ?? 0} 台显示器
        </div>
        <Field label="布局名称">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：扩展布局"
            className="h-9 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400/40"
            autoFocus
          />
        </Field>
        <Field label="描述（可选）">
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="例如：外接屏在右侧、图标全部放在外接屏"
            rows={3}
            className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs leading-5 text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400/40"
          />
        </Field>
        <div className="flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2.5">
          <div>
            <div className="text-xs font-medium text-slate-200">用于自动切换</div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              显示器拓扑匹配时自动应用；M3 生效
            </div>
          </div>
          <Switch checked={autoSwitch} onChange={setAutoSwitch} label="用于自动切换" />
        </div>
      </div>
    </Modal>
  )
}

function matchLabel(plan: ApplyPlan): string {
  switch (plan.topologyMatch) {
    case 'exact':
      return '拓扑完全匹配'
    case 'same-monitors':
      return '显示器相同，位置不同'
    case 'partial':
      return '部分显示器匹配'
    default:
      return '拓扑不匹配'
  }
}

export function ApplyDialog(): ReactNode {
  const open = useAppStore((state) => state.applyOpen)
  const plan = useAppStore((state) => state.applyPlan)
  const busy = useAppStore((state) => state.busy)
  const closeApply = useAppStore((state) => state.closeApply)
  const confirmApply = useAppStore((state) => state.confirmApply)

  if (!open || !plan) return null

  return (
    <Modal
      open={open}
      title={`应用布局：${plan.layoutName}`}
      subtitle="应用前会保存撤销快照和注册表备份；不会删除或修改桌面文件。"
      onClose={closeApply}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={closeApply}>取消</Button>
          {plan.moves.length === 0 ? (
            <Button variant="secondary" onClick={closeApply}>关闭</Button>
          ) : (
            <Button variant="primary" disabled={busy} onClick={() => void confirmApply()}>
              <Play className="h-4 w-4" />
              应用并移动 {plan.moves.length} 个图标
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-blue-400/15 bg-blue-500/10 px-3 py-2">
            <div className="text-[10px] text-blue-200/70">将移动</div>
            <div className="mt-1 text-xl font-semibold text-blue-100">{plan.moves.length}</div>
          </div>
          <div className="rounded-lg border border-amber-400/15 bg-amber-500/10 px-3 py-2">
            <div className="text-[10px] text-amber-200/70">缺失</div>
            <div className="mt-1 text-xl font-semibold text-amber-100">{plan.missing.length}</div>
          </div>
          <div className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] text-slate-500">已就位</div>
            <div className="mt-1 text-xl font-semibold text-slate-200">{plan.unchanged}</div>
          </div>
        </div>

        <div className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Badge tone={plan.topologyMatch === 'exact' ? 'success' : 'warning'}>
              {matchLabel(plan)}
            </Badge>
            <span className="text-[11px] text-slate-400">{plan.targetMonitorSummary}</span>
          </div>
        </div>

        {plan.warnings.length > 0 ? (
          <div className="space-y-1.5">
            {plan.warnings.map((warning) => (
              <div
                key={warning}
                className="flex items-start gap-2 rounded-lg border border-amber-400/15 bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {warning}
              </div>
            ))}
          </div>
        ) : null}

        {plan.missing.length > 0 ? (
          <div>
            <SectionTitle>缺失图标</SectionTitle>
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-white/5 bg-white/[0.03] p-2">
              {plan.missing.slice(0, 12).map((item) => (
                <div key={`${item.name}-${item.reason}`} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate text-slate-300">{item.name}</span>
                  <span className="shrink-0 text-amber-300/80">{item.reason}</span>
                </div>
              ))}
              {plan.missing.length > 12 ? (
                <div className="text-[10px] text-slate-500">还有 {plan.missing.length - 12} 个…</div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="text-[10px] leading-5 text-slate-500">
          应用后会调用 Windows 的视图保存接口持久化；如果位置不理想，可以点击“撤销上次应用”恢复。
        </div>
      </div>
    </Modal>
  )
}

export function SettingsDialog(): ReactNode {
  const open = useAppStore((state) => state.settingsOpen)
  const settings = useAppStore((state) => state.settings)
  const busy = useAppStore((state) => state.busy)
  const openSettings = useAppStore((state) => state.openSettings)
  const saveSettings = useAppStore((state) => state.saveSettings)
  const installMcp = useAppStore((state) => state.installMcp)
  const showToast = useAppStore((state) => state.showToast)

  const [apiPort, setApiPort] = useState('17321')
  const [backupCount, setBackupCount] = useState('20')
  const [mcpSnippet, setMcpSnippet] = useState('')
  const [mcpPath, setMcpPath] = useState('')
  const [mcpConfigPath, setMcpConfigPath] = useState('')

  useEffect(() => {
    if (!settings) return
    setApiPort(String(settings.apiPort))
    setBackupCount(String(settings.backupCount))
  }, [settings])

  if (!open || !settings) return null

  const copy = async (text: string, label = '已复制'): Promise<void> => {
    await navigator.clipboard.writeText(text).catch(() => undefined)
    showToast(label, 'success')
  }

  const generateMcp = async (): Promise<void> => {
    const result = await installMcp()
    if (result) {
      setMcpSnippet(result.snippet)
      setMcpPath(result.shimPath)
      setMcpConfigPath(result.configPath)
    }
  }

  return (
    <Modal
      open={open}
      title="设置"
      subtitle="桌序只读取桌面图标的显示名称和坐标，不读取文件内容，不上传数据。"
      onClose={() => openSettings(false)}
      width="max-w-3xl"
      footer={
        <>
          <span className="mr-auto text-[10px] text-slate-500">设置修改会立即保存</span>
          <Button variant="secondary" onClick={() => openSettings(false)}>完成</Button>
        </>
      }
    >
      <SectionTitle>通用</SectionTitle>
      <SettingsRow title="自动切换" description="显示器拓扑变化时自动应用匹配的布局；M3 生效">
        <Switch
          checked={settings.autoSwitch}
          disabled={busy}
          label="自动切换"
          onChange={(checked) => void saveSettings({ autoSwitch: checked })}
        />
      </SettingsRow>
      <SettingsRow title="开机启动" description="登录 Windows 后最小化到托盘；M3 生效">
        <Switch
          checked={settings.autoStart}
          disabled={busy}
          label="开机启动"
          onChange={(checked) => void saveSettings({ autoStart: checked })}
        />
      </SettingsRow>
      <SettingsRow title="关闭窗口时最小化到托盘">
        <Switch
          checked={settings.closeToTray}
          disabled={busy}
          label="关闭窗口时最小化到托盘"
          onChange={(checked) => void saveSettings({ closeToTray: checked })}
        />
      </SettingsRow>
      <SettingsRow title="启动时校正布局" description="启动后检查当前图标位置是否与匹配布局一致；M3 生效">
        <Switch
          checked={settings.startupRepair}
          disabled={busy}
          label="启动时校正布局"
          onChange={(checked) => void saveSettings({ startupRepair: checked })}
        />
      </SettingsRow>

      <SectionTitle>接口</SectionTitle>
      <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
        <div className="mb-3 flex items-center gap-2">
          <Terminal className="h-4 w-4 text-blue-300" />
          <span className="text-xs font-medium text-slate-200">本地 REST API</span>
          <Badge tone="success">已实现</Badge>
        </div>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="端口">
            <input
              value={apiPort}
              onChange={(event) => setApiPort(event.target.value)}
              onBlur={() => {
                const port = Number(apiPort)
                if (Number.isInteger(port) && port >= 1024 && port <= 65535) {
                  void saveSettings({ apiPort: port })
                } else {
                  setApiPort(String(settings.apiPort))
                }
              }}
              className="h-8 w-full rounded-lg border border-white/10 bg-white/5 px-2 text-xs text-slate-100 outline-none focus:border-blue-400/40"
            />
          </Field>
          <Field label="Bearer Token">
            <div className="flex gap-1.5">
              <input
                value={settings.apiToken}
                readOnly
                type="password"
                className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2 text-xs text-slate-100 outline-none"
              />
              <Button
                variant="secondary"
                className="h-8 px-2"
                onClick={() => void copy(settings.apiToken, 'Token 已复制')}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Field>
        </div>
        <div className="mt-2 text-[10px] leading-5 text-slate-500">
          API 只监听 127.0.0.1，使用 Bearer token；OpenAPI 将位于
          <span className="mono ml-1 text-slate-400">http://127.0.0.1:{settings.apiPort}/openapi.json</span>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-white/5 bg-white/[0.03] p-3">
        <div className="mb-2 flex items-center gap-2">
          <Bot className="h-4 w-4 text-emerald-300" />
          <span className="text-xs font-medium text-slate-200">OpenCode MCP</span>
          <Badge tone="success">可安装</Badge>
        </div>
        <p className="text-[11px] leading-5 text-slate-500">
          写入 OpenCode 配置并生成 CLI shim；OpenCode 可以通过 <span className="mono">zhuoxu_*</span> 工具直接操作布局。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void generateMcp()}>
            <Terminal className="h-3.5 w-3.5" />
            安装到 OpenCode
          </Button>
          {mcpSnippet ? (
            <Button variant="ghost" onClick={() => void copy(mcpSnippet, 'MCP 配置已复制')}>
              <Copy className="h-3.5 w-3.5" />
              复制配置
            </Button>
          ) : null}
        </div>
        {mcpPath ? (
          <div className="mono mt-2 truncate text-[10px] text-slate-500">shim: {mcpPath}</div>
        ) : null}
        {mcpConfigPath ? (
          <div className="mono mt-1 truncate text-[10px] text-slate-500">config: {mcpConfigPath}</div>
        ) : null}
        {mcpSnippet ? (
          <pre className="mono mt-2 max-h-40 overflow-auto rounded-lg border border-white/5 bg-black/30 p-2 text-[10px] leading-5 text-slate-400">
            {mcpSnippet}
          </pre>
        ) : null}
      </div>

      <SectionTitle>数据</SectionTitle>
      <SettingsRow title="打开数据目录" description="布局、历史、备份和日志都在这里">
        <Button
          variant="secondary"
          onClick={() => {
            void window.zhuoxu.openDataDir()
            showToast('已打开数据目录', 'info')
          }}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          打开
        </Button>
      </SettingsRow>
      <SettingsRow title="备份保留数量">
        <input
          value={backupCount}
          onChange={(event) => setBackupCount(event.target.value)}
          onBlur={() => {
            const count = Number(backupCount)
            if (Number.isInteger(count) && count >= 1 && count <= 200) {
              void saveSettings({ backupCount: count })
            } else {
              setBackupCount(String(settings.backupCount))
            }
          }}
          className="h-8 w-20 rounded-lg border border-white/10 bg-white/5 px-2 text-right text-xs text-slate-100 outline-none focus:border-blue-400/40"
        />
      </SettingsRow>

      <SectionTitle>关于</SectionTitle>
      <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3 text-[11px] leading-6 text-slate-400">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-100">桌序 {APP_NAME_EN} v0.1.0</div>
            <div className="mt-0.5 text-[10px] text-slate-500">Windows 桌面图标布局管理器</div>
          </div>
          <Button variant="ghost" onClick={() => void window.open('https://github.com/GJTSY/Zhuoxu')}>
            <ExternalLink className="h-3.5 w-3.5" />
            GitHub
          </Button>
        </div>
        <div className="mt-2 border-t border-white/5 pt-2 text-[10px] text-slate-500">
          MIT License · 只读图标显示名称与坐标 · 不读取桌面文件内容 · 不需要管理员权限
        </div>
      </div>
    </Modal>
  )
}
