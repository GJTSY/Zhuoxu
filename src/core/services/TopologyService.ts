import { createHash } from 'node:crypto'
import type {
  DesktopItem,
  DesktopSnapshot,
  MonitorInfo,
  Rect,
  TopologyClass,
  TopologySignature
} from '../../shared/types'

export function rectFrom(left: number, top: number, width: number, height: number): Rect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height
  }
}

export function rectContains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom
}

export function monitorAt(monitors: MonitorInfo[], x: number, y: number): MonitorInfo | null {
  return monitors.find((monitor) => rectContains(monitor.rect, x, y)) ?? null
}

function classify(monitors: MonitorInfo[]): TopologyClass {
  if (monitors.length >= 2) return 'extend'
  if (monitors.length === 1) return 'single'
  return 'unknown'
}

export function buildTopology(snapshot: DesktopSnapshot): TopologySignature {
  const monitors = [...snapshot.monitors]
    .sort((a, b) => a.device.localeCompare(b.device))
    .map((monitor) => ({
      device: monitor.device,
      rect: monitor.rect,
      primary: monitor.primary,
      dpi: monitor.dpi,
      scale: monitor.scale
    }))
  const normalized = {
    virtualRect: snapshot.virtualRect,
    monitors
  }
  const hash = createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex')
    .slice(0, 16)
  const primary = monitors.find((monitor) => monitor.primary) ?? monitors[0]
  return {
    hash,
    class: classify(snapshot.monitors),
    virtualRect: snapshot.virtualRect,
    monitors,
    monitorCount: monitors.length,
    primaryDevice: primary?.device ?? ''
  }
}

export function topologySignatureFromIcons(
  snapshot: DesktopSnapshot,
  icons: Array<{ screenX: number; screenY: number; monitor: string }>
): TopologySignature {
  // The topology is derived from the snapshot, not from the icons. This helper
  // exists for callers that only keep the snapshot alongside the icon list.
  void icons
  return buildTopology(snapshot)
}

export function sameDeviceSet(a: TopologySignature, b: TopologySignature): boolean {
  const left = a.monitors.map((monitor) => monitor.device).sort().join('|')
  const right = b.monitors.map((monitor) => monitor.device).sort().join('|')
  return left === right
}

export function describeTopology(topology: TopologySignature): string {
  if (topology.monitorCount === 0) return '未检测到显示器'
  if (topology.monitorCount === 1) {
    const monitor = topology.monitors[0]
    return `单屏 · ${monitor.device} · ${monitor.rect.width}×${monitor.rect.height}`
  }
  const primary = topology.monitors.find((monitor) => monitor.primary)
  return `扩展 · ${topology.monitorCount} 屏 · ${primary?.device ?? topology.primaryDevice} 主屏`
}

export function monitorLabel(monitors: MonitorInfo[], device: string): string {
  const monitor = monitors.find((entry) => entry.device === device)
  if (!monitor) return device
  return `${device}${monitor.primary ? '（主屏）' : ''} · ${monitor.rect.width}×${monitor.rect.height}`
}

export function screenToView(snapshot: DesktopSnapshot, screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: screenX - snapshot.viewRect.left,
    y: screenY - snapshot.viewRect.top
  }
}

export function viewToScreen(snapshot: DesktopSnapshot, x: number, y: number): { screenX: number; screenY: number } {
  return {
    screenX: x + snapshot.viewRect.left,
    screenY: y + snapshot.viewRect.top
  }
}

export function itemScreenPoint(item: DesktopItem): { screenX: number; screenY: number } {
  return { screenX: item.screenX, screenY: item.screenY }
}
