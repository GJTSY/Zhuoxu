# 桌序 (Zhuoxu)

> 把桌面图标摆回它该在的位置。

**桌序**是一个 Windows 桌面图标布局管理器：抓取、保存、恢复桌面图标位置，支持多显示器和 DPI，并通过 GUI、CLI、REST API 和 MCP 共用同一套核心能力。

![桌序主界面](docs/assets/ui-preview.png)

## 项目状态

当前是 **M0–M5 完成版本，并加入 M6 贪吃蛇模式**：

- ✅ Electron + React + TypeScript + Tailwind 桌面壳
- ✅ C# .NET 8 Win32 helper，已能读取真实桌面：157 个图标、双屏、物理坐标
- ✅ 布局抓取、布局列表、布局预览、应用计划（dry-run）、撤销记录
- ✅ Win32 后端与 mock 后端可切换
- ✅ 命令行：`status` / `list` / `capture` / `apply` / `undo` / `legacy-import`
- ✅ 本地安装版脚本：`install-local` + `smoke-installed`
- ✅ NSIS 安装包 + portable 便携版，安装/卸载冒烟通过
- ✅ 自动切换核心：screen 事件、拓扑 hash 匹配、托盘暂停、启动修复（默认关闭）
- ✅ REST API：127.0.0.1 + Bearer token + OpenAPI
- ✅ MCP：`zhuoxu_*` 工具，OpenCode 一键安装
- ✅ 本地 REST/MCP 冒烟通过
- ✅ 真实双屏自动切换：仅第二屏 ↔ 扩展，147 个图标 147/147 匹配
- ✅ Explorer 重启后布局保持（147 个图标、拓扑不变）
- ✅ 整机重启：静默自启、启动校正，147/147 位置匹配
- ✅ M6 贪吃蛇：经典短蛇/全员长蛇、自动选屏/停车、透明覆盖层、崩溃恢复

> 桌序只读取桌面图标的**显示名称和屏幕坐标**，不读取任何桌面文件内容，不上传数据。

## 功能

- **布局抓取**：保存图标名称、屏幕坐标、显示器拓扑、DPI、图标间距和视图 flags
- **布局恢复**：按显示器设备映射，支持仅第二屏 ↔ 扩展模式
- **多显示器与 DPI**：per-monitor v2，物理像素坐标，支持负坐标
- **应用预览**：应用前 dry-run，显示将移动/缺失/已就位数量
- **撤销与备份**：应用前保存撤销快照、`IconLayouts` 注册表备份；可查看最近 20 次快照并按时间恢复
- **开机自启**：设置页开启后静默启动到托盘，自动切换可随登录生效
- **贪吃蛇模式**：真实桌面图标当蛇身，支持经典短蛇/全员长蛇、自动选屏/停车、透明覆盖层和崩溃恢复
- **旧版迁移**：导入 DesktopIconKeeper 的 `external-only-lvm.txt`
- **本地接口**：CLI、REST API、MCP 共用 `src/core`
- **中文优先**：UI、文档和 CLI 输出以中文为主

## 技术栈

| 层 | 技术 |
|---|---|
| 桌面壳 | Electron 45、electron-vite 6 |
| UI | React 19、TypeScript、Tailwind CSS 4、Zustand |
| 本地核心 | 纯 Node/TypeScript，不依赖 Electron/React |
| Win32 适配 | C# .NET 8 独立 helper，JSON-RPC over stdio |
| 测试 | Vitest |
| 打包 | electron-builder（构建产物只在本地） |

## 架构

```text
React Renderer
  → preload (contextBridge)
  → Electron main (窗口 / 托盘 / IPC / 自动切换)
      → TS core（布局 / 规划 / 拓扑 / 历史 / 设置 / 文件安全）
      → Win32 helper（C#：ListView / COM / Registry）
      → REST API（Hono，M4）
  → CLI / MCP（同一套 core，不需要 GUI）
```

核心目录：

```text
src/
├─ core/       纯 Node/TS：布局、拓扑、应用规划、历史、设置、文件锁
├─ main/       Electron 主进程、托盘、IPC、API、后端选择
├─ preload/    contextBridge typed API
├─ renderer/   React UI
├─ cli/        命令行 + MCP stdio server
└─ shared/     领域类型、Zod schema、IPC/API 契约
native/
└─ Zhuoxu.Win32/   C# Win32 helper 源码
docs/          规划、架构、协议、API、MCP、测试、安全文档
tests/         单元与集成测试
```

## 快速开始

### 环境要求

- Windows 10/11 x64
- Node.js 20+（开发时使用 Node 24）
- .NET 8 SDK（构建 Win32 helper）
- 不需要管理员权限

### 安装

```powershell
npm install
npx install-electron
npm run build:win32
```

