import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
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
const configuration = valueOf('--configuration', 'Release')
const skipBuild = argv.includes('--skip-build')
const noLaunch = argv.includes('--no-launch')
const force = argv.includes('--force')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'

async function run(command, args, options = {}) {
  console.log(`[install] ${command} ${args.join(' ')}`)
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
      shell: process.platform === 'win32',
      ...options
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0 || options.allowFailure) resolvePromise()
      else reject(new Error(`${command} exited with code ${code}`))
    })
  })
}

async function stopInstalledApp() {
  if (process.platform !== 'win32') return
  await run('taskkill', ['/IM', 'Zhuoxu.exe', '/F'], { allowFailure: true }).catch(() => undefined)
}

async function main() {
  if (!isAbsolute(target)) throw new Error('--target must be an absolute path')

  if (!skipBuild) {
    await run(npm, ['run', 'build'])
    await run(npm, ['run', 'build:win32'])
    await run(npm, ['run', 'build:cli'])
  }

  console.log(`[install] configuration: ${configuration}`)
  await run(npx, ['electron-builder', '--dir'])

  const source = join(root, 'release', 'win-unpacked')
  const sourceExe = join(source, 'Zhuoxu.exe')
  if (!existsSync(sourceExe)) {
    throw new Error(`electron-builder 没有生成 ${sourceExe}`)
  }

  const marker = join(target, 'zhuoxu-install.json')
  if (existsSync(target)) {
    const entries = await fs.readdir(target)
    if (entries.length > 0 && !existsSync(marker) && !force) {
      throw new Error(
        `目标目录非空且不是桌序安装目录：${target}\n` +
          '如果确认覆盖，请加 --force；用户数据在 %APPDATA%\\Zhuoxu，不受影响。'
      )
    }
  }

  await stopInstalledApp()
  await fs.mkdir(target, { recursive: true })

  if (existsSync(marker) || force) {
    for (const entry of await fs.readdir(target)) {
      await fs.rm(join(target, entry), { recursive: true, force: true })
    }
  }

  const entries = await fs.readdir(source)
  for (const entry of entries) {
    await fs.cp(join(source, entry), join(target, entry), { recursive: true, force: true })
  }

  const required = [
    'Zhuoxu.exe',
    join('resources', 'win32', 'Zhuoxu.Win32.exe'),
    join('resources', 'cli', 'index.cjs'),
    join('resources', 'icon.png')
  ]
  for (const relative of required) {
    const stat = await fs.stat(join(target, relative)).catch(() => null)
    if (!stat || stat.size === 0) {
      throw new Error(`安装缺少文件：${join(target, relative)}`)
    }
  }

  await fs.writeFile(
    marker,
    `${JSON.stringify(
      {
        app: 'zhuoxu',
        version: '0.1.0',
        installedAt: new Date().toISOString(),
        source
      },
      null,
      2
    )}\n`,
    'utf8'
  )

  console.log(`[install] installed to ${target}`)
  if (!noLaunch) {
    const child = spawn(join(target, 'Zhuoxu.exe'), [], {
      cwd: target,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.unref()
    console.log(`[install] launched ${join(target, 'Zhuoxu.exe')}`)
  }
}

main().catch((error) => {
  console.error(`[install] failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
