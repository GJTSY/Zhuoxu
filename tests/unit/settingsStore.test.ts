import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCorePaths } from '../../src/core/paths'
import { SettingsStore } from '../../src/core/storage/SettingsStore'

let tempDir = ''
let paths: ReturnType<typeof createCorePaths>

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-settings-'))
  paths = createCorePaths(tempDir)
})

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('SettingsStore', () => {
  it('persists defaults and a stable API token on first load', async () => {
    const store = new SettingsStore(paths)
    const first = await store.load()
    expect(first.apiToken.length).toBeGreaterThan(20)

    const raw = JSON.parse(await fs.readFile(paths.settingsFile, 'utf8'))
    expect(raw.schemaVersion).toBe(1)
    expect(raw.settings.apiToken).toBe(first.apiToken)

    const second = await new SettingsStore(paths).load()
    expect(second.apiToken).toBe(first.apiToken)
  })

  it('persists updates', async () => {
    const store = new SettingsStore(paths)
    await store.load()
    await store.update({ autoSwitch: true, backupCount: 33 })

    const reloaded = await new SettingsStore(paths).load()
    expect(reloaded.autoSwitch).toBe(true)
    expect(reloaded.backupCount).toBe(33)
  })
})