如果 Electron 二进制下载失败，可以设置镜像：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npx install-electron
```

### 开发

```powershell
npm run dev
```

### 检查与构建

```powershell
npm run typecheck
npm test
npm run build
```

### 本地安装版（推荐开发时使用）

```powershell
node scripts/install-local.mjs --target <安装目录>
node scripts/smoke-installed.mjs --target <安装目录>
```

安装脚本会：

- 构建 main/preload/renderer、helper、CLI
- 用 `electron-builder --dir` 生成 `release/win-unpacked`
- 镜像到目标目录（用户数据仍在 `%APPDATA%\Zhuoxu`）
- 校验 `Zhuoxu.exe`、helper、CLI、图标资源
- 可选启动安装版

本地 `--dir` 构建复用 `node_modules/electron/dist`，并关闭代码签名，但保留图标和版本信息编辑。

### Windows 安装包（M5）

```powershell
npm run dist
```

生成：

- `release/Zhuoxu-0.1.0-x64.exe`：NSIS 安装包（当前用户安装，可选目录）
- `release/Zhuoxu-0.1.0-portable.exe`：便携版

安装包行为：

- 不要求管理员权限
- 开始菜单创建「桌序」，默认不创建桌面快捷方式
- 程序安装到用户选择的目录，数据仍在 `%APPDATA%\Zhuoxu`
- 卸载不删除用户布局、历史、备份和设置
- 未签名，SmartScreen 可能提示

安装/卸载冒烟：

```powershell
npm run smoke:installer
```

脚本会在临时目录静默安装、启动并跑 CDP 检查，然后卸载并确认用户数据仍在。运行前需要先退出桌序，并确保没有其他安装：NSIS 会把同 appId 的安装视为升级并先卸载旧版本。

构建产物在 `release/`，已加入 `.gitignore`；仓库只包含源码。

### 自动切换

- 顶层「自动切换」开关默认关闭
- 每个布局有独立的「用于自动切换」开关
- 只有拓扑 hash 完全匹配时才自动应用
- 托盘菜单可以开关自动切换、暂停自动切换
- 设置页可开启「启动时校正布局」
- 双屏「仅第二屏 ↔ 扩展」、Explorer 重启、整机重启均已通过

## 使用

### GUI

1. 启动 `npm run dev` 或安装版本
2. 点击「抓取当前布局」，保存当前桌面
3. 选择布局，点击「应用此布局」
4. 先看 dry-run 计划，确认后移动图标
5. 如果不满意，点击「撤销上次应用」

### CLI

```powershell
# 查看当前桌面状态（只读）
npm run cli -- status

# 列出布局
npm run cli -- list

# 抓取当前布局（只读桌面，不会移动图标）
npm run cli -- capture "扩展布局" --description "外接屏在右侧"

# 预览应用计划（不会移动）
npm run cli -- apply "扩展布局" --dry-run

# 真正应用（会移动图标，需要 --yes）
npm run cli -- apply "扩展布局" --yes

# 撤销上一次应用（需要 --yes）
npm run cli -- undo --yes

# 导入旧版 DesktopIconKeeper 快照
npm run cli -- legacy-import
```

所有读取命令支持 `--json`。

## 数据与隐私

- 数据目录：`%APPDATA%\Zhuoxu\`
- 配置：`settings.json`
- 布局：`layouts.json`
- 撤销历史：`history/`
- 备份：`backups/`（包含 `IconLayouts` 注册表备份）
- 日志：`logs/`

桌序只读取：

- 桌面 ListView 中的图标**显示名称**
- 图标在屏幕上的**物理坐标**
- 显示器拓扑、DPI、图标尺寸/间距、视图 flags
- `HKCU\Software\Microsoft\Windows\Shell\Bags\1\Desktop` 中的 `IconLayouts` 备份

不会读取文件内容，不会上传数据，不需要管理员权限。

## 接口

- **REST API**：`127.0.0.1:17321` + Bearer token + OpenAPI，见 `docs/api.md`
  - Token 在设置页查看/复制
  - `GET /health`、`GET /openapi.json`、`GET /api/v1/status`
  - `POST /api/v1/layouts/capture`、`POST /api/v1/layouts/:id/apply`
  - `POST /api/v1/undo`、`DELETE /api/v1/layouts/:id` 需要 `confirm: true`
- **MCP**：`zhuoxu_*` 工具，供 OpenCode 直接调用，见 `docs/mcp.md`
  - 设置页「安装到 OpenCode」会写入 `~/.config/opencode/opencode.jsonc` 并生成 CLI shim
  - 安装前自动备份 OpenCode 配置
  - 安装后重启 OpenCode 或重新加载会话
- **CLI**：`npm run cli -- --help`，真实 apply/undo 需要 `--yes`
- **冒烟**：
  ```powershell
  npm run smoke:installer
  npm run smoke:installed -- --target <安装目录>
  npm run smoke:api -- --target <安装目录>
  npm run smoke:mcp
  ```

## 已知限制

- 仅支持 Windows 10/11 x64
- 图标通过显示名称匹配；如果图标被重命名，应用时会被报告为缺失
- 桌面“自动排列图标”开启时，Windows 可能覆盖手动位置
- 安装包和 helper 未签名，SmartScreen 可能提示；暂无自动更新
- 构建产物（`release/`、`resources/win32/*.exe`、`resources/cli/*.cjs`）不进入 Git

## 开发文档

- [实施计划](docs/plan.md)
- [架构](docs/architecture.md)
- [Win32 helper 协议](docs/win32-protocol.md)
- [REST API](docs/api.md)
- [MCP 与 CLI](docs/mcp.md)
- [贪吃蛇模式](docs/snake.md)
- [测试与验收](docs/testing.md)
- [安全与隐私](docs/security.md)

## License

[MIT](LICENSE) © 2026 GJTSY

仓库：<https://github.com/GJTSY/Zhuoxu>
