# 桌序实施计划

状态：M0–M5 已完成；真实双屏、Explorer 重启、整机重启验收全部通过；M6 贪吃蛇已实现。
更新时间：2026-12-06。

## 1. 里程碑目标

把「桌面图标布局管理器」做成一个可日常使用的 Windows 桌面应用：

- 抓取、保存、恢复桌面图标布局
- 多显示器、DPI、仅第二屏/扩展模式
- 自动切换、撤销、备份
- GUI、REST API、MCP、CLI 共用同一套 core
- 本地优先，不需要管理员权限，不上传数据

## 2. 验收标准

### MVP 验收

1. 应用能启动，托盘可用，数据目录自动创建。
2. 能读取真实桌面：图标数量、显示器拓扑、DPI、坐标正确。
3. 能抓取布局并在预览中显示图标点阵。
4. 能应用布局：先 dry-run，再移动图标，最后 `SaveViewState` 持久化。
5. 能撤销上一次应用，恢复图标位置。
6. 仅第二屏 ↔ 扩展切换后布局保持（自动切换开启时自动恢复）。
7. Explorer 重启、整机重启后布局保持。
8. REST API 可用：`/health`、`/api/v1/status`、`/openapi.json`。
9. MCP 可用：OpenCode 能看到并调用 `zhuoxu_*` 工具。
10. 安装版/便携版可启动，CLI/MCP 配置可用。
11. 不读取桌面文件内容，不要求管理员权限。

### 非目标（MVP 不做）

- 跨平台（macOS/Linux）
- 云端同步、账号体系
- 图标动画/画板（core 预留 `setPositions`，后续 M6）
- 修改图标图片、快捷方式目标或桌面文件
- 自动更新、代码签名
- 多用户/多租户

### 约束

- Windows 10/11 x64
- Electron + React + TypeScript + Tailwind
- C# .NET 8 helper 独立进程
- 构建产物只在本地，不进 Git
- 不读取文件内容，不申请管理员权限

## 3. 研究证据

| 问题 | 方法 | 结果 | 影响 | 置信度 |
|---|---|---|---|---|
| 桌面图标位置能否读写 | 上一轮 PowerShell + LVM 验证 | 156 个图标可读，`LVM_SETITEMPOSITION` 可写 | 采用 LVM + `SaveViewState` | 高 |
| 持久化是否可靠 | 切换模式 + Explorer 重启 | 布局保持；`IconLayouts` 21436→19910 字节 | 用 `IShellView::SaveViewState` | 高 |
| 多显示器坐标 | 真实双屏 | 虚拟屏 5120×1677；内屏 `(-2560,77,0,1677)`；外屏 `(0,0,2560,1440)` | 采用物理坐标 + 视图原点 | 高 |
| DPI 是否会偏移 | PowerShell 是 DPI-unaware | 显示器矩形被虚拟化 | helper 必须 per-monitor v2 | 高 |
| 图标名称是否足够匹配 | 读取 157 个图标 | 显示名称唯一，无重名 | MVP 用名称匹配 + index 兜底 | 中高 |
| C# helper 能否在 Electron 外运行 | `dotnet publish` + `--self-test` | 成功读取 157 图标、2 屏、75×98 间距 | 采用独立 helper | 高 |
| Electron 应用能否启动 | `npm run start` + CDP 截图 | 主窗口、preload、Win32 后端正常 | 骨架可用 | 高 |
| `LVM_GETITEMSPACING` 常量 | 实测 | +3 实际是 `LVM_SETIMAGELIST`，会清空图标 image list；正确值是 +51 | 已修复，写入 AGENTS.md | 高 |
| 本地安装版 | `electron-builder --dir` + CDP | `Zhuoxu.exe` 打开，Win32 后端、157 图标、布局可见 | 安装脚本可用 | 高 |
| REST API | `smoke-api.mjs` | health/401/status/layouts/openapi 全部通过 | M4 REST 可用 | 高 |
| MCP | `smoke-mcp.mjs` + shim | 11 个工具，`zhuoxu_status` 返回 win32/157 | M4 MCP 可用 | 高 |
| 设置持久化 | 单测 | 首次启动写入 `settings.json`，API token 稳定 | 修复 token 每次变化 | 高 |
| NSIS/portable | `npm run dist` + `smoke:installer` | 安装/启动/卸载通过，开始菜单快捷方式，卸载保留用户数据 | M5 安装包可用 | 高 |
| portable | CDP 9225 | 便携版启动，Win32 后端、147 图标、4 个布局 | 便携版可用 | 高 |
| exe 资源 | `signExecutable: false` | 图标/版本信息已写入，代码签名跳过 | 安装包未签名但外观正常 | 高 |
| 真实双屏自动切换 | 手动 Win+P 切换 | 扩展 147/147、单屏 147/147，自动应用并保存撤销点 | M3 主路径通过 | 高 |
| 目标位置互相占位 | 实际切换 + diff | 顺序设置会被 Windows 挤下一行；改为依赖排序 + 临时空位 | helper 已修复 | 高 |
| 重名图标 | 桌面有两个 Kimi | 按名称取第一个会漏掉第二个；改为按出现顺序匹配 | planner 已修复 | 高 |

