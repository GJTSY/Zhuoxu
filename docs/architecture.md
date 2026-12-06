# 架构

## 分层

```text
┌──────────────────────────────────────────────┐
│ Renderer (React)                             │
│ 布局列表 / 预览 / 抓取 / 应用 / 设置          │
└──────────────────┬───────────────────────────┘
                   │ window.zhuoxu.*
┌──────────────────▼───────────────────────────┐
│ Preload                                      │
│ 只封装 ipcRenderer，解包 IpcResult            │
└──────────────────┬───────────────────────────┘
                   │ IPC channels
┌──────────────────▼───────────────────────────┐
│ Electron main                                │
│ 窗口 / 托盘 / IPC / 后端选择 / 显示事件        │
└──────────────────┬───────────────────────────┘
                   │ 直接 import
┌──────────────────▼───────────────────────────┐
│ core（纯 Node/TS）                            │
│ 布局 / 规划 / 拓扑 / 历史 / 设置 / 文件安全    │
└──────────────────┬───────────────────────────┘
                   │ JSON-RPC over stdio
┌──────────────────▼───────────────────────────┐
│ Zhuoxu.Win32（C# .NET 8）                     │
│ ListView / COM / Registry / 显示器             │
└──────────────────────────────────────────────┘
```

CLI 与 MCP 直接 import `core`，不需要 Electron。

## 依赖规则

允许：

- `main` → `core`、`shared`
- `preload` → `shared`
- `renderer` → `shared`（仅类型/常量）
- `cli` → `core`、`shared`
- `core` → `shared`、Node 内置、纯 JS 库

禁止：

- `core` → `electron` / `react` / DOM
- `renderer` → `core` / `fs` / `path` / `child_process`
- `preload` → `core` / 业务逻辑
- 在 IPC/API/MCP 适配器里复制业务规则
- 在 main 里直接解析布局 JSON 或拼 Win32 调用

## 模块

### `src/shared`

- `types.ts`：领域类型
- `schemas.ts`：Zod schema
- `errors.ts`：`AppError` / `toApiError`
- `constants.ts`：应用名、IPC 通道、默认设置
- `ipc.ts`：`ZhuoxuApi` typed contract

### `src/core`

```text
core/
├─ paths.ts                      数据目录/文件路径
├─ fs/atomic.ts                  原子写、备份、Zod 读取、隔离损坏文件
├─ fs/lock.ts                    跨进程文件锁
├─ storage/LayoutStore.ts        布局 CRUD
├─ storage/SettingsStore.ts      设置 + API token
├─ services/TopologyService.ts   拓扑 hash / 分类 / 坐标换算
├─ services/LayoutFactory.ts     从快照构建 LayoutProfile
├─ services/ApplyPlanner.ts      纯函数：生成 ApplyPlan
├─ services/AutoSwitchService.ts 拓扑匹配 + 自动应用 + 启动修复
├─ services/HistoryService.ts    撤销快照
├─ services/LayoutService.ts     抓取/应用/撤销/状态编排
├─ platform/DesktopBackend.ts    后端接口
├─ platform/MockDesktopBackend.ts 演示/测试后端
├─ platform/Win32Backend.ts      helper 客户端
└─ platform/legacyImport.ts      旧版快照导入
```

### `src/main`

- `index.ts`：应用生命周期、窗口、托盘、IPC、后端选择
- `displayWatcher.ts`：screen 事件、去抖、等待 Explorer 稳定、自动切换
- `logger.ts`：写入 `%APPDATA%\Zhuoxu\logs\app.log`
- `demo.ts`：仅 mock 后端时生成示例布局
- `api/server.ts`：Hono 本地 REST API、Bearer token、限流、OpenAPI
- `api/openapi.ts`：OpenAPI 3.1 文档
- `opencode.ts`：CLI shim + OpenCode `opencode.jsonc` 写入（jsonc-parser + 备份）

### `src/preload`

- `index.ts`：`contextBridge` + `IpcResult` 解包
- `index.d.ts`：`window.zhuoxu` 类型

### `src/renderer`

