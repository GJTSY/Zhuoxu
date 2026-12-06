import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MockDesktopBackend } from '../../src/core/platform/MockDesktopBackend'
import { createCorePaths, type CorePaths } from '../../src/core/paths'
import { SnakeService } from '../../src/core/snake/SnakeService'
import { pathExists } from '../../src/core/fs/atomic'

let tempDir = ''
let paths: CorePaths
let backend: MockDesktopBackend

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-snake-'))
  paths = createCorePaths(tempDir)
  backend = new MockDesktopBackend({ iconCount: 20 })
})

afterEach(async () => {
  await backend.dispose()
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('SnakeService', () => {
  it('moves a snake and restores every touched icon on stop', async () => {
    const before = await backend.getState()
    const service = new SnakeService(paths, backend)
    const started = await service.start({ mode: 'classic', length: 8, speed: 'normal' })
    expect(started.state.phase).toBe('running')
    expect(started.state.length).toBe(8)
    expect(await pathExists(paths.snakeSessionFile)).toBe(true)

    const ticked = await service.tick()
    expect(ticked.phase).toBe('running')
    expect(ticked.head).not.toEqual(started.state.head)

    const idle = await service.stop()
    expect(idle.phase).toBe('idle')
    expect(await pathExists(paths.snakeSessionFile)).toBe(false)

    const after = await backend.getState()
    expect(after.items.map((item) => [item.index, item.screenX, item.screenY])).toEqual(
      before.items.map((item) => [item.index, item.screenX, item.screenY])
    )
  })

  it('runs and restores a full-length snake', async () => {
    const before = await backend.getState()
    const service = new SnakeService(paths, backend)
    const started = await service.start({ mode: 'full', length: 8, speed: 'relaxed' })
    expect(started.state.phase).toBe('running')
    expect(started.state.length).toBe(20)
    expect(started.state.maxLength).toBe(20)
    await service.tick()
    await service.stop()
    const after = await backend.getState()
    expect(after.items.map((item) => [item.index, item.screenX, item.screenY])).toEqual(
      before.items.map((item) => [item.index, item.screenX, item.screenY])
    )
  })

  it('recovers an unfinished session after a simulated crash', async () => {
    const before = await backend.getState()
    const service = new SnakeService(paths, backend)
    await service.start({ mode: 'classic', length: 8, speed: 'normal' })
    await service.tick()

    const recovered = new SnakeService(paths, backend)
    const result = await recovered.recover()
    expect(result?.restored).toBeGreaterThanOrEqual(8)
    expect(await pathExists(paths.snakeSessionFile)).toBe(false)

    const after = await backend.getState()
    expect(after.items.map((item) => [item.index, item.screenX, item.screenY])).toEqual(
      before.items.map((item) => [item.index, item.screenX, item.screenY])
    )
  })
})
