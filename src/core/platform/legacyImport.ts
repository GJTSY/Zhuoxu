import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AppError } from '../../shared/errors'
import type {
  DesktopSnapshot,
  LayoutIcon,
  LayoutProfile,
  MonitorInfo,
  Rect
} from '../../shared/types'
import { buildTopology } from '../services/TopologyService'

export interface LegacyImportResult {
  path: string
  profile: LayoutProfile
}

function legacyPath(): string {
  const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  return join(localAppData, 'DesktopIconKeeper', 'profiles', 'external-only-lvm.txt')
}

function parseRect(value: string): Rect {
  const [left, top, right, bottom] = value.split(',').map((entry) => Number(entry.trim()))
  if ([left, top, right, bottom].some((entry) => !Number.isFinite(entry))) {
    throw new AppError('VALIDATION_ERROR', '旧版快照的 rect 字段无效')
  }
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top
  }
}

export async function importLegacyProfile(path = legacyPath()): Promise<LegacyImportResult> {
  try {
    await fs.access(path)
  } catch {
    throw new AppError(
      'NOT_FOUND',
      '没有找到旧版桌面布局快照',
      404,
      '旧版快照通常位于 %LOCALAPPDATA%\\DesktopIconKeeper\\profiles\\external-only-lvm.txt'
    )
  }

  const raw = await fs.readFile(path, 'utf8')
  const lines = raw.split(/\r?\n/).map((line) => line.trimEnd())
  let device = ''
  let rect: Rect | null = null
  const icons: LayoutIcon[] = []

  for (const line of lines) {
    if (!line) continue
    if (line.startsWith('device=')) {
      device = line.slice('device='.length).trim()
      continue
    }
    if (line.startsWith('rect=')) {
      rect = parseRect(line.slice('rect='.length))
      continue
    }
    if (
      line.startsWith('DesktopIconLVM') ||
      line.startsWith('count=') ||
      line.startsWith('#')
    ) {
      continue
    }
    const columns = line.split('\t')
    if (columns.length < 3) continue
    const name = Buffer.from(columns[0], 'base64').toString('utf8')
    const x = Number(columns[1])
    const y = Number(columns[2])
    const index = columns.length >= 4 ? Number(columns[3]) : icons.length
    if (!name || !Number.isFinite(x) || !Number.isFinite(y)) continue
    icons.push({
      name,
      index: Number.isFinite(index) ? index : icons.length,
      screenX: x,
      screenY: y,
      monitor: device,
      localX: rect ? x - rect.left : x,
      localY: rect ? y - rect.top : y
    })
  }

  if (!device || !rect || icons.length === 0) {
    throw new AppError('VALIDATION_ERROR', '旧版快照内容为空或格式不正确', 400, undefined, { path })
  }

  const monitor: MonitorInfo = {
    device,
    rect,
    workArea: rect,
    primary: true,
    dpi: 96,
    scale: 1
  }
  const snapshot: DesktopSnapshot = {
    capturedAt: new Date().toISOString(),
    viewRect: rect,
    virtualRect: rect,
    monitors: [monitor],
    items: icons.map((icon) => ({
      index: icon.index,
      name: icon.name,
      x: icon.screenX - rect.left,
      y: icon.screenY - rect.top,
      screenX: icon.screenX,
      screenY: icon.screenY,
      monitor: device
    })),
    iconSize: 48,
    spacing: { x: 75, y: 98 },
    flags: { autoArrange: false, snapToGrid: true, raw: 0x40200224 }
  }

  const now = new Date().toISOString()
  const profile: LayoutProfile = {
    schemaVersion: 1,
    id: randomUUID(),
    name: '仅第二屏（旧版导入）',
    description: '从 DesktopIconKeeper 的 external-only-lvm.txt 导入',
    createdAt: now,
    updatedAt: now,
    topology: buildTopology(snapshot),
    snapshot: {
      viewRect: snapshot.viewRect,
      virtualRect: snapshot.virtualRect,
      monitors: snapshot.monitors,
      iconSize: snapshot.iconSize,
      spacing: snapshot.spacing,
      flags: snapshot.flags
    },
    icons,
    autoSwitch: false
  }

  return { path, profile }
}

export function defaultLegacyPath(): string {
  return legacyPath()
}
