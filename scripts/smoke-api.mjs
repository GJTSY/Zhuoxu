import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
function valueOf(name, fallback) {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

const target = resolve(
  valueOf('--target', process.env.ZHUOXU_INSTALL_DIR || join(homedir(), 'Zhuoxu'))
)
const settingsPath = join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Zhuoxu', 'settings.json')

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

async function readSettings() {
  const raw = await fs.readFile(settingsPath, 'utf8')
  const parsed = JSON.parse(raw)
  return parsed.settings
}

async function waitForHealth(base, attempts = 40) {
  let lastError = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(`${base}/health`)
      if (response.ok) return
    } catch (error) {
      lastError = error
    }
    await sleep(500)
  }
  throw new Error(`API health not ready: ${base}${lastError ? ` (${lastError.message})` : ''}`)
}

async function killTree(pid) {
  if (!pid) return
  await new Promise((resolvePromise) => {
    const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    child.on('exit', resolvePromise)
    child.on('error', resolvePromise)
  })
}

async function main() {
  if (!existsSync(join(target, 'Zhuoxu.exe'))) {
    throw new Error(`Installed app missing: ${join(target, 'Zhuoxu.exe')}`)
  }
  const settings = await readSettings()
  if (!settings.apiEnabled) {
    throw new Error('API 未开启；请先在设置中开启 API')
  }
  const token = settings.apiToken
  if (!token) throw new Error('settings.apiToken 为空')

  const child = spawn(join(target, 'Zhuoxu.exe'), [], {
    cwd: target,
    stdio: 'ignore',
    windowsHide: false
  })

  try {
    let base = null
    for (let port = Number(settings.apiPort); port < Number(settings.apiPort) + 10; port += 1) {
      const candidate = `http://127.0.0.1:${port}`
      try {
        await waitForHealth(candidate, 10)
        base = candidate
        break
      } catch {
        // try next port
      }
    }
    if (!base) throw new Error('找不到 API 端口')

    const health = await fetch(`${base}/health`)
    const unauthorized = await fetch(`${base}/api/v1/status`)
    const status = await fetch(`${base}/api/v1/status`, {
      headers: { authorization: `Bearer ${token}` }
    })
    const layouts = await fetch(`${base}/api/v1/layouts`, {
      headers: { authorization: `Bearer ${token}` }
    })
    const openapi = await fetch(`${base}/openapi.json`)

    const statusBody = await status.json()
    const layoutsBody = await layouts.json()
    const checks = {
      health: health.status === 200,
      unauthorized: unauthorized.status === 401,
      status: status.status === 200 && statusBody.ok === true,
      backend: statusBody.data?.backend === 'win32',
      items: (statusBody.data?.snapshot?.items?.length ?? 0) > 0,
      layouts: layouts.status === 200 && Array.isArray(layoutsBody.data),
      openapi: openapi.status === 200
    }
    const ok = Object.values(checks).every(Boolean)
    console.log(
      JSON.stringify(
        {
          ok,
          target,
          base,
          checks,
          status: {
            backend: statusBody.data?.backend,
            items: statusBody.data?.snapshot?.items?.length,
            layouts: statusBody.data?.layouts
          }
        },
        null,
        2
      )
    )
    if (!ok) process.exitCode = 1
  } finally {
    await killTree(child.pid)
  }
}

main().catch((error) => {
  console.error(`[api-smoke] failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
