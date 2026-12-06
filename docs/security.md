# 安全与隐私

## 数据最小化

桌序只读取：

- 桌面图标的**显示名称**
- 图标的**屏幕坐标**
- 显示器设备名、分辨率、DPI、工作区
- 图标尺寸/间距、桌面视图 flags
- `HKCU\Software\Microsoft\Windows\Shell\Bags\1\Desktop\IconLayouts` 的二进制备份

不读取：

- 桌面文件内容
- 快捷方式目标内容
- 文件/目录的实际数据
- 浏览器、聊天、文档内容
- 剪贴板

不上传任何数据。REST/MCP/CLI 都是本地接口。

## 数据目录

```text
%APPDATA%\Zhuoxu\
├─ settings.json
├─ layouts.json
├─ history\
├─ backups\
│  ├─ layouts\
│  └─ registry\
├─ logs\
└─ cli\
```

- 目录权限继承当前用户
- 不做跨用户共享
- 备份保留数量可配置（默认 20）
- 用户可在设置页「打开数据目录」查看/删除

## 权限

- 不需要管理员权限
- 应用以当前用户运行
- helper 只打开 `explorer.exe` 进程
- 不注入 DLL、不修改系统服务、不创建计划任务
- 安装包按当前用户安装，不创建计划任务/系统服务
- 卸载只删除程序目录和快捷方式，保留 `%APPDATA%\Zhuoxu`
- 开机自启使用当前用户登录项（`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，值名 `Zhuoxu`），可在设置页关闭；启动参数 `--hidden` 静默到托盘

如果以管理员身份运行，可能无法正确访问当前用户的 Explorer 桌面；README 建议普通用户运行。

## 写入安全

- 所有 JSON 写入走原子写：临时文件 → fsync → rename
- 覆盖前备份到 `backups/`
- 布局/设置写入用文件锁串行化
- 桌面 apply/undo 用 `desktop.lock` 串行化
- 读取用 Zod 校验；损坏文件隔离为 `.corrupt-<timestamp>`
- 删除布局只删除应用记录，不删除任何桌面文件

## 桌面操作

- `apply` 前保存撤销快照
- 应用前备份 `IconLayouts`
- helper 移动后读回校验
- 失败/部分失败不保存视图状态
- 撤销可恢复上一布局
- 注册表恢复是最后手段，需要用户确认并重启 Explorer

## REST API

- 只绑定 `127.0.0.1`
- Bearer token 随机生成，存于用户配置
- 拒绝带 `Origin` 的请求，防止网页 CSRF
- 简单限流，防止模型循环刷接口
- 高级移动工具默认关闭
- 破坏性操作要求 `confirm`
- 不在日志中记录 token
- token 可重置，旧客户端立即失效

## MCP

- stdio，本地进程，不监听端口
- 工具描述写清副作用
- `delete` 要求 `confirm: true`
- `apply` 建议先 `dryRun`，真正执行要求 `confirm: true`
- `undo` 要求 `confirm: true`
- 应用前自动保存撤销点
- OpenCode 配置写入前备份，只修改 `mcp.servers.zhuoxu`
- 使用指南技能不包含 token/密钥

## 贪吃蛇

- 纯 GUI 功能，不通过 REST/MCP 暴露
- 只移动图标位置，不创建/删除桌面文件
- 开始前写 `%APPDATA%\Zhuoxu\snake-session.json`，记录所有被移动图标的原始位置
- 正常退出、Esc、HUD 关闭、应用退出都会恢复；游戏结束后点 HUD「退出并恢复」
- 强杀后下次启动先恢复再执行启动校正
- 游戏期间暂停自动切换，布局 apply/undo 返回 `GAME_ACTIVE`
- 覆盖层透明、点击穿透；不读取桌面文件内容
- 自动选屏会临时停车：空屏优先，其次其它屏，最后同屏右侧
- 恢复失败时保留会话文件，避免丢失原始位置

## 日志

默认记录：

- 时间、级别、操作类型
- 图标数量、显示器数量、耗时
- 错误码/错误消息
- helper 版本

默认不记录：

- 图标名称（除非 debug 模式）
- API token
- 桌面文件路径/内容
- 用户个人信息

## 构建与 Git

- `release/`、`resources/win32/*.exe`、`resources/cli/*.cjs` 不进 Git
- `node_modules/`、`out/`、`dist/`、日志、备份、历史不进 Git
- `.writ/`、`.opencode/` 等本地元数据不进 Git
- 提交使用 `github-safe-commit`：
  - 本地 noreply 作者
  - 扫描暂存区的个人邮箱/密钥/本机路径
  - 只 stage 明确文件
  - 不提交安装包

## 已知风险

- 未签名：SmartScreen/AV 可能提示
- helper 使用跨进程读内存（读取 ListView 文本/坐标），可能触发 AV 启发式
- 图标名称可能包含用户文件名，属于本地数据；不要分享 `layouts.json`
- 自动切换可能移动图标；默认关闭，可暂停
- 自动排列/对齐网格可能覆盖位置；UI 会提示
- Windows 更新可能改变 shell 行为；helper 会返回明确错误码

## 报告问题

如果怀疑数据泄露或安全问题：

1. 停止使用并备份 `%APPDATA%\Zhuoxu`
2. 不要在公开 issue 中粘贴 token、图标名称或日志中的个人信息
3. 只提供脱敏后的错误码、版本、显示器数量和复现步骤
