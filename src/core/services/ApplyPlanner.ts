import type {
  ApplyMissing,
  ApplyMove,
  ApplyOptions,
  ApplyPlan,
  DesktopSnapshot,
  LayoutIcon,
  LayoutProfile,
  MonitorInfo
} from '../../shared/types'
import { buildTopology, monitorLabel, sameDeviceSet } from './TopologyService'

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('zh-CN')
}

function topologyMatch(
  profile: LayoutProfile,
  current: DesktopSnapshot
): 'exact' | 'same-monitors' | 'partial' | 'none' {
  const currentTopology = buildTopology(current)
  if (profile.topology.hash === currentTopology.hash) return 'exact'
  if (sameDeviceSet(profile.topology, currentTopology)) return 'same-monitors'
  const currentDevices = new Set(current.monitors.map((monitor) => monitor.device))
  const overlap = profile.topology.monitors.filter((monitor) => currentDevices.has(monitor.device)).length
  if (overlap > 0) return 'partial'
  return 'none'
}

function findMonitor(
  current: DesktopSnapshot,
  icon: LayoutIcon
): MonitorInfo | null {
  return current.monitors.find((monitor) => monitor.device === icon.monitor) ?? null
}

function freePrimarySlot(
  primary: MonitorInfo,
  used: Set<string>,
  spacing: { x: number; y: number }
): { screenX: number; screenY: number } {
  const columns = Math.max(1, Math.floor((primary.rect.width - 26) / spacing.x))
  for (let index = 0; index < columns * 40; index += 1) {
    const col = index % columns
    const row = Math.floor(index / columns)
    const screenX = primary.rect.left + 13 + col * spacing.x
    const screenY = primary.rect.top + 2 + row * spacing.y
    const key = `${screenX},${screenY}`
    if (!used.has(key)) {
      used.add(key)
      return { screenX, screenY }
    }
  }
  return {
    screenX: primary.rect.left + 13,
    screenY: primary.rect.top + 2
  }
}

export function planApply(
  profile: LayoutProfile,
  current: DesktopSnapshot,
  options: ApplyOptions = {}
): ApplyPlan {
  const match = topologyMatch(profile, current)
  const byName = new Map<string, (typeof current.items)[number][]>()
  for (const item of current.items) {
    const key = normalizeName(item.name)
    const queue = byName.get(key)
    if (queue) queue.push(item)
    else byName.set(key, [item])
  }

  const moves: ApplyMove[] = []
  const missing: ApplyMissing[] = []
  const warnings: string[] = []
  const targets = new Map<string, number>()
  const usedFallbackSlots = new Set<string>()
  let unchanged = 0

  if (current.flags.autoArrange) {
    warnings.push('桌面“自动排列图标”已开启，应用后位置可能被 Windows 重新排列。')
  }
  if (current.flags.snapToGrid) {
    warnings.push('桌面“对齐到网格”已开启，位置可能被轻微吸附。')
  }
  if (match !== 'exact') {
    warnings.push('布局拓扑与当前显示器不一致，将按显示器设备映射图标位置。')
  }

  for (const icon of profile.icons) {
    const currentItem = byName.get(normalizeName(icon.name))?.shift()
    if (!currentItem) {
      missing.push({ name: icon.name, reason: 'not-on-desktop' })
      continue
    }

    const targetMonitor = findMonitor(current, icon)
    let targetScreenX: number
    let targetScreenY: number
    let targetDevice: string

    if (match === 'exact') {
      targetScreenX = icon.screenX
      targetScreenY = icon.screenY
      targetDevice = icon.monitor
    } else if (targetMonitor) {
      targetScreenX = targetMonitor.rect.left + icon.localX
      targetScreenY = targetMonitor.rect.top + icon.localY
      targetDevice = targetMonitor.device
    } else if (options.missingMonitorPolicy === 'primary') {
      const primary = current.monitors.find((monitor) => monitor.primary) ?? current.monitors[0]
      if (!primary) {
        missing.push({ name: icon.name, reason: 'monitor-missing' })
        continue
      }
      const slot = freePrimarySlot(primary, usedFallbackSlots, current.spacing)
      targetScreenX = slot.screenX
      targetScreenY = slot.screenY
      targetDevice = primary.device
      warnings.push(`显示器 ${icon.monitor} 不在当前拓扑中，${icon.name} 已放到主屏。`)
    } else {
      missing.push({ name: icon.name, reason: 'monitor-missing' })
      continue
    }

    const monitor = current.monitors.find((entry) => entry.device === targetDevice)
    if (
      !monitor ||
      targetScreenX < monitor.rect.left ||
      targetScreenX >= monitor.rect.right ||
      targetScreenY < monitor.rect.top ||
      targetScreenY >= monitor.rect.bottom
    ) {
      missing.push({ name: icon.name, reason: 'out-of-bounds' })
      continue
    }

    const targetX = targetScreenX - current.viewRect.left
    const targetY = targetScreenY - current.viewRect.top
    targets.set(targetDevice, (targets.get(targetDevice) ?? 0) + 1)

    if (Math.abs(currentItem.x - targetX) <= 1 && Math.abs(currentItem.y - targetY) <= 1) {
      unchanged += 1
      continue
    }

    moves.push({
      itemIndex: currentItem.index,
      name: currentItem.name,
      from: { x: currentItem.x, y: currentItem.y },
      to: { x: targetX, y: targetY },
      monitor: targetDevice,
      screenX: targetScreenX,
      screenY: targetScreenY
    })
  }

  if (current.flags.autoArrange) {
    warnings.push('建议先在桌面右键 → 查看中关闭“自动排列图标”。')
  }

  const summary = targets.size === 0
    ? '无需移动'
    : [...targets.entries()]
        .map(([device, count]) => `${monitorLabel(current.monitors, device)}：${count} 个`)
        .join('；')

  return {
    layoutId: profile.id,
    layoutName: profile.name,
    topologyMatch: match,
    targetMonitorSummary: summary,
    moves,
    missing,
    unchanged,
    warnings
  }
}
