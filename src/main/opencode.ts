import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, win32 } from 'node:path'
import { applyEdits, modify, parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { MCP_SERVER_NAME } from '../shared/constants'
import { atomicWriteFile, ensureDir } from '../core/fs/atomic'

export interface InstallOpenCodeOptions {
  appExe: string
  resourcesDir: string
  appDataDir: string
}

export interface InstallOpenCodeResult {
  path: string
  shimPath: string
  configPath: string
  snippet: string
}

export function getCliShimPath(): string {
  const appData = process.env.APPDATA ?? ''
  return join(appData, 'Zhuoxu', 'cli', 'zhuoxu.cmd')
}

export function buildMcpSnippetFor(shimPath: string): string {
  return JSON.stringify(
    {
      mcp: {
        servers: {
          [MCP_SERVER_NAME]: {
            type: 'local',
            command: [shimPath, 'mcp'],
            codemode: false
          }
        }
      }
    },
    null,
    2
  )
}

export function buildMcpSnippet(): string {
  return buildMcpSnippetFor(getCliShimPath())
}

function openCodeConfigCandidates(): string[] {
  const configDir = join(homedir(), '.config', 'opencode')
  return [join(configDir, 'opencode.jsonc'), join(configDir, 'opencode.json')]
}

function findOpenCodeConfig(): string {
  for (const candidate of openCodeConfigCandidates()) {
    if (existsSync(candidate)) return candidate
  }
  return openCodeConfigCandidates()[0]
}

async function writeShim(options: InstallOpenCodeOptions): Promise<string> {
  const shimPath = join(options.appDataDir, 'cli', 'zhuoxu.cmd')
  const appExe = win32.normalize(options.appExe)
  const resourcesDir = win32.normalize(options.resourcesDir)
  const cliPath = win32.normalize(join(resourcesDir, 'cli', 'index.cjs'))
  const shim = [
    '@echo off',
    'setlocal',
    `set "ZHUOXU_RESOURCES=${resourcesDir}"`,
    'set "ELECTRON_RUN_AS_NODE=1"',
    `"${appExe}" "${cliPath}" %*`,
    ''
  ].join('\r\n')
  await ensureDir(dirname(shimPath))
  await atomicWriteFile(shimPath, shim)
  return shimPath
}

async function readConfig(configPath: string): Promise<string> {
  try {
    return await fs.readFile(configPath, 'utf8')
  } catch {
    return '{\n  "$schema": "https://opencode.ai/config.json"\n}\n'
  }
}

async function mergeMcpConfig(
  configPath: string,
  original: string,
  shimPath: string,
  appDataDir: string
): Promise<void> {
  const server = {
    type: 'local',
    command: [shimPath, 'mcp'],
    codemode: false
  }
  const edits = modify(original, ['mcp', 'servers', MCP_SERVER_NAME], server, {
    formattingOptions: { insertSpaces: true, tabSize: 2 }
  })
  const next = applyEdits(original, edits)
  const errors: ParseError[] = []
  parseJsonc(next, errors, { allowTrailingComma: true })
  if (errors.length > 0) {
    throw new Error('OpenCode 配置解析失败，未写入')
  }

  const backupDir = join(appDataDir, 'backups', 'opencode')
  await ensureDir(backupDir)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  await fs.writeFile(join(backupDir, `${basename(configPath)}.${stamp}.bak`), original, 'utf8')
  await ensureDir(dirname(configPath))
  await atomicWriteFile(configPath, next)
}

export async function installOpenCode(
  options: InstallOpenCodeOptions
): Promise<InstallOpenCodeResult> {
  const shimPath = await writeShim(options)
  const configPath = findOpenCodeConfig()
  const original = await readConfig(configPath)
  await mergeMcpConfig(configPath, original, shimPath, options.appDataDir)
  return {
    path: shimPath,
    shimPath,
    configPath,
    snippet: buildMcpSnippetFor(shimPath)
  }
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
