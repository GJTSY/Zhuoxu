import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCore, type AppCore } from '../../src/core'
import { MockDesktopBackend } from '../../src/core/platform/MockDesktopBackend'
import { createLayoutFromSnapshot } from '../../src/core/services/LayoutFactory'

let tempDir = ''
let core: AppCore

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-history-'))
  core = await createCore({
    dataDir: tempDir,
    backend: new MockDesktopBackend({ iconCount: 4 })
  })
})

afterEach(async () => {
  await core.backend.dispose()
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('HistoryService and undo', () => {
  it('lists summaries and restores a selected snapshot', async () => {
    const before = await core.backend.getState()
    const shifted = {
      ...before,
      items: before.items.map((item) => ({
        ...item,
        x: item.x + 75,
        screenX: item.screenX + 75
      }))
    }
    const layout = createLayoutFromSnapshot(shifted, { name: '历史测试布局' })
    await core.layouts.create(layout)

    const applied = await core.service.apply(layout.id)
    expect('applied' in applied ? applied.applied : 0).toBeGreaterThan(0)

    const summaries = await core.history.summaries()
    expect(summaries).toHaveLength(1)
    expect(summaries[0].source).toBe('manual')
    expect(summaries[0].iconCount).toBe(before.items.length)
    expect(summaries[0].monitorCount).toBe(before.monitors.length)

    const restored = await core.service.undo(summaries[0].id)
    expect(restored.applied).toBeGreaterThan(0)

    const after = await core.backend.getState()
    expect(after.items.map((item) => item.x)).toEqual(before.items.map((item) => item.x))
    expect(after.items.map((item) => item.y)).toEqual(before.items.map((item) => item.y))

    const afterSummaries = await core.history.summaries()
    expect(afterSummaries.some((entry) => entry.source === 'undo')).toBe(true)
  })
})
