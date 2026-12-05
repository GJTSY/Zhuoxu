import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LayoutStore } from '../../src/core/storage/LayoutStore'
import { createCorePaths } from '../../src/core/paths'
import { MockDesktopBackend } from '../../src/core/platform/MockDesktopBackend'
import { createLayoutFromSnapshot } from '../../src/core/services/LayoutFactory'

let tempDir = ''
let store: LayoutStore

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-store-'))
  store = new LayoutStore(createCorePaths(tempDir))
  await store.list()
})

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true })
})

async function sampleLayout(name: string) {
  const backend = new MockDesktopBackend({ iconCount: 4 })
  const snapshot = await backend.getState()
  return createLayoutFromSnapshot(snapshot, { name })
}

describe('LayoutStore', () => {
  it('creates, lists and reads layouts by name', async () => {
    const layout = await sampleLayout('扩展布局')
    const created = await store.create(layout)
    const list = await store.list()
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(created.id)
    const byName = await store.get('扩展布局')
    expect(byName.id).toBe(created.id)
  })

  it('rejects duplicate names case-insensitively', async () => {
    await store.create(await sampleLayout('Layout'))
    await expect(store.create(await sampleLayout('layout'))).rejects.toMatchObject({
      code: 'CONFLICT'
    })
  })

  it('renames and removes a layout', async () => {
    const created = await store.create(await sampleLayout('旧名称'))
    const renamed = await store.update(created.id, { name: '新名称' })
    expect(renamed.name).toBe('新名称')
    await store.remove(created.id)
    expect(await store.list()).toHaveLength(0)
  })

  it('writes a layouts.json with schemaVersion', async () => {
    await store.create(await sampleLayout('持久化'))
    const raw = JSON.parse(await fs.readFile(join(tempDir, 'layouts.json'), 'utf8'))
    expect(raw.schemaVersion).toBe(1)
    expect(raw.layouts).toHaveLength(1)
  })
})
