import type {
  DesktopItem,
  DesktopSnapshot,
  MonitorInfo,
  SnakeCell,
  SnakeConfig,
  SnakeParkingMode,
  SnakePlayfield,
  SnakeSetupPlan
} from '../../shared/types'

export interface SnakeParkedIcon {
  index: number
  screenX: number
  screenY: number
}

export interface SnakePlanResult {
  plan: SnakeSetupPlan
  monitor: MonitorInfo | null
  snakeIconIndices: number[]
  parked: SnakeParkedIcon[]
}

function cellKey(cell: SnakeCell): string {
  return `${cell.col},${cell.row}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function buildPlayfield(
  monitor: MonitorInfo,
  spacing: { x: number; y: number },
  iconSize: number
): SnakePlayfield {
  const scale = monitor.scale || 1
  const cellSpacing = {
    x: Math.max(1, Math.round(spacing.x * scale)),
    y: Math.max(1, Math.round(spacing.y * scale))
  }
  const scaledIconSize = Math.max(1, Math.round(iconSize * scale))
  const originLocalX = Math.max(1, Math.round(13 * scale))
  const originLocalY = 2
  const columns = Math.max(
    0,
    Math.floor((monitor.workArea.width - originLocalX - scaledIconSize) / cellSpacing.x) + 1
  )
  const rows = Math.max(
    0,
    Math.floor((monitor.workArea.height - originLocalY - scaledIconSize) / cellSpacing.y) + 1
  )
  return {
    device: monitor.device,
    rect: monitor.rect,
    workArea: monitor.workArea,
    originX: monitor.workArea.left + originLocalX,
    originY: monitor.workArea.top + originLocalY,
    spacing: cellSpacing,
    columns,
    rows,
    scale
  }
}

export function cellToScreen(
  playfield: SnakePlayfield,
  cell: SnakeCell
): { screenX: number; screenY: number } {
  return {
    screenX: playfield.originX + cell.col * playfield.spacing.x,
    screenY: playfield.originY + cell.row * playfield.spacing.y
  }
}

export function buildFullSnake(
  playfield: SnakePlayfield,
  length: number
): { head: SnakeCell; body: SnakeCell[]; direction: 'right' } | null {
  const pathColumns = Math.max(2, playfield.columns - 1)
  if (length <= 0 || length > pathColumns * playfield.rows) return null
  const cells: SnakeCell[] = []
  for (let row = 0; row < playfield.rows && cells.length < length; row += 1) {
    for (let offset = 0; offset < pathColumns && cells.length < length; offset += 1) {
      const col = row % 2 === 0 ? offset : pathColumns - 1 - offset
      cells.push({ col, row })
    }
  }
  if (cells.length < length) return null
  const head = cells[cells.length - 1]
  const body = cells.slice(0, -1).reverse()
  return { head, body, direction: 'right' }
}

function occupiedCells(
  playfield: SnakePlayfield,
  items: DesktopItem[]
): Set<string> {
  const occupied = new Set<string>()
  for (const item of items) {
    const col = Math.round((item.screenX - playfield.originX) / playfield.spacing.x)
    const row = Math.round((item.screenY - playfield.originY) / playfield.spacing.y)
    occupied.add(cellKey({ col, row }))
  }
  return occupied
}

function freeCells(
  playfield: SnakePlayfield,
  items: DesktopItem[]
): SnakeCell[] {
  const occupied = occupiedCells(playfield, items)
  const result: SnakeCell[] = []
  for (let row = 0; row < playfield.rows; row += 1) {
    for (let col = 0; col < playfield.columns; col += 1) {
      const cell = { col, row }
      if (!occupied.has(cellKey(cell))) result.push(cell)
    }
  }
  return result
}

function fail(message: string, warnings: string[] = []): SnakePlanResult {
  return {
    plan: {
      ok: false,
      message,
      parkingMode: 'none',
      playfield: null,
      snakeLength: 0,
      parkedCount: 0,
      warnings
    },
    monitor: null,
    snakeIconIndices: [],
    parked: []
  }
}

function success(
  playfield: SnakePlayfield,
  monitor: MonitorInfo,
  parkingMode: SnakeParkingMode,
  snakeIconIndices: number[],
  parked: SnakeParkedIcon[],
  warnings: string[]
): SnakePlanResult {
  return {
    plan: {
      ok: true,
      parkingMode,
      playfield,
      snakeLength: snakeIconIndices.length,
      parkedCount: parked.length,
      warnings
    },
    monitor,
    snakeIconIndices,
    parked
  }
}

function selectSnakeIcons(
  items: DesktopItem[],
  length: number,
  pool: number
): { selected: number[]; poolIndices: number[] } | null {
  if (items.length < length) return null
  const sorted = [...items].sort((left, right) => left.index - right.index)
  const selected = sorted.slice(0, length).map((item) => item.index)
  const poolIndices = sorted.slice(length, length + pool).map((item) => item.index)
  return { selected, poolIndices }
}

function parkingTargets(
  playfield: SnakePlayfield,
  cells: SnakeCell[],
  items: DesktopItem[]
): SnakeParkedIcon[] {
  return cells.map((cell, index) => {
    const item = items[index]
    const target = cellToScreen(playfield, cell)
    return { index: item.index, screenX: target.screenX, screenY: target.screenY }
  })
}

function pickMonitorCandidates(
  snapshot: DesktopSnapshot,
  config: SnakeConfig
): MonitorInfo[] {
  const counts = new Map<string, number>()
  for (const item of snapshot.items) {
    counts.set(item.monitor, (counts.get(item.monitor) ?? 0) + 1)
  }
  const monitors = [...snapshot.monitors]
  if (config.displayDevice) {
    const preferred = monitors.filter((monitor) => monitor.device === config.displayDevice)
    const rest = monitors.filter((monitor) => monitor.device !== config.displayDevice)
    return [...preferred, ...rest]
  }
  return monitors.sort((left, right) => {
    const countA = counts.get(left.device) ?? 0
    const countB = counts.get(right.device) ?? 0
    if (countA !== countB) return countA - countB
    return (right.workArea.width * right.workArea.height) - (left.workArea.width * left.workArea.height)
  })
}

export function planSnakeSetup(
  snapshot: DesktopSnapshot,
  config: SnakeConfig
): SnakePlanResult {
  const warnings: string[] = []
  if (snapshot.flags.autoArrange) {
    return fail('桌面“自动排列图标”已开启，Windows 会覆盖游戏位置。请先关闭自动排列。')
  }
  if (snapshot.flags.snapToGrid) {
    warnings.push('桌面“对齐到网格”已开启，图标位置会吸附到网格。')
  }

  const full = config.mode === 'full'
  const length = full ? snapshot.items.length : clamp(Math.floor(config.length), 4, 20)
  const pool = full ? 0 : 8
  const candidates = pickMonitorCandidates(snapshot, config)

  for (const monitor of candidates) {
    if (config.displayDevice && monitor.device !== config.displayDevice) continue
    const playfield = buildPlayfield(monitor, snapshot.spacing, snapshot.iconSize)
    if (playfield.columns < 8 || playfield.rows < 6) {
      warnings.push(`${monitor.device} 游戏区域太小（${playfield.columns}×${playfield.rows}）`)
      continue
    }

    if (full) {
      if (!buildFullSnake(playfield, length)) {
        warnings.push(`${monitor.device} 放不下全员长蛇（${length} 节）`)
        continue
      }
      return success(
        playfield,
        monitor,
        'none',
        [...snapshot.items].sort((left, right) => left.index - right.index).map((item) => item.index),
        [],
        [
          ...warnings,
          `全员长蛇：游戏屏 ${monitor.device}，${playfield.columns}×${playfield.rows} 格`,
          `会临时移动全部 ${length} 个图标`
        ]
      )
    }

    const onPlayfield = snapshot.items.filter((item) => item.monitor === monitor.device)
    const elsewhere = snapshot.items.filter((item) => item.monitor !== monitor.device)

    if (onPlayfield.length === 0) {
      const picked = selectSnakeIcons(elsewhere, length, pool)
      if (!picked) {
        warnings.push(`${monitor.device} 是空屏，但其它屏幕没有足够的图标`)
        continue
      }
      return success(
        playfield,
        monitor,
        'none',
        [...picked.selected, ...picked.poolIndices],
        [],
        [
          ...warnings,
          `游戏屏：${monitor.device}（空屏，${playfield.columns}×${playfield.rows} 格）`,
          `蛇身使用其它屏幕的 ${picked.selected.length} 个图标，增长池 ${picked.poolIndices.length} 个`
        ]
      )
    }

    // Park the playfield icons on another monitor when it has enough free cells.
    const otherMonitors = snapshot.monitors.filter((entry) => entry.device !== monitor.device)
    for (const target of otherMonitors) {
      const targetField = buildPlayfield(target, snapshot.spacing, snapshot.iconSize)
      if (targetField.columns < 8 || targetField.rows < 6) continue
      const targetItems = snapshot.items.filter((item) => item.monitor === target.device)
      const free = freeCells(targetField, targetItems)
      if (free.length < onPlayfield.length) continue
      const parked = parkingTargets(targetField, free.slice(0, onPlayfield.length), onPlayfield)
      const picked = selectSnakeIcons(elsewhere, length, pool)
      if (!picked) continue
      return success(
        playfield,
        monitor,
        'other-monitor',
        [...picked.selected, ...picked.poolIndices],
        parked,
        [
          ...warnings,
          `游戏屏：${monitor.device}，临时移开 ${parked.length} 个图标到 ${target.device}`,
          `蛇身使用其它屏幕的 ${picked.selected.length} 个图标`
        ]
      )
    }

    // Park the playfield icons in a right-side strip on the same monitor.
    if (onPlayfield.length >= length) {
      const picked = selectSnakeIcons(onPlayfield, length, pool)
      if (picked) {
        const active = new Set(picked.selected)
        const parkedItems = onPlayfield.filter((item) => !active.has(item.index))
        const parkColumns = Math.ceil(parkedItems.length / Math.max(1, playfield.rows)) + 1
        const playColumns = playfield.columns - parkColumns
        if (playColumns >= Math.max(10, length + 2) && parkColumns > 0) {
          const parkingField: SnakePlayfield = { ...playfield, columns: parkColumns, originX: playfield.originX + playColumns * playfield.spacing.x }
          const cells = freeCells(parkingField, [])
          if (cells.length >= parkedItems.length) {
            const parked = parkingTargets(parkingField, cells.slice(0, parkedItems.length), parkedItems)
            return success(
              { ...playfield, columns: playColumns },
              monitor,
              'same-monitor',
              [...picked.selected, ...picked.poolIndices],
              parked,
              [
                ...warnings,
                `游戏屏：${monitor.device}，左侧 ${playColumns} 列游戏，右侧 ${parkColumns} 列临时停车`,
                `临时移开 ${parked.length} 个图标`
              ]
            )
          }
        }
      }
    }
  }

  return fail('没有找到可用的游戏屏幕。请先清空一个显示器，或减少桌面图标数量。', warnings)
}
