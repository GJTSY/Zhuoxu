# 测试与验收

## 当前状态

已验证：

- `npm run typecheck` 通过
- `npm test`：10 个测试文件、41 个测试通过（含自动切换 4 个、REST API 8 个、设置持久化 2 个、历史恢复 1 个、重名图标 1 个、贪吃蛇 13 个）
- `npm run build` 通过
- `npm run start` 能启动 Electron，preload 正常
- C# helper `--self-test` 读取真实桌面成功：
  - 157 个图标
  - 2 台显示器
  - 虚拟屏 5120×1677
  - 间距 75×98
  - 自动排列关闭、对齐网格开启
- 本地安装版已通过 CDP 冒烟：
  - 窗口标题「桌序」
  - `Win32 后端`
  - 157 个图标
  - 布局「扩展布局」可见
  - helper 版本 0.1.0
- REST API 冒烟通过：
  - `/health` 200
  - 无 token `/api/v1/status` 401
  - 带 token `/api/v1/status` 200，`backend: win32`
  - `/api/v1/layouts` 200
  - `/openapi.json` 200
- MCP 冒烟通过：
  - `initialize` 返回 `zhuoxu`
  - 11 个 `zhuoxu_*` 工具
  - `zhuoxu_status` 返回 `backend: win32`、`iconCount > 0`
  - 安装版 CLI shim 也能完成同样握手
- 真实双屏自动切换通过：
  - 扩展 → 仅第二屏：自动应用「单屏布局」，147 个图标全在第二屏
  - 仅第二屏 → 扩展：自动应用「扩展布局」，147/147 位置匹配
  - 日志有 `[auto] ... -> applied`，历史新增 `source: auto` 快照
  - 重名图标（两个 Kimi）和整列占位冲突已修复
- Explorer 重启通过：
  - 重启后 147 个图标、extend 拓扑保持
  - 应用和 REST API 仍正常
  - 同名 Kimi 为两个不同项，位置集合一致（按名称匹配不区分二者）
- 整机重启通过：
  - 登录后桌序静默启动到托盘（`--hidden`，无可见主窗口）
  - 5 秒后 `[auto] startup repair requested`，随后自动应用扩展布局
  - 147/147 位置匹配，历史新增 `source: auto` 快照
- NSIS 安装包冒烟通过：
  - 静默安装到临时目录
  - 开始菜单快捷方式创建，无桌面快捷方式
  - 安装版启动，`backend: win32`
  - 静默卸载，程序目录移除
  - `%APPDATA%\Zhuoxu\settings.json` 保留
- portable 便携版冒烟通过：CDP 可访问，`backend: win32`、布局可读

## 静态检查

```powershell
npm run typecheck
npm run build
```

`npm run build` 会先跑 typecheck，再构建 main/preload/renderer。

## 单元测试

```powershell
npm test
```

覆盖：

- `ApplyPlanner`：精确匹配、跨拓扑映射、缺失图标、自动排列警告、重名图标按出现顺序匹配
- `TopologyService`：hash 稳定性、单屏/扩展分类
- `LayoutStore`：CRUD、名称冲突、重命名/删除、`schemaVersion`
- `HistoryService`：摘要列表、按 ID 恢复、恢复前快照
- `SnakeGame`：移动、转向、吃食物、撞墙
- `snake playfield`：空屏、其它屏停车、同屏停车、全员长蛇
- `SnakeService`：经典/全员开始、tick、退出恢复、崩溃恢复
- `legacyImport`：旧版快照解析、缺失文件错误

## 本地安装版冒烟

```powershell
node scripts/install-local.mjs --target <安装目录> --skip-build --no-launch
node scripts/smoke-installed.mjs --target <安装目录>
```

通过标准：

- 目标目录有 `Zhuoxu.exe`
- 有 `resources/win32/Zhuoxu.Win32.exe`
- 有 `resources/cli/index.cjs`
- 有 `resources/icon.png`
- CDP 返回 `ok: true`
- `backend: win32`
- `items > 0`
- `layouts > 0`
- UI 文本包含「Win32 后端」和已有布局名
- 截图保存成功

> 本地 `--dir` 构建使用 `electronDist: node_modules/electron/dist`，
> 并设置 `signExecutable: false`：保留 exe 图标/版本编辑，跳过代码签名。

