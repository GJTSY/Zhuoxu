import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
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
const port = Number(valueOf('--port', '9223'))
const keepOpen = argv.includes('--keep-open')

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

async function waitForJson(url, attempts = 30) {
  let lastError = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url)
      if (response.ok) return await response.json()
    } catch (error) {
      lastError = error
    }
    await sleep(500)
  }
  throw new Error(`CDP endpoint not ready: ${url}${lastError ? ` (${lastError.message})` : ''}`)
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
  const exe = join(target, 'Zhuoxu.exe')
  for (const relative of [
    'Zhuoxu.exe',
    join('resources', 'win32', 'Zhuoxu.Win32.exe'),
    join('resources', 'cli', 'index.cjs'),
    join('resources', 'icon.png')
  ]) {
    if (!existsSync(join(target, relative))) {
      throw new Error(`安装目录缺少文件：${join(target, relative)}`)
    }
  }

  const child = spawn(exe, [`--remote-debugging-port=${port}`], {
    cwd: target,
    stdio: 'ignore',
    windowsHide: false
  })

  try {
    const targets = await waitForJson(`http://127.0.0.1:${port}/json`)
    const page = targets.find((entry) => entry.type === 'page')
    if (!page) throw new Error('没有找到 Electron 页面 target')

    const socket = new WebSocket(page.webSocketDebuggerUrl)
    const pending = new Map()
    let nextId = 0
    const send = (method, params = {}) =>
      new Promise((resolvePromise, reject) => {
        const id = ++nextId
        pending.set(id, { resolve: resolvePromise, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })

    await new Promise((resolvePromise, reject) => {
      socket.addEventListener('open', resolvePromise, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      const waiter = pending.get(message.id)
      if (!waiter) return
      pending.delete(message.id)
      if (message.error) waiter.reject(new Error(message.error.message ?? 'CDP error'))
      else waiter.resolve(message.result)
    })

    await sleep(2000)
    const evaluation = await send('Runtime.evaluate', {
      expression: `(async () => {
        const status = await window.zhuoxu.getStatus();
        return {
          title: document.title,
          backend: status.backend,
          items: status.snapshot ? status.snapshot.items.length : 0,
          layouts: status.layouts,
          helper: status.helperVersion,
          hasWin32Label: document.body.innerText.includes('Win32 后端'),
          hasLayoutName: document.body.innerText.includes('扩展布局'),
          hasHistoryLabel: document.body.innerText.includes('撤销历史')
        };
      })()`,
      awaitPromise: true,
      returnByValue: true
    })

    const result = evaluation.result.value
    const screenshot = await send('Page.captureScreenshot', { format: 'png' })
    const screenshotPath = join(tmpdir(), 'zhuoxu-installed.png')
    await fs.writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'))

    const checks = {
      title: result.title === '桌序',
      backend: result.backend === 'win32',
      items: result.items > 0,
      layouts: result.layouts > 0,
      win32Label: result.hasWin32Label === true,
      layoutName: result.hasLayoutName === true,
      historyLabel: result.hasHistoryLabel === true
    }
    const ok = Object.values(checks).every(Boolean)

    console.log(
      JSON.stringify(
        {
          ok,
          target,
          exe,
          port,
          checks,
          status: {
            backend: result.backend,
            items: result.items,
            layouts: result.layouts,
            helper: result.helper
          },
          screenshot: screenshotPath
        },
        null,
        2
      )
    )

    if (!ok) process.exitCode = 1
  } finally {
    if (!keepOpen) {
      await killTree(child.pid)
    }
  }
}

main().catch(async (error) => {
  console.error(`[smoke] failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
