#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { createCore } from '../core'
import type { DesktopBackend } from '../core/platform/DesktopBackend'
import { MockDesktopBackend } from '../core/platform/MockDesktopBackend'
import { resolveWin32HelperPath, Win32Backend } from '../core/platform/Win32Backend'
import { AppError, toApiError } from '../shared/errors'
import type { ApplyOptions, ApplyPlan, ApplyResult, LayoutProfile } from '../shared/types'

interface ParsedArgs {
  command: string
  positionals: string[]
  flags: Record<string, string | boolean>
  json: boolean
  dataDir?: string
}

const HELP = `桌序 (zhuoxu) — Windows 桌面图标布局管理器

用法:
  zhuoxu status [--json]
  zhuoxu list [--json]
  zhuoxu capture <名称> [--description <描述>] [--auto-switch] [--json]
  zhuoxu apply <名称|ID> [--dry-run] [--yes] [--json]
  zhuoxu undo [--yes] [--json]
  zhuoxu legacy-import [--json]
  zhuoxu mcp
  zhuoxu --version
  zhuoxu --help

选项:
  --data-dir <路径>   使用指定数据目录
  --json              输出 JSON
`

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = []
  const flags: Record<string, string | boolean> = {}
  let json = false
  let dataDir: string | undefined
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg === '--dry-run') {
      flags['dry-run'] = true
      continue
    }
    if (arg === '--yes' || arg === '-y') {
      flags.yes = true
      continue
    }
    if (arg === '--auto-switch') {
      flags['auto-switch'] = true
      continue
    }
    if (arg === '--description' || arg === '--data-dir') {
      const value = argv[i + 1]
      if (!value) throw new AppError('VALIDATION_ERROR', `${arg} 需要一个值`)
      if (arg === '--description') flags.description = value
      if (arg === '--data-dir') dataDir = value
      i += 1
      continue
    }
    if (arg.startsWith('--')) {
      flags[arg.slice(2)] = true
      continue
    }
    positionals.push(arg)
  }
  return {
    command: positionals[0] ?? 'help',
    positionals: positionals.slice(1),
    flags,
    json,
    dataDir
  }
}

function asJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

function printLayout(layout: LayoutProfile): void {
  console.log(`${layout.name}`)
  console.log(`  ID: ${layout.id}`)
  console.log(`  图标: ${layout.icons.length}`)
  console.log(`  显示器: ${layout.snapshot.monitors.length}`)
  console.log(`  拓扑: ${layout.topology.hash} (${layout.topology.class})`)
  console.log(`  自动切换: ${layout.autoSwitch ? '是' : '否'}`)
}

function printPlan(plan: ApplyPlan): void {
  console.log(`布局: ${plan.layoutName}`)
  console.log(`拓扑匹配: ${plan.topologyMatch}`)
  console.log(`将移动: ${plan.moves.length}`)
  console.log(`缺失: ${plan.missing.length}`)
  console.log(`已就位: ${plan.unchanged}`)
  console.log(`目标: ${plan.targetMonitorSummary}`)
  for (const warning of plan.warnings) console.log(`警告: ${warning}`)
}

function printResult(result: ApplyResult): void {
  console.log(`已移动: ${result.applied}`)
  console.log(`跳过: ${result.skipped}`)
  console.log(`失败: ${result.failed}`)
  console.log(`保存视图: ${result.saveViewState ? '是' : '否'}`)
  console.log(`撤销 ID: ${result.undoId || '—'}`)
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2))
  if (parsed.command === 'help' || parsed.command === '--help') {
    console.log(HELP)
    return
  }
  if (parsed.command === '--version' || parsed.command === 'version') {
    console.log('zhuoxu 0.1.0')
    return
  }
  if (parsed.command === 'mcp') {
    console.error('MCP server 将在 M4 实现。当前版本请使用 CLI 或 GUI。')
    return
  }

  const helperPath = resolveWin32HelperPath()
  const backend: DesktopBackend =
    helperPath && existsSync(helperPath) ? new Win32Backend(helperPath) : new MockDesktopBackend()
  const core = await createCore({
    dataDir: parsed.dataDir,
    backend
  })

  try {
    switch (parsed.command) {
      case 'status': {
        const status = await core.service.status()
        if (parsed.json) {
          console.log(asJson({ ok: true, data: status }))
        } else {
          console.log(`后端: ${status.backend}`)
          console.log(`版本: ${status.appVersion}`)
          console.log(`图标: ${status.snapshot?.items.length ?? 0}`)
          console.log(`显示器: ${status.topology?.monitorCount ?? 0}`)
          console.log(`自动切换: ${status.autoSwitch ? '开' : '关'}`)
          if (status.lastError) console.log(`错误: ${status.lastError}`)
        }
        break
      }
      case 'list': {
        const layouts = await core.service.list()
        if (parsed.json) {
          console.log(asJson({ ok: true, data: layouts }))
        } else if (layouts.length === 0) {
          console.log('还没有布局。运行 zhuoxu capture <名称> 抓取当前布局。')
        } else {
          for (const layout of layouts) {
            console.log(`${layout.name}\t${layout.icons.length} 图标\t${layout.topology.class}\t${layout.updatedAt}`)
          }
        }
        break
      }
      case 'capture': {
        const name = parsed.positionals[0]
        if (!name) throw new AppError('VALIDATION_ERROR', '请提供布局名称')
        const layout = await core.service.capture({
          name,
          description: typeof parsed.flags.description === 'string' ? parsed.flags.description : '',
          autoSwitch: parsed.flags['auto-switch'] === true
        })
        if (parsed.json) console.log(asJson({ ok: true, data: layout }))
        else printLayout(layout)
        break
      }
      case 'apply': {
        const name = parsed.positionals[0]
        if (!name) throw new AppError('VALIDATION_ERROR', '请提供布局名称或 ID')
        const dryRun = parsed.flags['dry-run'] === true
        if (!dryRun && parsed.flags.yes !== true) {
          const plan = await core.service.plan(name)
          if (parsed.json) {
            console.log(asJson({ ok: true, data: { dryRun: true, plan } }))
          } else {
            printPlan(plan)
            console.log('未执行。确认后加 --yes。')
          }
          break
        }
        const options: ApplyOptions = { dryRun }
        const result = await core.service.apply(name, options)
        if (parsed.json) {
          console.log(asJson({ ok: true, data: result }))
        } else if ('moves' in result) {
          printPlan(result)
        } else {
          printResult(result)
          printPlan(result.plan)
        }
        break
      }
      case 'undo': {
        if (parsed.flags.yes !== true) {
          console.log('撤销会移动桌面图标。确认后运行 zhuoxu undo --yes。')
          break
        }
        const result = await core.service.undo()
        if (parsed.json) console.log(asJson({ ok: true, data: result }))
        else printResult(result)
        break
      }
      case 'legacy-import': {
        const layout = await core.service.captureLegacy()
        if (parsed.json) console.log(asJson({ ok: true, data: layout }))
        else if (layout) printLayout(layout)
        else console.log('没有找到旧版布局。')
        break
      }
      default:
        console.log(HELP)
    }
  } finally {
    await core.backend.dispose()
  }
}

main().catch((error) => {
  if (error instanceof AppError) {
    console.error(`[${error.code}] ${error.message}${error.hint ? `：${error.hint}` : ''}`)
  } else {
    console.error(error instanceof Error ? error.message : String(error))
  }
  console.error(asJson({ ok: false, error: toApiError(error) }))
  process.exitCode = 1
})
