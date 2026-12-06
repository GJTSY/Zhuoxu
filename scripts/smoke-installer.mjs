import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)

function valueOf(name, fallback) {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
      ...options
    })
    child.on('error', reject)
    child.on('exit', (code) => resolvePromise(code ?? 1))
  })
}

async function waitFor(predicate, attempts = 40, interval = 250) {
  for (let i = 0; i < attempts; i += 1) {
    if (await predicate()) return true
    await sleep(interval)
  }
  return false
}

async function isAppRunning() {
  return new Promise((resolvePromise) => {
    const child = spawn('tasklist', ['/FI', 'IMAGENAME eq Zhuoxu.exe', '/NH'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.on('error', () => resolvePromise(false))
    child.on('exit', () => resolvePromise(output.toLowerCase().includes('zhuoxu.exe')))
  })
}

function registryHasInstall(key) {
  return new Promise((resolvePromise) => {
    const child = spawn('reg', ['query', key, '/s', '/f', 'Zhuoxu', '/d'], {
      stdio: 'ignore',
      windowsHide: true
    })
    child.on('error', () => resolvePromise(false))
    child.on('exit', (code) => resolvePromise(code === 0))
  })
}

async function hasExistingInstall() {
  for (const key of [
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  ]) {
    if (await registryHasInstall(key)) return true
  }
  return false
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(join(root, 'package.json'), 'utf8'))
  const installer = resolve(
    valueOf('--installer', join(root, 'release', `Zhuoxu-${pkg.version}-x64.exe`))
  )
  const target = resolve(valueOf('--target', join(tmpdir(), 'zhuoxu-installer-smoke')))
  const port = Number(valueOf('--port', '9226'))
  const tempRoot = resolve(tmpdir()).toLowerCase() + sep

  if (!installer.toLowerCase().endsWith('.exe') || !existsSync(installer)) {
    throw new Error(`安装包不存在：${installer}`)
  }
  if (!target.toLowerCase().startsWith(tempRoot)) {
    throw new Error(`冒烟安装目录必须在临时目录下：${target}`)
  }
  if (await isAppRunning()) {
    throw new Error('检测到 Zhuoxu.exe 正在运行；请先退出应用再运行安装包冒烟')
  }
  if (await hasExistingInstall()) {
    throw new Error(
      '检测到已安装的桌序。NSIS 会把同 appId 的安装视为升级并先卸载旧版本；' +
        '请先卸载现有安装，或在干净的测试机上运行。'
    )
  }

  await fs.rm(target, { recursive: true, force: true })

  const settingsPath = join(
    process.env.APPDATA ?? join(tmpdir(), 'AppData', 'Roaming'),
    'Zhuoxu',
    'settings.json'
  )
  const settingsBefore = existsSync(settingsPath)

  console.log(`[installer-smoke] install ${installer} -> ${target}`)
  const installCode = await run(installer, ['/S', `/D=${target}`])
  if (installCode !== 0) throw new Error(`安装器退出码 ${installCode}`)

  const exe = join(target, 'Zhuoxu.exe')
  const ready = await waitFor(() => existsSync(exe))
  if (!ready) throw new Error(`安装后缺少 ${exe}`)

  for (const relative of [
    'Uninstall Zhuoxu.exe',
    join('resources', 'win32', 'Zhuoxu.Win32.exe'),
    join('resources', 'cli', 'index.cjs'),
    join('resources', 'icon.png')
  ]) {
    if (!existsSync(join(target, relative))) {
      throw new Error(`安装目录缺少文件：${join(target, relative)}`)
    }
  }

  console.log('[installer-smoke] launch + CDP check')
  const smokeCode = await run(process.execPath, [
    join(root, 'scripts', 'smoke-installed.mjs'),
    '--target',
    target,
    '--port',
    String(port)
  ])
  if (smokeCode !== 0) throw new Error(`安装后启动冒烟失败，退出码 ${smokeCode}`)

  console.log('[installer-smoke] uninstall')
  const uninstaller = join(target, 'Uninstall Zhuoxu.exe')
  const uninstallCode = await run(uninstaller, ['/S', '/currentuser'])
  if (uninstallCode !== 0) throw new Error(`卸载器退出码 ${uninstallCode}`)

  const removed = await waitFor(() => !existsSync(exe), 60)
  if (!removed) throw new Error('卸载后仍存在 Zhuoxu.exe')

  const settingsAfter = existsSync(settingsPath)
  if (settingsBefore && !settingsAfter) {
    throw new Error('卸载不应删除 %APPDATA%\\Zhuoxu\\settings.json')
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        installer,
        target,
        port,
        installedFiles: true,
        launch: true,
        uninstalled: true,
        userDataPreserved: settingsBefore === settingsAfter
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(`[installer-smoke] failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
