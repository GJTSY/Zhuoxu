import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importLegacyProfile } from '../../src/core/platform/legacyImport'

let tempDir = ''

afterEach(async () => {
  if (tempDir) await fs.rm(tempDir, { recursive: true, force: true })
})

describe('legacyImport', () => {
  it('parses a DesktopIconLVM profile', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-legacy-'))
    const file = join(tempDir, 'external-only-lvm.txt')
    const nameA = Buffer.from('图标 A', 'utf8').toString('base64')
    const nameB = Buffer.from('图标 B', 'utf8').toString('base64')
    await writeFile(
      file,
      [
        'DesktopIconLVM v1',
        'device=\\\\.\\DISPLAY6',
        'rect=0,0,2560,1440',
        'count=2',
        `${nameA}\t100\t100\t0`,
        `${nameB}\t200\t100\t1`
      ].join('\n'),
      'utf8'
    )

    const result = await importLegacyProfile(file)
    expect(result.profile.icons).toHaveLength(2)
    expect(result.profile.icons[0]).toMatchObject({
      name: '图标 A',
      screenX: 100,
      screenY: 100,
      monitor: '\\\\.\\DISPLAY6',
      localX: 100,
      localY: 100
    })
    expect(result.profile.topology.monitorCount).toBe(1)
    expect(result.profile.topology.primaryDevice).toBe('\\\\.\\DISPLAY6')
  })

  it('throws a friendly error when the file is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'zhuoxu-missing-'))
    try {
      await expect(importLegacyProfile(join(dir, 'missing.txt'))).rejects.toMatchObject({
        code: 'NOT_FOUND'
      })
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})
