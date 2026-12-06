# Win32 helper 协议

文件：`native/Zhuoxu.Win32`

输出：`resources/win32/Zhuoxu.Win32.exe`（本地构建，Git 忽略）

## 传输

- 进程：`Zhuoxu.Win32.exe --serve`
- stdin/stdout：UTF-8（无 BOM），一行一个 JSON 对象
- stderr：日志，不参与协议
- 请求：

```json
{ "id": 1, "method": "getState", "params": {} }
```

- 成功响应：

```json
{ "id": 1, "ok": true, "data": { ... } }
```

- 失败响应：

```json
{
  "id": 1,
  "ok": false,
  "error": {
    "code": "DESKTOP_LISTVIEW_NOT_FOUND",
    "message": "找不到桌面图标列表，Explorer 可能正在重启",
    "details": null
  }
}
```

- `id` 原样回传；客户端用递增数字匹配。
- 未知方法返回 `METHOD_NOT_FOUND`。

## 方法

### `ping`

```json
{ "id": 1, "method": "ping" }
```

```json
{
  "id": 1,
  "ok": true,
  "data": { "version": "0.1.0", "protocolVersion": 1 }
}
```

### `getState`

只读。返回当前桌面快照。

```json
{ "id": 2, "method": "getState" }
```

`data`：

```ts
interface SnapshotDto {
  capturedAt: string
  viewRect: RectDto
  virtualRect: RectDto
  monitors: MonitorDto[]
  items: ItemDto[]
  iconSize: number
  spacing: { x: number; y: number }
  flags: { autoArrange: boolean; snapToGrid: boolean; raw: number }
}
```

- `RectDto`：`{ left, top, right, bottom, width, height }`
- `MonitorDto`：`{ device, rect, workArea, primary, dpi, scale }`
- `ItemDto`：`{ index, name, x, y, screenX, screenY, monitor }`

真实双屏示例（脱敏）：

```json
{
  "viewRect": { "left": -2560, "top": 0, "right": 2560, "bottom": 1677, "width": 5120, "height": 1677 },
  "virtualRect": { "left": -2560, "top": 0, "right": 2560, "bottom": 1677, "width": 5120, "height": 1677 },
  "monitors": [
    { "device": "\\\\.\\DISPLAY1", "rect": { "left": -2560, "top": 77, "right": 0, "bottom": 1677, "width": 2560, "height": 1600 }, "primary": false, "dpi": 144, "scale": 1.5 },
    { "device": "\\\\.\\DISPLAY6", "rect": { "left": 0, "top": 0, "right": 2560, "bottom": 1440, "width": 2560, "height": 1440 }, "primary": true, "dpi": 96, "scale": 1 }
  ],
  "items": [
    { "index": 0, "name": "示例图标", "x": 2573, "y": 2, "screenX": 13, "screenY": 2, "monitor": "\\\\.\\DISPLAY6" }
  ],
  "spacing": { "x": 75, "y": 98 },
  "flags": { "autoArrange": false, "snapToGrid": true, "raw": 1075839524 }
}
```

### `applyPositions`

```json
{
  "id": 3,
  "method": "applyPositions",
  "params": {
    "positions": [
      { "index": 0, "x": 2573, "y": 2 },
      { "index": 1, "x": 2573, "y": 100 }
    ],
    "options": { "saveViewState": true, "dryRun": false, "fast": false }
  }
}
```

`data`：

```ts
interface ApplyResultDto {
  moved: number
  skipped: number
  failed: number
  saveViewState: boolean
  helperVersion: string
  warnings: string[]
}
```

行为：

- `dryRun: true`：不移动，只返回 `warnings: ["dryRun：未移动图标"]`
- `fast: true`：按给定顺序直接设置，不读取全量位置、不逐项校验、不保存视图状态；用于贪吃蛇每帧 2 个图标
- 关闭 `WM_SETREDRAW` → 批量设置 → 恢复重绘
- 16-bit 坐标用 `LVM_SETITEMPOSITION`
- 超出 16-bit 用 `LVM_SETITEMPOSITION32` + 远程 POINT
- 读回位置校验，容差 3px
- 全部成功且 `saveViewState: true` 时调用 `IShellView::SaveViewState`
- 部分失败时不保存视图状态，返回 warning

