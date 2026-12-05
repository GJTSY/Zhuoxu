import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { AppError, toApiError } from '../shared/errors'
import { LayoutProfileSchema } from '../shared/schemas'
import type { LayoutProfile } from '../shared/types'
import { createCliCore } from './backend'

function text(value: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(value, null, 2)
      }
    ]
  }
}

function errorResult(error: unknown): {
  isError: true
  content: Array<{ type: 'text'; text: string }>
} {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify(toApiError(error), null, 2)
      }
    ]
  }
}

function summary(layout: LayoutProfile): Record<string, unknown> {
  return {
    id: layout.id,
    name: layout.name,
    description: layout.description,
    createdAt: layout.createdAt,
    updatedAt: layout.updatedAt,
    topology: layout.topology,
    iconCount: layout.icons.length,
    monitorCount: layout.snapshot.monitors.length,
    autoSwitch: layout.autoSwitch
  }
}

async function handle(fn: () => Promise<unknown>) {
  try {
    return text(await fn())
  } catch (error) {
    return errorResult(error)
  }
}

export async function runMcpServer(options: { dataDir?: string } = {}): Promise<void> {
  const core = await createCliCore(options.dataDir)
  const server = new McpServer({ name: 'zhuoxu', version: '0.1.0' })

  server.registerTool(
    'zhuoxu_status',
    {
      title: '桌序状态',
      description: '查看当前显示器拓扑、桌面图标数量、后端状态和自动切换状态。只读。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    async () =>
      handle(async () => {
        const status = await core.service.status()
        return {
          backend: status.backend,
          helperVersion: status.helperVersion,
          topology: status.topology,
          monitors: status.topology?.monitors ?? [],
          iconCount: status.snapshot?.items.length ?? 0,
          layouts: status.layouts,
          autoSwitch: status.autoSwitch,
          lastError: status.lastError
        }
      })
  )

  server.registerTool(
    'zhuoxu_list_layouts',
    {
      title: '列出布局',
      description: '列出已保存的桌面图标布局摘要。只读。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    async () =>
      handle(async () => ({
        layouts: (await core.service.list()).map(summary)
      }))
  )

  server.registerTool(
    'zhuoxu_get_layout',
    {
      title: '获取布局',
      description: '按名称或 ID 获取完整布局，包含图标名称和坐标。只读。',
      inputSchema: {
        layout: z.string().describe('布局名称或 ID')
      },
      annotations: { readOnlyHint: true }
    },
    async (args) => handle(async () => core.service.get(args.layout))
  )

  server.registerTool(
    'zhuoxu_capture_layout',
    {
      title: '抓取布局',
      description: '抓取当前桌面图标布局并保存为命名布局。只读桌面，不移动图标。',
      inputSchema: {
        name: z.string().min(1).describe('布局名称'),
        description: z.string().optional().describe('可选描述'),
        autoSwitch: z.boolean().optional().describe('是否用于自动切换')
      }
    },
    async (args) =>
      handle(async () =>
        core.service.capture({
          name: args.name,
          description: args.description ?? '',
          autoSwitch: args.autoSwitch ?? false
        })
      )
  )

  server.registerTool(
    'zhuoxu_apply_layout',
    {
      title: '应用布局',
      description:
        '应用桌面图标布局。建议先 dryRun=true 预览；真正执行需要 confirm=true。应用前会保存撤销点。',
      inputSchema: {
        layout: z.string().describe('布局名称或 ID'),
        dryRun: z.boolean().optional().describe('只预览，不移动图标'),
        confirm: z.boolean().optional().describe('真正执行时必须为 true'),
        missingMonitorPolicy: z.enum(['skip', 'primary']).optional().describe('缺失显示器策略')
      }
    },
    async (args) =>
      handle(async () => {
        if (args.dryRun !== true && args.confirm !== true) {
          throw new AppError('CONFIRM_REQUIRED', '真正应用布局需要 confirm=true；建议先 dryRun=true')
        }
        return core.service.apply(args.layout, {
          dryRun: args.dryRun === true,
          missingMonitorPolicy: args.missingMonitorPolicy ?? 'skip',
          source: 'manual'
        })
      })
  )

  server.registerTool(
    'zhuoxu_undo',
    {
      title: '撤销布局',
      description: '撤销最近一次应用，恢复之前的图标位置。需要 confirm=true。',
      inputSchema: {
        confirm: z.boolean().optional().describe('必须为 true')
      }
    },
    async (args) =>
      handle(async () => {
        if (args.confirm !== true) {
          throw new AppError('CONFIRM_REQUIRED', '撤销需要 confirm=true')
        }
        return core.service.undo()
      })
  )

  server.registerTool(
    'zhuoxu_rename_layout',
    {
      title: '重命名布局',
      description: '重命名已有布局。',
      inputSchema: {
        layout: z.string().describe('布局名称或 ID'),
        name: z.string().min(1).describe('新名称')
      }
    },
    async (args) => handle(async () => core.service.rename(args.layout, args.name))
  )

  server.registerTool(
    'zhuoxu_delete_layout',
    {
      title: '删除布局',
      description: '删除布局记录，不删除桌面文件。需要 confirm=true。',
      inputSchema: {
        layout: z.string().describe('布局名称或 ID'),
        confirm: z.boolean().optional().describe('必须为 true')
      }
    },
    async (args) =>
      handle(async () => {
        if (args.confirm !== true) {
          throw new AppError('CONFIRM_REQUIRED', '删除布局需要 confirm=true')
        }
        await core.service.remove(args.layout)
        return { deleted: true }
      })
  )

  server.registerTool(
    'zhuoxu_export_layout',
    {
      title: '导出布局',
      description: '导出完整布局 JSON。只读。',
      inputSchema: {
        layout: z.string().describe('布局名称或 ID')
      },
      annotations: { readOnlyHint: true }
    },
    async (args) => handle(async () => core.service.get(args.layout))
  )

  server.registerTool(
    'zhuoxu_import_layout',
    {
      title: '导入布局',
      description: '从布局 JSON 文本导入新布局。会生成新的布局 ID。',
      inputSchema: {
        layoutJson: z.string().describe('完整布局 JSON'),
        name: z.string().optional().describe('可选的新名称')
      }
    },
    async (args) =>
      handle(async () => {
        let parsed: unknown
        try {
          parsed = JSON.parse(args.layoutJson)
        } catch {
          throw new AppError('VALIDATION_ERROR', 'layoutJson 不是有效 JSON')
        }
        const profile = LayoutProfileSchema.parse(parsed)
        const now = new Date().toISOString()
        return core.layouts.create({
          ...profile,
          id: randomUUID(),
          name: args.name?.trim() || profile.name,
          createdAt: now,
          updatedAt: now,
          autoSwitch: false
        })
      })
  )

  server.registerTool(
    'zhuoxu_set_auto_switch',
    {
      title: '开关自动切换',
      description: '开启或关闭全局自动切换。',
      inputSchema: {
        enabled: z.boolean().describe('true 开启，false 关闭')
      }
    },
    async (args) =>
      handle(async () => {
        const settings = await core.settings.update({ autoSwitch: args.enabled })
        const { apiToken, ...safe } = settings
        void apiToken
        return safe
      })
  )

  console.error(`[zhuoxu-mcp] ready (backend=${core.backend.kind})`)
  await server.connect(new StdioServerTransport())

  process.once('SIGINT', () => {
    void core.backend.dispose().finally(() => process.exit(0))
  })
  process.once('SIGTERM', () => {
    void core.backend.dispose().finally(() => process.exit(0))
  })
}
