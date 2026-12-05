import { build } from 'tsup'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'resources', 'cli')

await build({
  cwd: root,
  entry: ['src/cli/index.ts'],
  outDir,
  format: ['cjs'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  splitting: false,
  sourcemap: false,
  clean: true,
  outExtension: () => ({ js: '.cjs' }),
  noExternal: [/.*/],
  silent: false
})

await fs.writeFile(
  join(outDir, '.gitkeep'),
  'This directory receives the bundled CLI (`index.cjs`).\n\nRun `npm run build:cli` to generate it.\nThe bundle is a local build artifact and is ignored by Git.\n',
  'utf8'
)

console.log(`[build:cli] ${join(outDir, 'index.cjs')}`)
