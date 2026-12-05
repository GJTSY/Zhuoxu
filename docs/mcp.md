# MCP 与 CLI

## CLI（当前可用）

开发模式：

```powershell
npm run cli -- status
npm run cli -- list
npm run cli -- capture "扩展布局" --description "外接屏在右侧"
npm run cli -- apply "扩展布局" --dry-run
npm run cli -- apply "扩展布局" --yes
npm run cli -- undo --yes
npm run cli -- legacy-import
```

所有读取命令支持 `--json`：

```powershell
npm run cli -- status --json
npm run cli -- list --json
```

安全约定：

- `capture` / `status` / `list` 只读
- `apply` 不带 `--yes` 时只打印 dry-run 计划
- `undo` 需要 `--yes`
- 自动化/模型调用应优先使用 MCP，并先 dry-run

## MCP（已实现，M4）

状态：**已实现**。`zhuoxu mcp` 启动 stdio MCP server，已通过 `scripts/smoke-mcp.mjs` 握手和工具调用测试。

### 服务名

`zhuoxu`

### 启动

```powershell
zhuoxu mcp
```

stdio JSON-RPC，不占端口，不需要 token。

### 工具

| 工具 | 作用 | 副作用 |
|---|---|---|
| `zhuoxu_status` | 当前拓扑、图标数量、后端状态 | 只读 |
| `zhuoxu_list_layouts` | 列出布局摘要 | 只读 |
| `zhuoxu_get_layout` | 获取完整布局 | 只读 |
| `zhuoxu_capture_layout` | 抓取当前布局 | 只读桌面，写本地布局 |
| `zhuoxu_apply_layout` | 应用布局 | 移动图标；先保存撤销点；真正执行需要 `confirm: true` |
| `zhuoxu_undo` | 撤销最近应用 | 移动图标；需要 `confirm: true` |
| `zhuoxu_rename_layout` | 重命名 | 写本地布局 |
| `zhuoxu_delete_layout` | 删除布局 | 需要 `confirm: true` |
| `zhuoxu_export_layout` | 导出布局 JSON | 只读 |
| `zhuoxu_import_layout` | 导入布局 JSON | 写本地布局 |
| `zhuoxu_set_auto_switch` | 开关自动切换 | 写设置 |

`zhuoxu_desktop_move`（按名称移动图标）规划在 M6，尚未注册。

### 工具约定

- 返回 JSON 文本；失败时 `isError: true`
- 工具描述写清副作用
- `apply` 建议先 `dryRun: true`；真正执行需要 `confirm: true`
- `undo` / `delete` 需要 `confirm: true`
- 不读取桌面文件内容
- 不要求管理员权限

### OpenCode 配置

设置页「安装到 OpenCode」会生成：

```text
%APPDATA%\Zhuoxu\cli\zhuoxu.cmd
```

OpenCode 配置（`~/.config/opencode/opencode.jsonc`）：

```jsonc
{
  "mcp": {
    "servers": {
      "zhuoxu": {
        "type": "local",
        "command": [
          "C:\\Users\\<user>\\AppData\\Roaming\\Zhuoxu\\cli\\zhuoxu.cmd",
          "mcp"
        ],
        "codemode": false
      }
    }
  }
}
```

安装流程会：

1. 写入 CLI shim（`ELECTRON_RUN_AS_NODE=1` + 安装版 exe + `resources/cli/index.cjs`）
2. 备份 `opencode.jsonc`
3. 用 `jsonc-parser` 只修改 `mcp.servers.zhuoxu`
4. 保留注释/未知字段
5. 校验 JSONC
6. 提示重启 OpenCode/重新加载会话

### 可选：使用指南技能（尚未接入 UI）

后续可以安装：

```text
~/.config/opencode/skills/zhuoxu/SKILL.md
```

技能会让模型知道：

- 先调用 `zhuoxu_status`
- 应用前先 `dryRun`
- `zhuoxu_undo` 可恢复
- 删除/高级移动需要用户确认
- 不要读取桌面文件内容

### 模型调用示例

```text
1. 调用 zhuoxu_status，确认当前是扩展模式、2 台显示器。
2. 调用 zhuoxu_list_layouts，找到“扩展布局”。
3. 调用 zhuoxu_apply_layout(name="扩展布局", dryRun=true)，查看将移动 157 个图标。
4. 用户确认后调用 zhuoxu_apply_layout(name="扩展布局")。
5. 如果位置不对，调用 zhuoxu_undo(confirm=true)。
```

## CLI shim（M4）

安装版会写入：

```text
%APPDATA%\Zhuoxu\cli\zhuoxu.cmd
```

shim 使用 Electron 的 Node 模式运行打包后的 CLI：

```bat
@echo off
setlocal
set "ZHUOXU_RESOURCES=<app resources>"
set "ELECTRON_RUN_AS_NODE=1"
"<app exe>" "<app resources>\cli\index.cjs" %*
```

这样不需要用户额外安装 Node。

## 冒烟

```powershell
npm run build:cli
npm run smoke:mcp
npm run smoke:mcp -- --shim "$env:APPDATA\Zhuoxu\cli\zhuoxu.cmd"
```

检查：

- `initialize` 返回 `serverInfo.name = zhuoxu`
- `tools/list` 包含 `zhuoxu_status` 和 `zhuoxu_apply_layout`
- `tools/call zhuoxu_status` 返回 `backend: win32`、`iconCount > 0`
- shim 路径也能完成同样的握手

## 测试

- CLI：`npm run build:cli` 后运行 `node resources/cli/index.cjs status --json`
- MCP：`npm run smoke:mcp`
- OpenCode：设置页安装后重启，要求模型调用 `zhuoxu_status`
- 不使用真实 apply 作为自动测试；用 mock 后端
