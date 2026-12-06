# AGENTS.md — 桌序开发约定

本文件给后续编码代理使用。先读本文件，再读 `docs/plan.md` 和 `docs/architecture.md`。

## 项目是什么

桌序（Zhuoxu）是 Windows 桌面图标布局管理器：

- 抓取/恢复桌面图标位置
- 多显示器、DPI、仅第二屏/扩展模式
- GUI + CLI + REST API + MCP 共用 `src/core`
- C# Win32 helper 只做低层 ListView/COM/Registry 操作

## 常用命令

```powershell
npm install
npx install-electron          # Electron 二进制需要单独安装；失败时设置 ELECTRON_MIRROR
npm run build:win32           # 构建 C# helper 到 resources/win32（本地产物，不进 Git）
npm run dev                   # Electron 开发
npm run typecheck             # 主进程 + 渲染进程类型检查
npm test                      # Vitest
npm run build                 # typecheck + electron-vite build
npm run build:cli             # 打包 CLI 到 resources/cli/index.cjs（本地产物）
node scripts/install-local.mjs --target <安装目录>   # --dir 构建 + 镜像 + 可选启动
node scripts/smoke-installed.mjs --target <安装目录> # 启动安装版 + CDP 校验
npm run smoke:installer                              # 安装包静默安装/启动/卸载冒烟（需无已安装版本）
npm run smoke:api -- --target <安装目录>             # 安装版 REST API 冒烟
npm run smoke:mcp                                    # 开发版 MCP 冒烟
npm run smoke:mcp -- --shim <shim>                   # 安装版 CLI shim MCP 冒烟
npm run dist                  # NSIS + portable，输出 release/，不进 Git
```

## 分层规则

```text
renderer → preload → main → core
cli/mcp ───────────────→ core
core → shared + Node 内置
```

- `core` 禁止 import `electron`、`react`、DOM API
- `renderer` 禁止 import `fs`/`path`/`child_process`/`core`
- `preload` 只做 `contextBridge` 和 `IpcResult` 解包，不写业务
- `main` 只做编排、参数校验、窗口/托盘/API，不写业务规则
- 所有实际能力先写 `core`，再暴露到 IPC/API/CLI/MCP

## 数据目录

