import { describe, expect, it } from 'vitest'
import { MockDesktopBackend } from '../../src/core/platform/MockDesktopBackend'
import { planSnakeSetup } from '../../src/core/snake/playfield'

const config = { mode: 'classic' as const, length: 12, speed: 'normal' as const }

describe('snake playfield planning', () => {
  it('uses an empty monitor without parking', async () => {
    const backend = new MockDesktopBackend({ iconCount: 20 })
    const plan = planSnakeSetup(await backend.getState(), config)
    expect(plan.plan.ok).toBe(true)
    expect(plan.plan.parkingMode).toBe('none')
    expect(plan.plan.playfield?.device).toBe('\\\\.\\DISPLAY1')
    expect(plan.plan.playfield?.columns).toBeGreaterThan(20)
    expect(plan.plan.parkedCount).toBe(0)
    expect(plan.snakeIconIndices).toHaveLength(20)
    await backend.dispose()
  })

  it('parks icons in a same-monitor strip on a single screen', async () => {
    const backend = new MockDesktopBackend({ iconCount: 20, withInternalMonitor: false })
    const plan = planSnakeSetup(await backend.getState(), config)
    expect(plan.plan.ok).toBe(true)
    expect(plan.plan.parkingMode).toBe('same-monitor')
    expect(plan.plan.playfield?.columns).toBeGreaterThan(10)
    expect(plan.plan.parkedCount).toBe(8)
    expect(plan.parked).toHaveLength(8)
    await backend.dispose()
  })

  it('plans all icons as one long snake', async () => {
    const backend = new MockDesktopBackend({ iconCount: 20 })
    const plan = planSnakeSetup(await backend.getState(), {
      ...config,
      mode: 'full'
    })
    expect(plan.plan.ok).toBe(true)
    expect(plan.plan.parkingMode).toBe('none')
    expect(plan.snakeIconIndices).toHaveLength(20)
    expect(plan.plan.snakeLength).toBe(20)
    await backend.dispose()
  })

  it('parks playfield icons on another monitor when possible', async () => {
    const backend = new MockDesktopBackend({ iconCount: 20 })
    const snapshot = await backend.getState()
    const internal = snapshot.monitors.find((monitor) => !monitor.primary)!
    for (let index = 0; index < 5; index += 1) {
      const item = snapshot.items[index]
      item.monitor = internal.device
      item.screenX = internal.rect.left + 20 + (index % 5) * 113
      item.screenY = internal.rect.top + 2
      item.x = item.screenX - snapshot.viewRect.left
      item.y = item.screenY - snapshot.viewRect.top
    }
    const plan = planSnakeSetup(snapshot, { ...config, length: 4 })
    expect(plan.plan.ok).toBe(true)
    expect(plan.plan.parkingMode).toBe('other-monitor')
    expect(plan.plan.playfield?.device).toBe(internal.device)
    expect(plan.plan.parkedCount).toBe(5)
    expect(plan.parked).toHaveLength(5)
    await backend.dispose()
  })

  it('refuses to start when auto arrange is enabled', async () => {
    const backend = new MockDesktopBackend({ iconCount: 20 })
    const snapshot = await backend.getState()
    snapshot.flags.autoArrange = true
    const plan = planSnakeSetup(snapshot, config)
    expect(plan.plan.ok).toBe(false)
    expect(plan.plan.message).toContain('自动排列')
    await backend.dispose()
  })
})
