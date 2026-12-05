import { randomUUID } from 'node:crypto'
import type { CaptureInput, DesktopSnapshot, LayoutIcon, LayoutProfile } from '../../shared/types'
import { buildTopology, monitorAt } from './TopologyService'

export function createLayoutFromSnapshot(
  snapshot: DesktopSnapshot,
  input: CaptureInput
): LayoutProfile {
  const topology = buildTopology(snapshot)
  const icons: LayoutIcon[] = snapshot.items.map((item) => {
    const monitor =
      snapshot.monitors.find((entry) => entry.device === item.monitor) ??
      monitorAt(snapshot.monitors, item.screenX, item.screenY)
    return {
      name: item.name,
      index: item.index,
      screenX: item.screenX,
      screenY: item.screenY,
      monitor: monitor?.device ?? item.monitor,
      localX: monitor ? item.screenX - monitor.rect.left : item.screenX,
      localY: monitor ? item.screenY - monitor.rect.top : item.screenY
    }
  })
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    id: randomUUID(),
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    createdAt: now,
    updatedAt: now,
    topology,
    snapshot: {
      viewRect: snapshot.viewRect,
      virtualRect: snapshot.virtualRect,
      monitors: snapshot.monitors,
      iconSize: snapshot.iconSize,
      spacing: snapshot.spacing,
      flags: snapshot.flags
    },
    icons,
    autoSwitch: input.autoSwitch ?? false
  }
}