- `%APPDATA%\Zhuoxu\settings.json`
- `%APPDATA%\Zhuoxu\layouts.json`
- `%APPDATA%\Zhuoxu\history\`
- `%APPDATA%\Zhuoxu\backups\`
- `%APPDATA%\Zhuoxu\logs\`
- 测试用 `ZHUOXU_DATA_DIR` 指向临时目录

持久化 JSON 必须带 `schemaVersion`，用 Zod 校验，写入走 `atomicWriteJson`，覆盖前备份。

## 安全红线

1. 不读取桌面文件内容；只读图标显示名称、坐标和显示器信息。
2. 不需要管理员权限；不要要求用户以管理员身份运行。
3. 真实移动图标前先生成 dry-run 计划，并保存撤销快照和 `IconLayouts` 备份。
4. 自动化测试使用 `MockDesktopBackend`；不要在测试里移动真实图标。
5. `apply`、`undo`、`delete`、高级图标移动必须可撤销或需要明确确认。
6. 不把构建包、日志、备份、数据库、`.env`、密钥提交到 Git。
7. 提交使用 `github-safe-commit`：本地 noreply 作者、扫描暂存区、只 stage 明确文件。

## Win32 helper 约定

- 源码：`native/Zhuoxu.Win32`
- 输出：`resources/win32/Zhuoxu.Win32.exe`（本地构建，Git 忽略）
- 协议：JSON-RPC over stdio，一行一个请求/响应，见 `docs/win32-protocol.md`
- 方法：`getState`、`applyPositions`、`saveViewState`、`backupRegistry`、`restoreRegistry`、`ping`
- 进程：`--serve`；`--self-test` 只读；`--version`
- 坐标：ListView 视图坐标 + 视口原点 `viewRect` + 物理屏幕坐标
- DPI：启动时设置 per-monitor v2
- COM：`IShellView::SaveViewState` 必须在 STA 线程

### 已踩坑（务必保留）

1. **`LVM_GETITEMSPACING` 是 `LVM_FIRST + 51`（0x1033），不是 `+3`。**
   `LVM_FIRST + 3` 是 `LVM_SETIMAGELIST`，会把桌面图标 image list 设空。
   曾因误用导致图标图像消失；通过重启 Explorer 恢复。读取间距必须用 +51，
   并且 `--self-test` 只能发送只读消息。
2. **Electron preload 输出是 `index.mjs`。**
   `package.json` 是 `"type": "module"`，主进程必须加载
   `join(dirname, '../preload/index.mjs')`。
3. **主进程路径用 `fileURLToPath(new URL('.', import.meta.url))`**，
   不要依赖 CJS 的 `__dirname`。
4. **不要用 `git add -A`**；构建产物和本地元数据绝对不能进仓库。
5. **真实 `apply` 会移动用户图标。**
   开发/测试时只用 `getState`、`capture`、`dry-run`；真实 apply 必须由用户点击确认。
6. **本地 `--dir` 打包不要重新下载 Electron/winCodeSign。**
   `electron-builder.yml` 使用 `electronDist: node_modules/electron/dist`，
   并设置 `win.signExecutable: false`：保留 exe 图标/版本资源编辑，跳过代码签名。
   当前安装包未签名，SmartScreen 提示是预期行为。
7. **自动切换默认关闭。**
   `AutoSwitchService` 只匹配拓扑 hash 完全相同且布局 `autoSwitch=true` 的布局；
   `DisplayWatcher` 去抖并等待 Explorer 稳定；托盘可暂停；启动修复使用 `force`。
8. **同名图标不能只按名称建 Map。**
   桌面可能有多个同名图标（例如两个 Kimi）；`ApplyPlanner` 必须按出现顺序
   逐个别匹配，否则会漏掉第二个并让其它目标位置失败。
9. **`LVM_SETITEMPOSITION` 目标被占用会让 Windows 挤位。**
   同列循环移动时按原顺序执行会把整列挤下一行；helper 需按依赖顺序执行，
   目标成环时先把一个图标移到临时空位。验收时用 147/147 位置匹配检查。

## UI 约定

- 中文优先，暗色主题，蓝色强调色
- 布局列表 + 显示器/图标点阵预览 + 右侧详情
- 应用前必须展示 dry-run 摘要和警告
- 失败用 toast；不要用 `alert`
- 顶部标题栏是自定义 drag region，窗口控制由 `titleBarOverlay` 提供

## 自动切换

- `src/core/services/AutoSwitchService.ts`：纯逻辑，`runOnce({ force })`
- `src/main/displayWatcher.ts`：screen 事件、1.8s 去抖、等待图标数/拓扑稳定
- `src/main/logger.ts`：写入 `%APPDATA%\Zhuoxu\logs\app.log`
- 托盘菜单：自动切换开关、暂停自动切换
- 设置：`autoSwitch`、`startupRepair`
- 自动切换应用会走 `LayoutService.apply` 的 `desktop.lock`，并保存 `source: 'auto'` 撤销点

## 贪吃蛇

- 入口：主窗口顶栏游戏手柄按钮；纯 GUI，不暴露到 REST/MCP
- 玩法：经典短蛇（8/12/16 节）和全员长蛇
- 自动选屏：空屏 → 其它屏停车 → 同屏右侧停车 → 拒绝
- 每帧只移动 2 个图标：头到新头格，尾到旧头格；吃食物时增长池图标补到旧头格
- helper `applyPositions` 用 `fast: true`，跳过全量读取和逐项校验
- 游戏会话：`%APPDATA%\Zhuoxu\snake-session.json`；退出/崩溃后必须恢复
- 游戏期间暂停自动切换；布局 apply/undo 返回 `GAME_ACTIVE`
- 透明覆盖层画食物/蛇头/身体标记；HUD 接收键盘，失焦暂停
- 150% 缩放屏的图标网格是 75×98 × 1.5 ≈ 113×147，不能直接用全局 spacing

## Windows / Electron 经验

- **透明覆盖层不是设了 `transparent` 就透明。**
  `:root`/`html`/`body`/`#root` 必须显式 `background: transparent !important`；
  暗色主题的 `:root` 背景会让覆盖层变成不透明黑板。
  用系统截屏验证真实合成，不要只信 CDP `Page.captureScreenshot`。
