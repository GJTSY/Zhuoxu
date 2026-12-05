import type { AppCore } from '../core'
import { MockDesktopBackend } from '../core/platform/MockDesktopBackend'
import { createLayoutFromSnapshot } from '../core/services/LayoutFactory'

export async function seedDemoLayouts(core: AppCore): Promise<void> {
  if ((await core.layouts.list()).length > 0) return

  const extendedSnapshot = await core.backend.getState()
  await core.layouts.create(
    createLayoutFromSnapshot(extendedSnapshot, {
      name: '示例 · 扩展布局',
      description: '开发示例，可删除；用于展示双屏预览和应用流程。',
      autoSwitch: false
    })
  )

  const singleBackend = new MockDesktopBackend({ withInternalMonitor: false })
  try {
    const singleSnapshot = await singleBackend.getState()
    await core.layouts.create(
      createLayoutFromSnapshot(singleSnapshot, {
        name: '示例 · 仅第二屏',
        description: '开发示例，可删除；来自单屏快照，应用到扩展模式时按显示器映射。',
        autoSwitch: false
      })
    )
  } finally {
    await singleBackend.dispose()
  }
}
