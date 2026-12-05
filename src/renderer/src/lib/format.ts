import type { LayoutProfile, TopologySignature } from '../../../shared/types'

export function formatTime(iso: string): string {
  if (!iso) return '未知时间'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function describeTopology(topology: TopologySignature | null | undefined): string {
  if (!topology || topology.monitorCount === 0) return '正在检测显示器'
  if (topology.monitorCount === 1) {
    const monitor = topology.monitors[0]
    return `单屏 · ${monitor.device} · ${monitor.rect.width}×${monitor.rect.height}`
  }
  const primary = topology.monitors.find((monitor) => monitor.primary)
  return `扩展 · ${topology.monitorCount} 屏 · ${primary?.device ?? topology.primaryDevice} 主屏`
}

export function topologyLabel(topology: TopologySignature): string {
  if (topology.monitorCount >= 2) return '扩展'
  if (topology.monitorCount === 1) return '单屏'
  return '未知'
}

export function layoutIconCount(layout: LayoutProfile): number {
  return layout.icons.length
}

export function compareTopology(
  layout: LayoutProfile,
  current: TopologySignature | null | undefined
): 'exact' | 'different' | 'unknown' {
  if (!current) return 'unknown'
  return layout.topology.hash === current.hash ? 'exact' : 'different'
}

export function monitorSummary(layout: LayoutProfile): string {
  return layout.snapshot.monitors
    .map((monitor) => `${monitor.device}${monitor.primary ? '（主屏）' : ''}`)
    .join(' · ')
}

export function countIconsByMonitor(layout: LayoutProfile): Array<{ device: string; count: number }> {
  const counts = new Map<string, number>()
  for (const icon of layout.icons) {
    counts.set(icon.monitor, (counts.get(icon.monitor) ?? 0) + 1)
  }
  return [...counts.entries()].map(([device, count]) => ({ device, count }))
}
