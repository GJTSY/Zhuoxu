import type { ReactNode } from 'react'
import { AlertTriangle, Monitor, Sparkles } from 'lucide-react'
import type { LayoutProfile, TopologySignature } from '../../../shared/types'
import { countIconsByMonitor, compareTopology, topologyLabel } from '../lib/format'
import { Badge } from './ui'

function shortDevice(device: string): string {
  return device.replace(/^\\\\\.\\/, '')
}

export function Preview({
  layout,
  currentTopology
}: {
  layout: LayoutProfile
  currentTopology: TopologySignature | null | undefined
}): ReactNode {
  const monitors = layout.snapshot.monitors
  const virtual = layout.snapshot.virtualRect
  const pad = Math.max(90, Math.round(Math.min(virtual.width, virtual.height) * 0.035))
  const viewBox = `${virtual.left - pad} ${virtual.top - pad} ${virtual.width + pad * 2} ${virtual.height + pad * 2}`
  const mismatch = compareTopology(layout, currentTopology) === 'different'
  const counts = countIconsByMonitor(layout)

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080d16]">
      <div className="preview-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">
            布局预览
          </span>
          <Badge tone={layout.topology.monitorCount >= 2 ? 'primary' : 'default'}>
            {topologyLabel(layout.topology)}
          </Badge>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-slate-500">
          <Monitor className="h-3 w-3" />
          {layout.icons.length} 个图标 · {monitors.length} 台显示器
        </div>
      </div>

      {mismatch ? (
        <div className="relative mx-4 mt-3 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          当前显示器拓扑与布局捕获时不同，应用时会按显示器设备映射图标位置。
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1 p-3">
        {monitors.length === 0 ? (
          <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-2 text-slate-500">
            <Sparkles className="h-6 w-6" />
            <span className="text-xs">未检测到显示器</span>
          </div>
        ) : (
          <svg
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid meet"
            className="h-full min-h-[280px] w-full"
            role="img"
            aria-label="桌面图标布局预览"
          >
            <defs>
              <linearGradient id="monitor-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#111c2e" />
                <stop offset="100%" stopColor="#0b1320" />
              </linearGradient>
              <radialGradient id="icon-fill" cx="50%" cy="35%" r="70%">
                <stop offset="0%" stopColor="#bfdbfe" />
                <stop offset="100%" stopColor="#3b82f6" />
              </radialGradient>
            </defs>

            {monitors.map((monitor) => {
              const x = monitor.rect.left
              const y = monitor.rect.top
              const w = monitor.rect.width
              const h = monitor.rect.height
              return (
                <g key={monitor.device}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={22}
                    fill="url(#monitor-fill)"
                    stroke={monitor.primary ? '#3b82f6' : '#334155'}
                    strokeWidth={monitor.primary ? 2 : 1.3}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={x + 12}
                    y1={monitor.workArea.bottom}
                    x2={x + w - 12}
                    y2={monitor.workArea.bottom}
                    stroke="#334155"
                    strokeWidth={1}
                    strokeDasharray="10 8"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={x + 26}
                    y={y + 78}
                    fill="#cbd5e1"
                    fontSize={72}
                    fontWeight={650}
                    letterSpacing={1}
                  >
                    {shortDevice(monitor.device)}
                  </text>
                  <text x={x + 26} y={y + 132} fill="#64748b" fontSize={50}>
                    {monitor.rect.width} × {monitor.rect.height}
                  </text>
                  {monitor.primary ? (
                    <g>
                      <rect
                        x={x + w - 190}
                        y={y + 24}
                        width={160}
                        height={52}
                        rx={26}
                        fill="#3b82f6"
                        fillOpacity={0.18}
                        stroke="#60a5fa"
                        strokeOpacity={0.35}
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                      />
                      <text
                        x={x + w - 110}
                        y={y + 60}
                        fill="#bfdbfe"
                        fontSize={42}
                        textAnchor="middle"
                      >
                        主屏
                      </text>
                    </g>
                  ) : null}
                </g>
              )
            })}

            {layout.icons.map((icon) => (
              <circle
                key={`${icon.name}-${icon.index}`}
                cx={icon.screenX}
                cy={icon.screenY}
                r={19}
                fill="url(#icon-fill)"
                fillOpacity={0.92}
                stroke="#dbeafe"
                strokeOpacity={0.55}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              >
                <title>{icon.name}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>

      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/5 px-4 py-2 text-[10px] text-slate-500">
        {counts.map((entry) => (
          <span key={entry.device}>
            {shortDevice(entry.device)}：{entry.count} 个
          </span>
        ))}
        <span className="ml-auto">坐标基于物理像素</span>
      </div>
    </div>
  )
}