- `App.tsx`：整体布局
- `store.ts`：Zustand 状态与动作
- `components/TopBar.tsx`：标题栏、拓扑、自动切换
- `components/Sidebar.tsx`：布局列表/搜索/抓取
- `components/Preview.tsx`：显示器 + 图标点阵
- `components/LayoutDetails.tsx`：详情、应用、撤销、重命名、删除
- `components/Dialogs.tsx`：抓取/应用 dry-run/设置
- `components/Toast.tsx`

### `src/cli`

- `index.ts`：`status`/`list`/`capture`/`apply`/`undo`/`legacy-import`/`mcp`
- `backend.ts`：CLI/MCP 共用的后端选择
- `mcp.ts`：MCP stdio server，注册 `zhuoxu_*` 工具
- 真实 apply/undo 需要 `--yes`；MCP apply 需要 `confirm: true`

### `native/Zhuoxu.Win32`

- `Program.cs`：DPI、UTF-8、`--serve`/`--self-test`/`--version`
- `DesktopSession.cs`：ListView/显示器/注册表
- `ComInterop.cs`：`IShellWindows`/`IShellBrowser`/`IShellView`
- `NativeMethods.cs`：P/Invoke/struct/constants
- `Models.cs`：DTO/JSON options

## 坐标模型

桌面 ListView 覆盖整个虚拟屏。以双屏为例：

```text
virtualRect: (-2560, 0) .. (2560, 1677)
viewRect:    (-2560, 0) .. (2560, 1677)
DISPLAY1:    (-2560, 77) 2560×1600  (150%)
DISPLAY6:    (0, 0)      2560×1440  (100%, 主屏)
```

对图标：

```text
screenX = item.x + viewRect.left
screenY = item.y + viewRect.top

localX = screenX - monitor.rect.left
localY = screenY - monitor.rect.top
```

应用时：

```text
targetScreenX = targetMonitor.rect.left + icon.localX
targetScreenY = targetMonitor.rect.top + icon.localY

targetViewX = targetScreenX - currentViewRect.left
targetViewY = targetScreenY - currentViewRect.top
```

这样：

- 同一拓扑可以直接用 `screenX/screenY`
- 外部屏 → 扩展模式时，按设备名映射，图标仍在外部屏
- 负坐标、不同 DPI 都能正确处理

## 数据目录

```text
%APPDATA%\Zhuoxu\
├─ settings.json          schemaVersion + AppSettings
├─ layouts.json           schemaVersion + LayoutProfile[]
├─ history\               <timestamp>-<uuid>.json
├─ backups\
│  ├─ layouts\            layouts.json 历史备份
│  └─ registry\           IconLayouts-*.bin / *.reg
├─ logs\
└─ cli\                   zhuoxu.cmd（M4）
```

## 文件安全

- 所有写入走 `atomicWriteJson`
- 覆盖前复制到 `backups/`，保留数量可配置
- `layouts.lock` / `desktop.lock` 跨进程串行化
- 读取用 Zod `safeParse`；损坏文件隔离为 `.corrupt-<timestamp>`
- 删除布局只删除应用记录，不删除桌面文件
- 不读取桌面文件内容

## 应用流程

1. `backend.getState()` 读取当前桌面
2. `planApply` 计算 moves/missing/warnings
3. dry-run 返回 UI
4. 用户确认
5. `desktop.lock` 串行化
6. `HistoryService.create` 保存撤销快照
7. `backend.backupRegistry` 备份 `IconLayouts`
8. `backend.applyPositions` 批量移动 + 校验 + `SaveViewState`
9. 再次 `getState` 校验位置，返回 `ApplyResult`
10. UI 刷新

## 自动切换流程

1. Electron `screen` 事件触发 `DisplayWatcher`
2. 1.8s 去抖
3. 轮询 `getState`，等待拓扑 hash + 图标数稳定
4. `AutoSwitchService.runOnce()`：
   - 顶层 `autoSwitch` 关闭 → 跳过（启动修复可 `force`）
   - 找 `autoSwitch=true` 且拓扑 hash 完全匹配的布局
   - `planApply` 无移动 → 跳过
   - `LayoutService.apply(source='auto')`，保存撤销点
5. 广播布局/状态变化，托盘通知
6. 托盘可暂停自动切换

## 本地接口

### REST API