## REST API 冒烟

```powershell
npm run smoke:api -- --target <安装目录>
```

检查 health、401、status、layouts、openapi。脚本只发 GET，不移动图标。

## MCP 冒烟

```powershell
npm run build:cli
npm run smoke:mcp
npm run smoke:mcp -- --shim "$env:APPDATA\Zhuoxu\cli\zhuoxu.cmd"
```

检查 `initialize`、`tools/list`、`zhuoxu_status`；安装版 shim 使用 Electron 的 Node 模式运行打包后的 CLI。

## Win32 helper 自测（只读）

```powershell
.\resources\win32\Zhuoxu.Win32.exe --self-test
```

通过标准：

- `ok: true`
- `items > 0`
- `monitors >= 1`
- `spacing.x` / `spacing.y` 是合理值（例如 75×98）
- `viewRect` / `virtualRect` 与当前显示器布局一致

> `--self-test` 只能发送只读消息。禁止发送 `WM_SETREDRAW`、
> `LVM_SETITEMPOSITION`、`SaveViewState` 或任何 `LVM_SET*`。
> 特别注意 `LVM_GETITEMSPACING` 是 `LVM_FIRST + 51`。

## CLI 只读测试

```powershell
node resources\cli\index.cjs status --json
node resources\cli\index.cjs list --json
node resources\cli\index.cjs capture "测试布局" --description "只读抓取"
```

抓取会写本地 `layouts.json`，但不会移动图标。

## dry-run 测试

```powershell
node resources\cli\index.cjs apply "测试布局" --dry-run --json
```

通过标准：

- 返回 `ApplyPlan`
- `moves` 数量合理
- `missing` 为空或可解释
- `warnings` 包含拓扑/自动排列提示

## 真实 apply / undo（需要用户确认）

> 自动测试不要移动真实图标。以下仅在用户明确同意后手工执行。

