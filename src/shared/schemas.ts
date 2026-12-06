import { z } from 'zod'

export const RectSchema = z.object({
  left: z.number(),
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
  width: z.number(),
  height: z.number()
})

export const MonitorInfoSchema = z.object({
  device: z.string(),
  rect: RectSchema,
  workArea: RectSchema,
  primary: z.boolean(),
  dpi: z.number(),
  scale: z.number()
})

export const ViewFlagsSchema = z.object({
  autoArrange: z.boolean(),
  snapToGrid: z.boolean(),
  raw: z.number()
})

export const DesktopItemSchema = z.object({
  index: z.number().int(),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  screenX: z.number(),
  screenY: z.number(),
  monitor: z.string()
})

export const DesktopSnapshotSchema = z.object({
  capturedAt: z.string(),
  viewRect: RectSchema,
  virtualRect: RectSchema,
  monitors: z.array(MonitorInfoSchema),
  items: z.array(DesktopItemSchema),
  iconSize: z.number(),
  spacing: z.object({ x: z.number(), y: z.number() }),
  flags: ViewFlagsSchema
})

export const LayoutIconSchema = z.object({
  name: z.string(),
  index: z.number().int(),
  screenX: z.number(),
  screenY: z.number(),
  monitor: z.string(),
  localX: z.number(),
  localY: z.number()
})

export const TopologyMonitorSchema = z.object({
  device: z.string(),
  rect: RectSchema,
  primary: z.boolean(),
  dpi: z.number(),
  scale: z.number()
})

export const TopologySignatureSchema = z.object({
  hash: z.string(),
  class: z.enum(['single', 'extend', 'unknown']),
  virtualRect: RectSchema,
  monitors: z.array(TopologyMonitorSchema),
  monitorCount: z.number().int(),
  primaryDevice: z.string()
})

export const LayoutProfileSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  description: z.string().max(500).default(''),
  createdAt: z.string(),
  updatedAt: z.string(),
  topology: TopologySignatureSchema,
  snapshot: z.object({
    viewRect: RectSchema,
    virtualRect: RectSchema,
    monitors: z.array(MonitorInfoSchema),
    iconSize: z.number(),
    spacing: z.object({ x: z.number(), y: z.number() }),
    flags: ViewFlagsSchema
  }),
  icons: z.array(LayoutIconSchema),
  autoSwitch: z.boolean()
})

export const AppSettingsSchema = z.object({
  autoSwitch: z.boolean(),
  autoStart: z.boolean(),
  closeToTray: z.boolean(),
  theme: z.enum(['system', 'dark', 'light']),
  backupCount: z.number().int().min(1).max(200),
  hotkeysEnabled: z.boolean(),
  apiEnabled: z.boolean(),
  apiPort: z.number().int().min(1024).max(65535),
  apiToken: z.string(),
  advancedTools: z.boolean(),
  startupRepair: z.boolean()
})

export const LayoutsFileSchema = z.object({
  schemaVersion: z.literal(1),
  layouts: z.array(LayoutProfileSchema)
})

export const SettingsFileSchema = z.object({
  schemaVersion: z.literal(1),
  settings: AppSettingsSchema
})

export const HistoryEntrySchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  source: z.enum(['manual', 'auto', 'undo']),
  layoutId: z.string().nullable(),
  layoutName: z.string().nullable(),
  topology: TopologySignatureSchema,
  icons: z.array(LayoutIconSchema),
  note: z.string()
})

export const HistoryFileSchema = z.object({
  schemaVersion: z.literal(1),
  entry: HistoryEntrySchema
})

export const SnakePlayfieldSchema = z.object({
  device: z.string(),
  rect: RectSchema,
  workArea: RectSchema,
  originX: z.number(),
  originY: z.number(),
  spacing: z.object({ x: z.number(), y: z.number() }),
  columns: z.number().int().min(1),
  rows: z.number().int().min(1),
  scale: z.number()
})

export const SnakeConfigSchema = z.object({
  mode: z.enum(['classic', 'full']),
  length: z.number().int().min(4).max(20),
  speed: z.enum(['relaxed', 'normal', 'hard']),
  displayDevice: z.string().optional()
})

export const SnakeSessionIconSchema = z.object({
  index: z.number().int(),
  name: z.string(),
  screenX: z.number(),
  screenY: z.number(),
  monitor: z.string(),
  localX: z.number(),
  localY: z.number()
})

export const SnakeSessionFileSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  startedAt: z.string(),
  config: SnakeConfigSchema,
  playfield: SnakePlayfieldSchema,
  icons: z.array(SnakeSessionIconSchema),
  snakeIcons: z.array(z.number().int()),
  parkedIcons: z.array(z.number().int())
})
