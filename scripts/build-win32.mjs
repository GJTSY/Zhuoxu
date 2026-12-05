import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const configuration = process.argv.includes('--configuration')
  ? process.argv[process.argv.indexOf('--configuration') + 1]
  : 'Release'

if (process.platform !== 'win32') {
  console.error('Zhuoxu.Win32 can only be built on Windows.')
  process.exit(1)
}

const outputDir = join(root, 'resources', 'win32')
const project = join(root, 'native', 'Zhuoxu.Win32', 'Zhuoxu.Win32.csproj')

await fs.mkdir(outputDir, { recursive: true })
for (const entry of await fs.readdir(outputDir)) {
  if (entry === '.gitkeep') continue
  await fs.rm(join(outputDir, entry), { recursive: true, force: true })
}

const args = [
  'publish',
  project,
  '-c',
  configuration,
  '-r',
  'win-x64',
  '--self-contained',
  'true',
  '/p:PublishSingleFile=true',
  '/p:DebugType=None',
  '/p:DebugSymbols=false',
  '-o',
  outputDir
]

console.log(`[build:win32] dotnet ${args.join(' ')}`)
const child = spawn('dotnet', args, { cwd: root, stdio: 'inherit', windowsHide: true })
const code = await new Promise((resolve) => {
  child.on('exit', (exitCode) => resolve(exitCode ?? 1))
  child.on('error', (error) => {
    console.error(`[build:win32] ${error.message}`)
    resolve(1)
  })
})

if (code !== 0) {
  console.error('[build:win32] failed')
  process.exit(code)
}

const exe = join(outputDir, 'Zhuoxu.Win32.exe')
const stat = await fs.stat(exe).catch(() => null)
if (!stat) {
  console.error(`[build:win32] expected ${exe} but it was not produced`)
  process.exit(1)
}
console.log(`[build:win32] ${exe} (${Math.round(stat.size / 1024 / 1024)} MB)`)
