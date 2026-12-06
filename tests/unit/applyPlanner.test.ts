import { describe, expect, it } from 'vitest'
import type { DesktopSnapshot, MonitorInfo, Rect } from '../../src/shared/types'
import { planApply } from '../../src/core/services/ApplyPlanner'
import { createLayoutFromSnapshot } from '../../src/core/services/LayoutFactory'
import { buildTopology } from '../../src/core/services/TopologyService'

function rect(left: number, top: number, width: number, height: number): Rect {
  return { left, top, right: left + width, bottom: top + height, width, height }
}

function monitor(device: string, left: number, top: number, width: number, height: number, primary: boolean): MonitorInfo {
  const bounds = rect(left, top, width, height)
  return {
    device,
    rect: bounds,
    workArea: bounds,
    primary,
    dpi: primary ? 96 : 144,
    scale: primary ? 1 : 1.5
  }
}

function snapshotA(): DesktopSnapshot {
  const external = monitor('\\\\.\\DISPLAY6', 0, 0, 1000, 800, true)
  return {
    capturedAt: new Date().toISOString(),
    viewRect: rect(0, 0, 1000, 800),
    virtualRect: rect(0, 0, 1000, 800),
    monitors: [external],
    items: [
      { index: 0, name: '图标 A', x: 100, y: 100, screenX: 100, screenY: 100, monitor: external.device },
      { index: 1, name: '图标 B', x: 200, y: 100, screenX: 200, screenY: 100, monitor: external.device }
    ],
    iconSize: 48,
    spacing: { x: 75, y: 98 },
    flags: { autoArrange: false, snapToGrid: true, raw: 0 }
  }
}

function snapshotB(): DesktopSnapshot {
  const internal = monitor('\\\\.\\DISPLAY1', -2560, 77, 2560, 1600, false)
  const external = monitor('\\\\.\\DISPLAY6', 0, 0, 2560, 1440, true)
  const view = rect(-2560, 0, 5120, 1677)
  return {
    capturedAt: new Date().toISOString(),
    viewRect: view,
    virtualRect: view,
    monitors: [internal, external],
    items: [
      { index: 0, name: '图标 A', x: 2660, y: 100, screenX: 100, screenY: 100, monitor: external.device },
      { index: 1, name: '图标 B', x: 2760, y: 100, screenX: 200, screenY: 100, monitor: external.device }
    ],
    iconSize: 48,
    spacing: { x: 75, y: 98 },
    flags: { autoArrange: false, snapToGrid: true, raw: 0 }
  }
}

describe('ApplyPlanner', () => {
  it('does nothing when the layout already matches exactly', () => {
    const snapshot = snapshotA()
    const layout = createLayoutFromSnapshot(snapshot, { name: '完全匹配' })
    const plan = planApply(layout, snapshot)
    expect(plan.topologyMatch).toBe('exact')
    expect(plan.moves).toHaveLength(0)
    expect(plan.unchanged).toBe(2)
    expect(plan.missing).toHaveLength(0)
  })

  it('maps by monitor device when the view origin changes', () => {
    const source = snapshotA()
    const layout = createLayoutFromSnapshot(source, { name: '单屏布局' })
    // Move the icons 50px to the right in monitor-local coordinates.
    layout.icons = layout.icons.map((icon) => ({
      ...icon,
      localX: icon.localX + 50,
      screenX: icon.screenX + 50
    }))
    const target = snapshotB()
    const plan = planApply(layout, target)
    // The layout only knows the external monitor; the target adds the internal
    // monitor, so this is a partial match and still maps by device.
    expect(plan.topologyMatch).toBe('partial')
    expect(plan.moves).toHaveLength(2)
    expect(plan.moves[0].to.x).toBe(2710)
    expect(plan.moves[1].to.x).toBe(2810)
    expect(plan.moves.every((move) => move.monitor === '\\\\.\\DISPLAY6')).toBe(true)
  })

  it('reports icons that no longer exist', () => {
    const source = snapshotA()
    const layout = createLayoutFromSnapshot(source, { name: '缺失图标' })
    const target = snapshotA()
    target.items = target.items.filter((item) => item.name !== '图标 B')
    const plan = planApply(layout, target)
    expect(plan.missing).toEqual([{ name: '图标 B', reason: 'not-on-desktop' }])
  })

  it('warns when auto arrange is enabled', () => {
    const source = snapshotA()
    const layout = createLayoutFromSnapshot(source, { name: '自动排列' })
    const target = snapshotA()
    target.flags.autoArrange = true
    const plan = planApply(layout, target)
    expect(plan.warnings.some((warning) => warning.includes('自动排列'))).toBe(true)
  })

  it('matches duplicate icon names in capture order', () => {
    const source = snapshotA()
    source.items.push({
      index: 2,
      name: '图标 A',
      x: 300,
      y: 100,
      screenX: 300,
      screenY: 100,
      monitor: source.monitors[0].device
    })
    const layout = createLayoutFromSnapshot(source, { name: '重名图标' })
    layout.icons = layout.icons.map((icon, index) => ({
      ...icon,
      screenX: index === 0 ? 50 : index === 2 ? 400 : icon.screenX
    }))

    const target = snapshotA()
    target.items.push({
      index: 2,
      name: '图标 A',
      x: 300,
      y: 100,
      screenX: 300,
      screenY: 100,
      monitor: target.monitors[0].device
    })

    const plan = planApply(layout, target)
    expect(plan.missing).toHaveLength(0)
    expect(plan.moves.map((move) => move.itemIndex).sort()).toEqual([0, 2])
    expect(plan.moves.find((move) => move.itemIndex === 0)?.to.x).toBe(50)
    expect(plan.moves.find((move) => move.itemIndex === 2)?.to.x).toBe(400)
  })
})

describe('TopologyService', () => {
  it('builds a stable hash regardless of monitor order', () => {
    const target = snapshotB()
    const reversed = { ...target, monitors: [...target.monitors].reverse() }
    expect(buildTopology(target).hash).toBe(buildTopology(reversed).hash)
  })

  it('classifies single and extended topologies', () => {
    expect(buildTopology(snapshotA()).class).toBe('single')
    expect(buildTopology(snapshotB()).class).toBe('extend')
  })
})