## 4. 架构

```text
React Renderer
  → preload (contextBridge)
  → Electron main
      → TS core（布局 / 规划 / 拓扑 / 历史 / 设置 / 文件锁）
      → Win32 helper（C#：ListView / COM / Registry）
      → REST API（Hono，M4）
  → CLI / MCP（同一套 core，不需要 GUI）
```

### 关键数据流

**抓取**

```text
UI/CLI capture
  → backend.getState()
  → helper 读取 ListView 图标名称/坐标 + 显示器信息
  → core 构建 LayoutProfile（screen/local/view 坐标）
  → LayoutStore 原子写 + 备份
```

**应用**

```text
UI apply
  → backend.getState()
  → ApplyPlanner 生成 moves/missing/warnings
  → dry-run 返回预览
  → 用户确认
  → HistoryService 保存撤销快照
  → helper 备份 IconLayouts
  → helper 批量 setItemPositions + 校验 + SaveViewState
  → 返回 ApplyResult
```

**撤销**

```text
HistoryService.latest()
  → 用历史 icons + 当前视图生成临时 profile
  → ApplyPlanner 映射
  → helper 应用 + SaveViewState
```

## 5. 契约

### LayoutProfile

- `schemaVersion: 1`
- `id`、`name`、`description`
- `topology`：hash、class、virtualRect、monitors、primaryDevice
- `snapshot`：viewRect、virtualRect、monitors、iconSize、spacing、flags
- `icons`：name、index、screenX/Y、monitor、localX/Y
- `autoSwitch`

### ApplyPlan

- `topologyMatch`: exact / same-monitors / partial / none
- `moves`: itemIndex、name、from、to、monitor、screenX/Y
- `missing`: name、reason
- `unchanged`
- `warnings`

### 坐标模型

- `viewRect`：桌面 ListView 窗口矩形（视图原点）
- `screenX/screenY`：物理屏幕坐标
- `x/y`：ListView 视图坐标 = screen - viewRect 原点
- `localX/localY`：相对显示器左上角
- 应用时：目标 screen = 当前显示器原点 + local；目标 view = screen - 当前 viewRect 原点

### 错误模型

```ts
{ ok: false, error: { code, message, hint?, details? } }
```

常用错误码：

- `VALIDATION_ERROR`
- `NOT_FOUND`
- `CONFLICT`
- `BUSY`
- `DESKTOP_BACKEND_UNAVAILABLE`
- `DESKTOP_ACCESS_DENIED`
- `DESKTOP_LISTVIEW_NOT_FOUND`
- `SAVE_VIEW_STATE_FAILED`
- `STORAGE_ERROR`
- `UNSUPPORTED_PLATFORM`

## 6. 失败路径

- **helper 启动失败**：回退 mock 或显示“Win32 组件未就绪”；提示 `npm run build:win32`
- **Explorer 正在重启**：helper 重试找 ListView 最多 10 秒；仍失败返回 `DESKTOP_LISTVIEW_NOT_FOUND`
- **SaveViewState 失败**：位置已移动但未持久化；返回 warning，允许重试/撤销
- **部分图标移动失败**：不保存视图状态；保留撤销快照
- **helper 崩溃**：backend 拒绝 pending 请求，下次调用重启
- **写文件失败**：原子写保留旧文件；备份/隔离损坏文件
- **并发 apply**：`desktop.lock` 串行化；返回 `BUSY`
- **跨进程写 layouts.json**：`layouts.lock` + 原子写
- **显示器拓扑变化**：dry-run 显示映射警告；应用后校验目标显示器
- **图标改名/删除**：报告 missing，不删除/不移动其它文件