- `src/main/api/server.ts`，Hono + `@hono/node-server`
- 只监听 `127.0.0.1`，默认端口 17321；冲突时尝试后续 9 个端口
- `/health`、`/openapi.json` 无需 token
- `/api/v1/*` 需要 `Authorization: Bearer <settings.apiToken>`
- 拒绝带 `Origin` 的请求，120 次/分钟限流
- 路由只做参数校验，业务调用 `core`
- 变更后通过 `onChanged` 广播给 renderer

### MCP

- `src/cli/mcp.ts`，`McpServer` + `StdioServerTransport`
- 工具：status/list/get/capture/apply/undo/rename/delete/export/import/set_auto_switch
- `apply` 真正执行需要 `confirm: true`；`undo`/`delete` 需要 `confirm: true`
- stdout 只走 JSON-RPC；日志走 stderr

### OpenCode

- 设置页「安装到 OpenCode」调用 `installOpenCode`
- 写入 `%APPDATA%\Zhuoxu\cli\zhuoxu.cmd`
- 用 `jsonc-parser` 只修改 `mcp.servers.zhuoxu`
- 写前备份到 `%APPDATA%\Zhuoxu\backups\opencode`
- shim 用 `ELECTRON_RUN_AS_NODE=1` + 安装版 exe + `resources/cli/index.cjs`

## 本地安装

`scripts/install-local.mjs`：

```text
build → build:win32 → build:cli → electron-builder --dir
→ 停止 Zhuoxu.exe → 镜像 release/win-unpacked 到目标目录
→ 校验 exe/helper/CLI/icon → 写 marker → 可选启动
```

`scripts/smoke-installed.mjs` 通过 CDP 启动安装版，检查窗口、后端、图标数、布局和截图。

## 安装包

```text
npm run dist
  → typecheck + electron-vite build
  → build:win32 + build:cli
  → electron-builder NSIS + portable
  → release/Zhuoxu-<version>-x64.exe
  → release/Zhuoxu-<version>-portable.exe
```

- NSIS：当前用户安装、可选目录、开始菜单快捷方式、默认无桌面快捷方式
- `signExecutable: false`：保留 exe 图标/版本编辑，跳过代码签名
- `smoke-installer.mjs`：临时目录静默安装 → CDP 启动检查 → 卸载 → 校验用户数据保留
- 安装/卸载只动程序目录和快捷方式，不删除 `%APPDATA%\Zhuoxu`

## 贪吃蛇

```text
Renderer: SnakeSetup / SnakeHud / SnakeOverlay
  → preload snake IPC
  → main/snake.ts（计时器、覆盖层/HUD、输入、暂停/恢复）
  → core/snake/SnakeService（开始/tick/恢复）
  → core/snake/playfield（空屏/其它屏停车/同屏停车/全员长蛇）
  → core/snake/SnakeGame（纯逻辑）
  → backend.applyPositions(fast: true)（每帧 2 个位置）
```

- 游戏屏幕自动选择：空屏 → 其它屏停车 → 同屏右侧停车 → 拒绝
- 固定蛇头；每帧头到新格、尾到旧头格；吃食物时增长池图标补到旧头格
- 会话文件 `snake-session.json` 保存原始位置；启动时优先恢复
- 游戏期间暂停自动切换；布局 apply/undo 返回 `GAME_ACTIVE`
- 覆盖层透明、点击穿透；HUD 接收键盘，失焦暂停
- 150% DPI 屏使用缩放后的 113×147 网格，不能直接用全局 75×98

## 失败路径

| 失败 | 行为 |
|---|---|
| helper 不存在 | 回退 mock，状态栏显示“演示后端” |
| helper 崩溃 | pending 请求失败，下次调用重启 |
| Explorer 重启 | helper 重试找 ListView 10s |
| `SaveViewState` 失败 | 位置已移动，返回 warning，允许撤销 |
| 部分图标缺失 | 跳过并报告 missing |
| 显示器缺失 | `skip` 或放到主屏（可配置） |
| 文件损坏 | 隔离 `.corrupt-*`，重建空数据 |
| 并发 apply | `BUSY`，提示稍后重试 |

## 后续扩展

- M3：真实双屏、Explorer/整机重启验收
- M5：最终全链路验收；可选代码签名/自动更新
- M6：`desktop_move` / `desktop_arrange` / 图标动画
