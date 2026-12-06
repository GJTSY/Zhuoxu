# REST API（已实现，M4）

状态：**已实现**。桌面应用启动后默认监听 `127.0.0.1:17321`；token 在设置页查看/复制。

## 基础

- 地址：`http://127.0.0.1:<port>`
- 默认端口：`17321`；冲突时顺延
- 只绑定 `127.0.0.1`
- 认证：`Authorization: Bearer <token>`
- Token 存在 `%APPDATA%\Zhuoxu\settings.json`，设置页可查看/复制/重置
- 拒绝任何带 `Origin` 的请求（防止浏览器跨站调用）
- 简单限流：默认 120 次/分钟
- OpenAPI：`GET /openapi.json`
- 健康检查：`GET /health`（无需 token）

## 响应

成功：

```json
{ "ok": true, "data": { } }
```

失败：

```json
{
  "ok": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "布局不存在",
    "hint": "先运行 zhuoxu list 查看可用布局",
    "details": null
  }
}
```

HTTP 状态：

- `400` 参数错误
- `401` token 错误
- `404` 布局不存在
- `409` 名称冲突/状态冲突
- `423` 桌面操作被锁
- `429` 限流
- `500` 内部错误
- `501` 非 Windows
- `503` helper 不可用

## 端点

### `GET /health`

```json
{ "ok": true, "data": { "status": "ok", "version": "0.1.0", "uptime": 123 } }
```

### `GET /api/v1/status`

当前显示器拓扑、图标数量、后端状态、布局数量、自动切换状态。

### `GET /api/v1/layouts`

布局摘要列表（不包含完整图标数组）。

### `GET /api/v1/layouts/:idOrName`

完整布局。

### `POST /api/v1/layouts/capture`

```json
{
  "name": "扩展布局",
  "description": "外接屏在右侧",
  "autoSwitch": false
}
```

抓取当前桌面。只读桌面，不移动图标。

### `PATCH /api/v1/layouts/:id`

```json
{ "name": "新名称", "description": "...", "autoSwitch": true }
```

### `DELETE /api/v1/layouts/:id`

```json
{ "confirm": true }
```

只删除布局记录，不删除桌面文件。

### `POST /api/v1/layouts/:idOrName/apply`

```json
{
  "dryRun": true,
  "allowMissing": true,
  "missingMonitorPolicy": "skip"
}
```

- `dryRun: true`：返回 `ApplyPlan`，不移动图标
- `dryRun: false`：移动图标，保存撤销快照和注册表备份；必须同时传 `confirm: true`
- 建议先 dry-run，再带 `confirm: true` 真正应用

### `POST /api/v1/undo`

```json
{ "confirm": true }
```

撤销最近一次应用。

### `GET /api/v1/history`

最近的撤销快照列表。

### `GET /api/v1/display`

当前显示器拓扑和虚拟屏。

### `POST /api/v1/auto-switch`

```json
{ "enabled": true }
```

### `GET /api/v1/settings` / `PATCH /api/v1/settings`

允许修改的设置子集：

- `autoSwitch`
- `autoStart`
- `closeToTray`
- `hotkeysEnabled`
- `advancedTools`
- `startupRepair`

`apiPort` / `apiToken` 修改需要重启 API 或重新生成 token。

### `POST /api/v1/desktop/move`（规划，M6）

尚未实现。计划用于模型/脚本按名称移动图标到指定屏幕坐标，需要 `advancedTools: true` + `confirm: true`。

## 示例

```powershell
$token = "<TOKEN>"
$base = "http://127.0.0.1:17321"

curl.exe -s "$base/health"

curl.exe -s -H "Authorization: Bearer $token" "$base/api/v1/status"

curl.exe -s -X POST -H "Authorization: Bearer $token" -H "Content-Type: application/json" `
  -d '{"name":"扩展布局","description":"外接屏在右侧"}' `
  "$base/api/v1/layouts/capture"

curl.exe -s -X POST -H "Authorization: Bearer $token" -H "Content-Type: application/json" `
  -d '{"dryRun":true}' `
  "$base/api/v1/layouts/扩展布局/apply"
```

## 冒烟

```powershell
npm run smoke:api -- --target <安装目录>
```

检查：

- `/health` 200
- 无 token 的 `/api/v1/status` 401
- 带 token 的 `/api/v1/status` 200，`backend: win32`
- `/api/v1/layouts` 200
- `/openapi.json` 200

## 安全

- 只监听 `127.0.0.1`
- Bearer token 随机生成，存于用户配置
- 拒绝 `Origin`，避免网页 CSRF
- 限流，避免模型循环刷接口
- 不记录 token/图标名称到日志（默认）
- 高级移动工具默认关闭
- 构建产物和 token 不进 Git