## 7. 任务与里程碑

### M0 — 脚手架与契约（完成）

- Electron + React + TS + Tailwind
- `src/shared` 类型/Zod/错误
- `src/core` 路径、原子写、锁、LayoutStore、SettingsStore、ApplyPlanner、MockBackend
- `src/main` 窗口、托盘、IPC、Win32/Mock 后端选择
- `src/preload` typed API
- `src/renderer` 主界面、预览、抓取/应用/设置弹窗
- `src/cli` status/list/capture/apply/undo/legacy-import
- 文档、MIT、.gitignore
- 验收：typecheck、12 个单测、build 通过、Electron 启动、CDP 截图

### M1 — Win32 helper + 真实读取（完成）

- C# `.NET 8` helper：JSON-RPC over stdio
- per-monitor v2、STA、`SendMessageTimeout`
- `getState`：图标名称/坐标、显示器、DPI、间距、flags
- `applyPositions`：16-bit/32-bit、校验、`SaveViewState`
- `backupRegistry` / `restoreRegistry`
- `Win32Backend` 客户端 + 超时/重启
- 主进程优先使用 Win32 后端
- 验收：`--self-test` 读取 157 图标、2 屏、5120×1677、75×98 间距

### M2 — UI 完整化（完成）

已完成：

- 列表、预览、抓取、dry-run、应用、撤销、设置、旧版导入
- 应用结果校验（`verified`）和失败/未保存提示
- 本地安装版脚本 `install-local` + `smoke-installed`
- 本地安装目录通过 CDP 冒烟（Win32 后端、157 图标、布局可见）

待后续：

- 首次运行引导、预览细节优化
- 已补：撤销历史列表（最近 20 次，可按时间恢复）
- 已补：开机自启（`app.setLoginItemSettings`，静默启动到托盘）

### M3 — 自动切换与可靠性（完成）

已完成：

- `AutoSwitchService`：拓扑 hash 精确匹配、每布局 `autoSwitch`、`source: 'auto'` 撤销点、`force` 启动修复
- `DisplayWatcher`：`screen` 事件、1.8s 去抖、等待拓扑/图标数稳定
- 托盘菜单：自动切换开关、暂停自动切换
- `logger`：`%APPDATA%\Zhuoxu\logs\app.log`
- `desktop.lock` 防止自动切换与手动 apply 并发
- 单元测试：自动切换 4 个场景
- 真实“仅第二屏 ↔ 扩展”切换通过：147 个图标 147/147 匹配，`source: 'auto'` 历史快照
- 重名图标按出现顺序匹配（两个 Kimi）
- helper 按依赖顺序移动图标；目标占位成环时先移到临时空位，避免整列被 Windows 挤下去
- 开机自启：`app.setLoginItemSettings` + `--hidden` 静默到托盘
- 自动切换部分失败时记录 failed/verified/saveViewState 并通知错误
- Explorer 重启通过：147 个图标、extend 拓扑保持，应用/API 正常；同名 Kimi 位置集合一致
- 整机重启通过：登录后静默启动到托盘，5 秒后启动校正自动应用扩展布局，147/147 匹配

后续可选：

- 全局快捷键
- pending journal 启动恢复

### M4 — REST / CLI / MCP / OpenCode（完成）

已完成：

- Hono + `@hono/node-server` 本地 API
- Bearer token、127.0.0.1、拒绝 Origin、120 次/分钟限流
- `/health`、`/openapi.json`、`/api/v1/status`、`/layouts`、`capture`、`apply`、`undo`、`history`、`auto-switch`、`settings`
- MCP stdio server：`zhuoxu_status/list/get/capture/apply/undo/rename/delete/export/import/set_auto_switch`
- CLI shim：`%APPDATA%\Zhuoxu\cli\zhuoxu.cmd`
- OpenCode `opencode.jsonc` 一键写入（`jsonc-parser` + 备份 + JSONC 校验）
- `settings.json` 首次启动持久化，API token 不再每次重启变化
- API 测试 7 个、MCP/CLI 冒烟通过

