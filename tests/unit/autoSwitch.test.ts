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
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-auto-'))
  core = await createCore({
    dataDir: tempDir,
    backend: new MockDesktopBackend({ iconCount: 4 })
  })
})

afterEach(async () => {
  await core.backend.dispose()
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('AutoSwitchService', () => {
  it('does nothing when auto switch is disabled', async () => {
    await core.settings.update({ autoSwitch: false })
    const outcome = await core.autoSwitch.runOnce()
    expect(outcome.reason).toBe('disabled')
    expect(outcome.applied).toBe(false)
  })

  it('skips when the current layout is already in place', async () => {
    const layout = await core.service.capture({ name: '当前布局', autoSwitch: true })
    await core.settings.update({ autoSwitch: true })
    const outcome = await core.autoSwitch.runOnce()
    expect(outcome.reason).toBe('already-matching')
    expect(outcome.layout?.id).toBe(layout.id)
    expect(outcome.applied).toBe(false)
  })

  it('applies a matching layout when positions differ', async () => {
    const snapshot = await core.backend.getState()
    const shifted = {
      ...snapshot,
      items: snapshot.items.map((item) => ({
        ...item,
        x: item.x + 75,
        screenX: item.screenX + 75
      }))
    }
    const layout = createLayoutFromSnapshot(shifted, { name: '偏移布局', autoSwitch: true })
    await core.layouts.create(layout)
    await core.settings.update({ autoSwitch: true })

    const outcome = await core.autoSwitch.runOnce()
    expect(outcome.reason).toBe('applied')
    expect(outcome.applied).toBe(true)
    expect(outcome.result?.applied).toBeGreaterThan(0)

    const after = await core.backend.getState()
    expect(after.items[0].x).toBe(shifted.items[0].x)
    expect(after.items[0].y).toBe(shifted.items[0].y)
  })

  it('can force startup repair even when global auto switch is off', async () => {
    const snapshot = await core.backend.getState()
    const shifted = {
      ...snapshot,
      items: snapshot.items.map((item) => ({
        ...item,
        x: item.x + 75,
        screenX: item.screenX + 75
      }))
    }
    await core.layouts.create(
      createLayoutFromSnapshot(shifted, { name: '启动修复布局', autoSwitch: true })
    )
    await core.settings.update({ autoSwitch: false, startupRepair: true })

    const outcome = await core.autoSwitch.runOnce({ force: true })
    expect(outcome.reason).toBe('applied')
    expect(outcome.applied).toBe(true)
  })
})
