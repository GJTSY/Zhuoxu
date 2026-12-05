# 测试与验收

## 当前状态

已验证：

- `npm run typecheck` 通过
- `npm test`：3 个测试文件、12 个测试通过
- `npm run build` 通过
- `npm run start` 能启动 Electron，preload 正常
- C# helper `--self-test` 读取真实桌面成功：
  - 157 个图标
  - 2 台显示器
  - 虚拟屏 5120×1677
  - 间距 75×98
  - 自动排列关闭、对齐网格开启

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

- `ApplyPlanner`：精确匹配、跨拓扑映射、缺失图标、自动排列警告
- `TopologyService`：hash 稳定性、单屏/扩展分类
- `LayoutStore`：CRUD、名称冲突、重命名/删除、`schemaVersion`
- `legacyImport`：旧版快照解析、缺失文件错误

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

1. 抓取“仅第二屏”布局
2. 抓取“扩展”布局
3. 开启自动切换（M3）
4. 来回切换模式
5. 检查：
   - 内屏图标数 0
   - 外接屏图标数 157
   - 布局与抓取时一致

## Explorer 重启

```powershell
Stop-Process -Name explorer -Force
Start-Sleep -Seconds 3
Start-Process explorer.exe
Start-Sleep -Seconds 7
node resources\cli\index.cjs status --json
```

检查图标数量、拓扑和布局是否保持。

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

## 打包后冒烟（M5）

```powershell
npm run dist
```

检查：

- 安装版/便携版能启动
- 托盘图标正常
- `resources/win32/Zhuoxu.Win32.exe` 被打包
- `resources/cli/index.cjs` 被打包
- CLI shim 可运行
- MCP 配置可被 OpenCode 加载
- 安装包不包含 `.writ`/`.opencode`/源码 map
- `release/` 没有进入 Git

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
