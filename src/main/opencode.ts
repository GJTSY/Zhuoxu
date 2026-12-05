import { join } from 'node:path'
import { MCP_SERVER_NAME } from '../shared/constants'

export function getCliShimPath(): string {
  const appData = process.env.APPDATA ?? ''
  return join(appData, 'Zhuoxu', 'cli', 'zhuoxu.cmd')
}

export function buildMcpSnippet(): string {
  const shim = getCliShimPath()
  return JSON.stringify(
    {
      mcp: {
        servers: {
          [MCP_SERVER_NAME]: {
            type: 'local',
            command: [shim, 'mcp'],
            codemode: false
          }
        }
      }
    },
    null,
    2
  )
}

export function buildOpenCodeSkill(): string {
  return `---
name: 桌序
description: 管理 Windows 桌面图标布局：查看当前布局、抓取/应用布局、撤销、自动切换。使用 zhuoxu MCP 工具。
metadata:
  opencode/autoinvoke: true
---

# 桌序

当用户要求查看、保存、恢复或切换桌面图标布局时，使用 \`zhuoxu_*\` MCP 工具。

- 先调用 \`zhuoxu_status\` 了解当前显示器拓扑和图标数量。
- 应用布局前先用 \`zhuoxu_apply_layout\` 的 \`dryRun: true\` 预览。
- 修改桌面图标位置是可逆的；应用前会保存撤销点。
- 不要读取桌面文件内容；桌序只使用图标显示名和坐标。
- 删除布局、直接移动图标等操作需要用户明确确认。
`
}