待后续：

- OpenCode 使用指南技能自动安装（代码已准备，UI 未接入）
- `zhuoxu_desktop_move` 高级工具（M6）

### M5 — 打包与最终验收（完成）

已完成：

- electron-builder NSIS + portable：`Zhuoxu-0.1.0-x64.exe`、`Zhuoxu-0.1.0-portable.exe`
- 当前用户安装、可选目录、开始菜单「桌序」、默认不创建桌面快捷方式
- helper/CLI 打进 `resources`，安装后 Win32 后端可用
- `signExecutable: false`：保留 exe 图标/版本资源编辑，跳过代码签名
- `scripts/smoke-installer.mjs`：临时目录静默安装 → 启动/CDP → 卸载 → 校验用户数据保留
- 安装版 REST API、MCP shim 冒烟通过
- README 安装/卸载/冒烟说明
- 真实双屏、Explorer 重启、整机重启验收通过
- 最终全链路：安装/启动/抓取/应用/撤销/自动切换/接口/开机自启通过

后续可选：

- 代码签名、自动更新、GitHub Release 说明
- 首次运行引导、全局快捷键、pending journal
- OpenCode 使用指南技能 UI

### M6 — 贪吃蛇与创意方向

已完成：

- 贪吃蛇模式：真实图标蛇身、经典短蛇/全员长蛇、自动选屏/停车
- 透明覆盖层：食物、蛇头光晕、身体标记、分数
- HUD：方向键/WASD、空格暂停、Esc 退出
- 每帧只移动 2 个图标；helper `fast` 路径
- 会话文件 + 崩溃恢复；游戏期间暂停自动切换、阻止 apply/undo
- 单元测试：游戏逻辑、网格规划、服务恢复

后续可选：

- `desktop_move` / `desktop_arrange` 高级工具
- 图标时钟/波浪、专用文件夹画布
- 声音、排行榜、全局方向键

## 8. 任务卡示例

```text
ID: M3-AUTO-SWITCH
目标: 显示器拓扑变化时自动应用匹配布局
输入/契约: TopologySignature、LayoutProfile.autoSwitch、settings.autoSwitch
文件所有权: src/core/services/AutoSwitchService.ts、src/main/displayWatcher.ts、tests/unit/autoSwitch.test.ts
依赖: M2
实现要点: 去抖 2s；等待图标数稳定；精确 hash 匹配；保存撤销点；失败只通知不弹窗
验收命令: npm run typecheck && npm test
风险/停止条件: 拓扑事件不触发时用轮询兜底；不要自动移动未确认的图标
阶段: M3
Agent: 主线
```

## 9. 验收阶梯

```text
typecheck
  → 单元测试（12 个已通过）
  → helper --self-test（只读）
  → Electron 启动 + CDP 截图
  → CLI status/capture（只读）
  → dry-run apply
  → 用户确认后的真实 apply/undo
  → 模式切换 / Explorer 重启 / 整机重启
  → 打包后冒烟
  → OpenCode MCP 实际调用
```

## 10. 风险

- **Win32/COM/DPI**：不同 Windows 版本、Explorer 重启、权限差异
- **名称映射**：图标改名后失效；后续可加 PIDL
- **自动排列/对齐网格**：可能覆盖位置；M2 提示，后续可临时关闭 flags
- **helper 体积**：self-contained 约 64MB；可接受，后续可评估 framework-dependent
- **未签名**：SmartScreen/AV 提示；README 说明
- **Electron preload 路径**：`.mjs` 必须匹配
- **REST/MCP 安全**：本地 token、Origin、限流、confirm
- **构建产物泄漏**：`.gitignore` + 预检脚本 + 只 stage 明确文件

## 11. 下一步

1. 真实 apply/undo 已由用户确认；补一次撤销实测
2. 准备「扩展」和「仅第二屏」两个自动切换布局，做真实双屏验收
3. Explorer 重启、整机重启后检查布局保持和启动修复
4. 已补：开机自启和撤销历史列表；真实验收时顺带验证
5. 可选：OpenCode 使用指南技能 UI、M6 图标画板/动画
6. 更新 README/截图，按 github-safe-commit 推送源码（不含构建包）
