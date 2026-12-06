import type { ApplyPlan, ApplyResult, LayoutProfile } from '../../shared/types'
import type { DesktopBackend } from '../platform/DesktopBackend'
import type { LayoutStore } from '../storage/LayoutStore'
import type { SettingsStore } from '../storage/SettingsStore'
import { planApply } from './ApplyPlanner'
import type { LayoutService } from './LayoutService'
import { buildTopology } from './TopologyService'

export type AutoSwitchReason =
  | 'disabled'
  | 'no-match'
  | 'already-matching'
  | 'applied'
  | 'error'

export interface AutoSwitchOutcome {
  applied: boolean
  reason: AutoSwitchReason
  layout?: LayoutProfile
  plan?: ApplyPlan
  result?: ApplyResult
  error?: string
}

export class AutoSwitchService {
  constructor(
    private readonly backend: DesktopBackend,
    private readonly layouts: LayoutStore,
    private readonly service: LayoutService,
    private readonly settings: SettingsStore,
    private readonly log: (message: string) => void = () => undefined
  ) {}

  async runOnce(options: { force?: boolean } = {}): Promise<AutoSwitchOutcome> {
    try {
      const settings = await this.settings.get()
      if (!settings.autoSwitch && !options.force) {
        return { applied: false, reason: 'disabled' }
      }

      const snapshot = await this.backend.getState()
      const topology = buildTopology(snapshot)
      const candidates = (await this.layouts.list()).filter(
        (layout) => layout.autoSwitch && layout.topology.hash === topology.hash
      )
      if (candidates.length === 0) {
        this.log(`[auto] no layout matches topology ${topology.hash}`)
        return { applied: false, reason: 'no-match' }
      }

      candidates.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      const layout = candidates[0]
      const plan = planApply(layout, snapshot, { missingMonitorPolicy: 'skip' })
      if (plan.moves.length === 0) {
        return { applied: false, reason: 'already-matching', layout, plan }
      }

      this.log(`[auto] applying "${layout.name}" (${plan.moves.length} moves)`)
      const result = await this.service.apply(layout.id, {
        source: 'auto',
        missingMonitorPolicy: 'skip'
      })
      if (!('applied' in result)) {
        return { applied: false, reason: 'error', layout, plan, error: 'apply returned a plan' }
      }
      this.log(
        `[auto] result applied=${result.applied} failed=${result.failed} ` +
          `verified=${result.verified} saveViewState=${result.saveViewState}`
      )
      if (result.failed > 0 || !result.saveViewState) {
        return {
          applied: false,
          reason: 'error',
          layout,
          plan,
          result,
          error: `部分图标未生效（failed=${result.failed}），视图状态未保存`
        }
      }
      return { applied: true, reason: 'applied', layout, plan, result }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.log(`[auto] error: ${message}`)
      return { applied: false, reason: 'error', error: message }
    }
  }
}
