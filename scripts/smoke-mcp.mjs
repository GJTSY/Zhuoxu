import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const shimIndex = argv.indexOf('--shim')
const shim = shimIndex >= 0 ? argv[shimIndex + 1] : null
const cli = join(root, 'resources', 'cli', 'index.cjs')
if (!shim && !existsSync(cli)) {
  throw new Error(`CLI bundle missing: ${cli}; run npm run build:cli first`)
}
if (shim && !existsSync(shim)) {
  throw new Error(`MCP shim missing: ${shim}`)
}

const command = shim ?? process.execPath
const commandArgs = shim ? ['mcp'] : [cli, 'mcp']
const child = spawn(command, commandArgs, {
  cwd: root,
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
  shell: Boolean(shim) && process.platform === 'win32'
})

let buffer = ''
const responses = new Map()
let stderr = ''

child.stdout.setEncoding('utf8')
child.stdout.on('data', (chunk) => {
  buffer += chunk
  while (true) {
    const index = buffer.indexOf('\n')
    if (index < 0) break
    const line = buffer.slice(0, index).trim()
    buffer = buffer.slice(index + 1)
    if (!line) continue
    try {
      const message = JSON.parse(line)
      if (typeof message.id === 'number') responses.set(message.id, message)
    } catch {
      // ignore malformed line; stderr captures server logs
    }
  }
})
child.stderr.setEncoding('utf8')
child.stderr.on('data', (chunk) => {
  stderr += chunk
})

function send(message) {
  child.stdin.write(`${JSON.stringify(message)}\n`)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(id, timeoutMs = 20_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (responses.has(id)) return responses.get(id)
    await sleep(50)
  }
  throw new Error(`Timed out waiting for MCP response ${id}`)
}

async function killTree(pid) {
  if (!pid) return
  if (process.platform !== 'win32') {
    try {
      child.kill()
    } catch {
      // ignore
    }
    return
  }
  await new Promise((resolve) => {
    const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    killer.on('exit', resolve)
    killer.on('error', resolve)
  })
}

async function main() {
  send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'zhuoxu-smoke', version: '1.0.0' }
    }
  })
  const init = await waitFor(1)
  send({ jsonrpc: '2.0', method: 'notifications/initialized' })
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  const toolList = await waitFor(2)
  const tools = (toolList.result?.tools ?? []).map((tool) => tool.name)
  if (!tools.includes('zhuoxu_status') || !tools.includes('zhuoxu_apply_layout')) {
    throw new Error(`Expected zhuoxu tools, got ${tools.join(', ')}`)
  }

  send({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'zhuoxu_status', arguments: {} }
  })
  const call = await waitFor(3)
  const text = call.result?.content?.[0]?.text
  if (!text) throw new Error('zhuoxu_status returned no text content')
  const status = JSON.parse(text)
  const ok = status.backend === 'win32' && status.iconCount > 0
  console.log(
    JSON.stringify(
      {
        ok,
        server: init.result?.serverInfo,
        tools,
        status: {
          backend: status.backend,
          iconCount: status.iconCount,
          layouts: status.layouts,
          helperVersion: status.helperVersion
        },
        stderr: stderr.trim().split(/\r?\n/).slice(-5)
      },
      null,
      2
    )
  )
  if (!ok) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(`[mcp-smoke] failed: ${error instanceof Error ? error.message : String(error)}`)
    if (stderr.trim()) console.error(stderr.trim())
    process.exitCode = 1
  })
  .finally(async () => {
    child.stdin.end()
    await killTree(child.pid)
  })