### `saveViewState`

```json
{ "id": 4, "method": "saveViewState" }
```

调用 `IShellView::SaveViewState`。失败返回 `SAVE_VIEW_STATE_FAILED`。

### `backupRegistry`

```json
{
  "id": 5,
  "method": "backupRegistry",
  "params": { "destDir": "C:\\Users\\<user>\\AppData\\Roaming\\Zhuoxu\\backups\\registry" }
}
```

`data`：

```ts
{ "binPath": "...IconLayouts-YYYYMMDD-HHmmss.bin", "regPath": "...IconLayouts-YYYYMMDD-HHmmss.reg" }
```

- `binPath` 是 `IconLayouts` 的原始二进制，可用于恢复
- `regPath` 是 `reg.exe export` 生成的文本备份，可能为 `null`

### `restoreRegistry`

```json
{
  "id": 6,
  "method": "restoreRegistry",
  "params": { "binPath": "...IconLayouts-YYYYMMDD-HHmmss.bin" }
}
```

写入 `HKCU\Software\Microsoft\Windows\Shell\Bags\1\Desktop\IconLayouts`。
恢复后通常需要重启 Explorer 才生效。

### `shutdown`

```json
{ "id": 7, "method": "shutdown" }
```

返回 `{ "shutdown": true }` 后退出。

## 错误码

| code | 含义 |
|---|---|
| `DESKTOP_LISTVIEW_NOT_FOUND` | 找不到 `SysListView32`，Explorer 可能正在重启 |
| `DESKTOP_ACCESS_DENIED` | 打不开 Explorer 进程，或不是 Explorer |
| `SAVE_VIEW_STATE_FAILED` | `IShellView::SaveViewState` 返回非 0 |
| `REGISTRY_VALUE_NOT_FOUND` | 找不到 `IconLayouts` |
| `METHOD_NOT_FOUND` | 未知方法 |
| `INTERNAL_ERROR` | 其它异常 |

## 坐标与 DPI

- helper 启动时调用 `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`，失败回退 `SetProcessDpiAwareness` / `SetProcessDPIAware`
- 显示器矩形是物理像素
- ListView 坐标是视图坐标；屏幕坐标 = 视图坐标 + 视图原点
- `localX/localY` 相对显示器左上角
- 支持负坐标（内屏在主屏左侧）

## 关键 Win32 常量

```c
LVM_GETITEMCOUNT       = LVM_FIRST + 4    // 0x1004
LVM_GETITEMPOSITION    = LVM_FIRST + 16   // 0x1010
LVM_GETITEMTEXTW       = LVM_FIRST + 115  // 0x1073
LVM_SETITEMPOSITION    = LVM_FIRST + 15   // 0x100F
LVM_SETITEMPOSITION32  = LVM_FIRST + 49   // 0x1031
LVM_GETITEMSPACING     = LVM_FIRST + 51   // 0x1033
```

> **严重警告**：`LVM_FIRST + 3` 是 `LVM_SETIMAGELIST`，不是
> `LVM_GETITEMSPACING`。误发会把桌面图标 image list 设为 NULL，
> 导致图标图像消失；需要重启 Explorer 恢复。`--self-test` 绝不能
> 发送任何非只读消息。

## 安全边界

- 只读图标显示名称/坐标，不读文件内容
- 不申请管理员权限；以普通用户运行
- 只打开 `explorer.exe` 进程，并校验进程名
- 不注入 DLL、不执行桌面文件
- 写操作只有：设置图标位置、保存视图状态、备份/恢复注册表
- 所有写操作由 UI/CLI 用户明确触发

## 构建

```powershell
npm run build:win32
```

脚本会执行：

```text
dotnet publish native/Zhuoxu.Win32 -c Release -r win-x64 --self-contained true /p:PublishSingleFile=true
```

输出 self-contained 单文件，约 64MB。该文件不进 Git。