- **主窗口最小化会让 HUD 失焦。**
  先 `mainWindow.minimize()`，再创建/聚焦 HUD；HUD `did-finish-load` 后 focus，
  并保留约 1s 的失焦宽限期，之后仍无焦点则暂停游戏。
- **DIP 与物理像素必须分开算。**
  Electron `display.bounds` / BrowserWindow 是 DIP；helper 输出物理像素。
  用 `display.scaleFactor` 换算覆盖层位置；150% 屏图标网格/原点会缩放，
  不能直接用全局 75×98。
- **NSIS 同 appId 安装 = 升级。**
  `smoke:installer` 在已有安装的机器上运行会先卸载旧版本；脚本已检查
  HKCU/HKLM 卸载项，检测到已安装就直接拒绝。不要在用户正在使用的安装目录上测试。
- **`signExecutable: false` 和 `signAndEditExecutable: false` 不同。**
  前者保留 exe 图标/版本资源编辑，只跳过签名；后者连图标/版本一起跳过。
  本地 `electronDist` + NSIS 缓存可避免重复下载。
- **PowerShell 5.1 读取无 BOM 的 UTF-8 中文脚本会按 ANSI 解释。**
  自动化脚本用 UTF-8 BOM 或纯 ASCII/码点；桌面路径可能重定向到 `D:\桌面`，
  用 `[Environment]::GetFolderPath('Desktop')`，不要硬编码 `%USERPROFILE%\Desktop`。
- **CDP `/json` 多窗口时按 URL query 选目标页。**
  覆盖层/HUD 打开后会有多个 page；不要取第一个。打包冒烟前先确认没有已运行实例。
- **开机自启要写 `name` 和 `--hidden`。**
  `app.setLoginItemSettings({ openAtLogin, name: 'Zhuoxu', path, args: ['--hidden'] })`
  只在 `app.isPackaged` 时执行；验证 HKCU Run 值并在关闭时确认移除。

通用做法见 `electron-app-framework/references/windows-overlay-realtime.md`。

## 接口约定

- 统一响应：`{ ok: true, data }` 或 `{ ok: false, error: { code, message, hint? } }`
- IPC：main 包 `IpcResult`，preload 解包并抛错
- REST：`src/main/api/server.ts`，`127.0.0.1` + Bearer token + 拒绝浏览器 Origin + 120 次/分钟限流
- REST token：`settings.json` 的 `apiToken`；首次启动必须持久化（SettingsStore 已修复）
- MCP：`src/cli/mcp.ts`，工具返回 JSON 文本；`apply`/`undo`/`delete` 要求 `confirm: true`
- CLI：读取命令支持 `--json`；`apply`/`undo` 需要 `--yes`
- OpenCode：`src/main/opencode.ts` 写 shim + `opencode.jsonc`（jsonc-parser + 备份）
- 不把代理地址写死到项目；本机代理由环境/用户配置提供

## 构建产物

以下只留在本地，不提交：

- `node_modules/`
- `out/`
- `dist/`
- `release/`
- `resources/win32/*.exe`
- `resources/cli/*.cjs`
- `native/**/bin`、`native/**/obj`
- `logs/`、`backups/`、`history/`
- `.writ/`、`.opencode/`

## 提交

使用 `github-safe-commit` 技能。提交前：

```powershell
git status --short
git diff --cached --name-only
node "C:\Users\<user>\.config\opencode\skills\github-safe-commit\scripts\preflight-github.mjs"
```

提交作者必须是 GitHub noreply。默认只 commit；只有用户明确要求才 push。