1. 先抓取当前布局，确保有撤销点。
2. 执行 `apply --yes`。
3. 观察图标是否全部落在外接屏，内屏 0 个。
4. 执行 `undo --yes`，确认恢复。
5. 检查 `%APPDATA%\Zhuoxu\history\` 和 `backups\registry\` 是否有记录。

通过标准：

- `applied` 等于预期移动数量
- `failed: 0`
- `saveViewState: true`
- 内屏 0 个，外接屏 157 个
- 撤销后位置恢复

## 双屏模式验收

1. 抓取“仅第二屏”布局，开启该布局的「用于自动切换」
2. 抓取“扩展”布局，开启该布局的「用于自动切换」
3. 打开顶层「自动切换」
4. 来回切换模式
5. 检查：
   - 内屏图标数 0
   - 外接屏图标数 157
   - 布局与抓取时一致
   - `%APPDATA%\Zhuoxu\logs\app.log` 有 `[auto] applied` 记录
   - 托盘「暂停自动切换」有效
6. 设置页开启「启动时校正布局」，重启后检查一次

## 撤销历史

1. 应用一次布局，生成撤销点
2. 点击右侧「撤销历史」
3. 确认列表显示时间、来源（手动/自动/撤销前）、布局名和图标数
4. 选择一个快照并点击「恢复选中快照」
5. 检查图标位置恢复，且列表新增一条「撤销前」记录

通过标准：恢复后仍可再次撤销；快照文件写入 `%APPDATA%\Zhuoxu\history\`。

## 开机自启

1. 设置页打开「开机自启」
2. 检查注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 有 `Zhuoxu`，值为 `"<安装目录>\Zhuoxu.exe" --hidden`
3. 关闭「开机自启」，确认该值被移除
4. 手动运行 `Zhuoxu.exe --hidden`，确认窗口不弹出、托盘图标存在

## Explorer 重启

```powershell
Stop-Process -Name explorer -Force
Start-Sleep -Seconds 3
Start-Process explorer.exe
Start-Sleep -Seconds 7
node resources\cli\index.cjs status --json
```

检查图标数量、拓扑和布局是否保持。

## 整机重启

1. 设置页开启「开机自启」和「启动时校正布局」
2. 重启电脑
3. 登录后等 10 秒，不要手动打开桌序
4. 检查：
   - 托盘有桌序图标，主窗口未自动弹出
   - `%APPDATA%\Zhuoxu\logs\app.log` 有 `[app] started` 和 `[auto] startup-repair -> applied`
   - 图标数量、拓扑和布局与重启前一致
   - 历史目录新增 `source: auto` 快照

## OpenCode 安装验收

1. 设置页点击「安装到 OpenCode」
2. 检查 `~/.config/opencode/opencode.jsonc` 中同时存在 `writ` 和 `zhuoxu`
3. 检查 `%APPDATA%\Zhuoxu\backups\opencode\` 有配置备份
4. 重启 OpenCode/重新加载会话
5. 要求模型调用 `zhuoxu_status`，应返回当前双屏和图标数量
6. 不要自动真实 apply；先让模型 dry-run

## 贪吃蛇验收

1. 打开顶栏「贪吃蛇」，确认自动选屏（优先空屏）
2. 经典短蛇 8 节开始，确认：
   - 蛇身图标移到游戏屏
   - 覆盖层出现食物、蛇头光晕、身体标记、分数
   - HUD 自动获得焦点，方向键可转向
   - 空格暂停/继续，Esc 退出并恢复
3. 选择全员长蛇，确认全部图标排成蛇，退出后恢复
4. 开始游戏后强制结束 `Zhuoxu.exe`，重新启动：
   - 日志出现 `[snake] recovered N icons`
   - `snake-session.json` 被清理
   - 图标位置与开始前一致
5. 游戏期间尝试应用布局：返回 `GAME_ACTIVE`
6. 游戏期间切换显示器：游戏停止并恢复

通过标准：

- 经典模式每帧最多 2 个图标移动
- 游戏屏图标数量 = 蛇身 + 停车图标
- 退出/崩溃恢复后，所有被移动图标回到原 `index` + 原坐标
- 自动切换在游戏期间暂停，退出后恢复
- 覆盖层透明、点击穿透；HUD 可见且可键盘控制

## 失败路径

| 场景 | 预期 |
|---|---|
| helper 不存在 | 回退 mock，状态栏提示 |
| helper 崩溃 | 请求失败，下次调用重启 |
| Explorer 重启中 | 重试 10s，仍失败返回 `DESKTOP_LISTVIEW_NOT_FOUND` |
| `SaveViewState` 失败 | 位置已移动，返回 warning，允许撤销 |
| 布局名称重复 | `CONFLICT` |
| 布局文件损坏 | 隔离 `.corrupt-*`，重建空数据 |
| 并发 apply | `BUSY` |
| 图标改名/删除 | `missing`，不移动/不删除其它文件 |

## 安装包冒烟（M5）

```powershell
npm run dist
npm run smoke:installer
```

`smoke:installer` 会：

1. 检查没有正在运行的桌序、没有其他已安装版本（NSIS 会把同 appId 安装视为升级）
2. 在临时目录静默安装 NSIS 安装包
3. 校验 `Zhuoxu.exe`、helper、CLI、图标资源
4. 启动安装版并跑 CDP 检查（后端、图标数、布局）
5. 静默卸载
6. 校验卸载后程序目录移除、`%APPDATA%\Zhuoxu\settings.json` 保留

安装包检查：

- 当前用户安装，不要求管理员权限
- 开始菜单「桌序」，默认不创建桌面快捷方式
- `resources/win32/Zhuoxu.Win32.exe` 被打包
- `resources/cli/index.cjs` 被打包
- exe 有图标和版本信息，未签名
- `release/` 没有进入 Git

便携版：

```powershell
.\release\Zhuoxu-0.1.0-portable.exe --remote-debugging-port=9225
```

通过标准：CDP 页面可访问，`window.zhuoxu.getStatus()` 返回 `backend: win32`、`items > 0`。

## 手工 UX 验收

- 首次运行空状态
- 抓取弹窗
- dry-run 弹窗的移动/缺失/警告
- 应用成功 toast
- 撤销成功 toast
- 错误状态（helper 不可用）
- 设置页 API/MCP 配置复制
- 关闭窗口最小化到托盘
- 托盘菜单

## 未来 CI

建议在 Windows runner 上：

```text
npm ci
npm run typecheck
npm test
npm run build
```

真实 apply/undo 和双屏切换只做手工/专用机器验收。
