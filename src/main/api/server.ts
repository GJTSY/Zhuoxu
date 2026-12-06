import { Hono, type Context } from 'hono'
import { serve } from '@hono/node-server'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppCore } from '../../core'
import { AppError, toApiError } from '../../shared/errors'
import type { AppSettings, ApplyOptions, CaptureInput, LayoutProfile } from '../../shared/types'
import { buildOpenApi } from './openapi'

export interface ApiServer {
  port: number
  app: Hono
  close: () => Promise<void>
}

export interface ApiAppOptions {
  token: string
  port: number
  onChanged: () => void
  onSettingsChanged?: (settings: AppSettings) => void
  log?: (message: string) => void
}

function ok<T>(c: Context, data: T): Response {
  return c.json({ ok: true, data })
}

function fail(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  hint?: string
): Response {
  return c.json({ ok: false, error: { code, message, hint } }, status)
}

async function readJson(c: Context): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json()
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function summary(layout: LayoutProfile): Record<string, unknown> {
  return {
    id: layout.id,
    name: layout.name,
    description: layout.description,
    createdAt: layout.createdAt,
    updatedAt: layout.updatedAt,
    topology: layout.topology,
    iconCount: layout.icons.length,
    monitorCount: layout.snapshot.monitors.length,
    autoSwitch: layout.autoSwitch
  }
}

export function createApiApp(core: AppCore, options: ApiAppOptions): Hono {
  const app = new Hono()
  let rateWindow = Date.now()
  let rateCount = 0

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.header('origin')) {
      return fail(c, 403, 'CORS_FORBIDDEN', '浏览器跨域请求被拒绝；请使用 MCP 或 CLI')
    }
    await next()
  })

  app.use('/api/v1/*', async (c, next) => {
    const authorization = c.req.header('authorization') ?? ''
    if (authorization !== `Bearer ${options.token}`) {
      return fail(c, 401, 'UNAUTHORIZED', 'Bearer token 无效')
    }
    const now = Date.now()
    if (now - rateWindow > 60_000) {
      rateWindow = now
      rateCount = 0
    }
    rateCount += 1
    if (rateCount > 120) {
      return fail(c, 429, 'RATE_LIMITED', '请求过于频繁，请稍后再试')
    }
    await next()
  })

  app.get('/health', (c) =>
    ok(c, {
      status: 'ok',
      version: '0.1.0',
      uptime: Math.round(process.uptime())
    })
  )

  app.get('/openapi.json', (c) => c.json(buildOpenApi(options.port)))

  app.get('/api/v1/status', async (c) => ok(c, await core.service.status()))

  app.get('/api/v1/layouts', async (c) => {
    const layouts = await core.service.list()
    return ok(c, layouts.map(summary))
  })

  app.get('/api/v1/layouts/:id', async (c) => ok(c, await core.service.get(c.req.param('id'))))

  app.post('/api/v1/layouts/capture', async (c) => {
    const body = await readJson(c)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return fail(c, 400, 'VALIDATION_ERROR', 'name 不能为空')
    const input: CaptureInput = {
      name,
      description: typeof body.description === 'string' ? body.description : '',
      autoSwitch: body.autoSwitch === true
    }
    const layout = await core.service.capture(input)
    options.onChanged()
    return ok(c, layout)
  })

  app.patch('/api/v1/layouts/:id', async (c) => {
    const body = await readJson(c)
    const patch: { name?: string; description?: string; autoSwitch?: boolean } = {}
    if (typeof body.name === 'string') patch.name = body.name
    if (typeof body.description === 'string') patch.description = body.description
    if (typeof body.autoSwitch === 'boolean') patch.autoSwitch = body.autoSwitch
    if (Object.keys(patch).length === 0) {
      return fail(c, 400, 'VALIDATION_ERROR', '没有可修改的字段')
    }
    const layout = await core.layouts.update(c.req.param('id'), patch)
    options.onChanged()
    return ok(c, layout)
  })

  app.delete('/api/v1/layouts/:id', async (c) => {
    const body = await readJson(c)
    if (body.confirm !== true) {
      return fail(c, 400, 'CONFIRM_REQUIRED', '删除布局需要 confirm: true')
    }
    await core.service.remove(c.req.param('id'))
    options.onChanged()
    return ok(c, { deleted: true })
  })

  app.post('/api/v1/layouts/:id/apply', async (c) => {
    const body = await readJson(c)
    const applyOptions: ApplyOptions = {
      dryRun: body.dryRun === true,
      missingMonitorPolicy: body.missingMonitorPolicy === 'primary' ? 'primary' : 'skip',
      source: 'manual'
    }
    if (!applyOptions.dryRun && body.confirm !== true) {
      return fail(c, 400, 'CONFIRM_REQUIRED', '应用布局需要 confirm: true')
    }
    const result = await core.service.apply(c.req.param('id'), applyOptions)
    if (!applyOptions.dryRun) options.onChanged()
    return ok(c, result)
  })

  app.post('/api/v1/undo', async (c) => {
    const body = await readJson(c)
    if (body.confirm !== true) {
      return fail(c, 400, 'CONFIRM_REQUIRED', '撤销需要 confirm: true')
    }
    const result = await core.service.undo()
    options.onChanged()
    return ok(c, result)
  })

  app.get('/api/v1/history', async (c) => ok(c, await core.history.list(50)))

  app.get('/api/v1/display', async (c) => {
    const status = await core.service.status()
    return ok(c, { topology: status.topology, snapshot: status.snapshot })
  })

  app.post('/api/v1/auto-switch', async (c) => {
    const body = await readJson(c)
    if (typeof body.enabled !== 'boolean') {
      return fail(c, 400, 'VALIDATION_ERROR', 'enabled 必须是布尔值')
    }
    const settings = await core.settings.update({ autoSwitch: body.enabled })
    options.onChanged()
    options.onSettingsChanged?.(settings)
    const { apiToken, ...safe } = settings
    void apiToken
    return ok(c, safe)
  })

  app.get('/api/v1/settings', async (c) => {
    const { apiToken, ...safe } = await core.settings.get()
    void apiToken
    return ok(c, safe)
  })

  app.patch('/api/v1/settings', async (c) => {
    const body = await readJson(c)
    const patch: Partial<AppSettings> = {}
    if (typeof body.autoSwitch === 'boolean') patch.autoSwitch = body.autoSwitch
    if (typeof body.autoStart === 'boolean') patch.autoStart = body.autoStart
    if (typeof body.closeToTray === 'boolean') patch.closeToTray = body.closeToTray
    if (typeof body.hotkeysEnabled === 'boolean') patch.hotkeysEnabled = body.hotkeysEnabled
    if (typeof body.startupRepair === 'boolean') patch.startupRepair = body.startupRepair
    if (typeof body.advancedTools === 'boolean') patch.advancedTools = body.advancedTools
    if (body.theme === 'system' || body.theme === 'dark' || body.theme === 'light') {
      patch.theme = body.theme
    }
    if (typeof body.backupCount === 'number' && Number.isInteger(body.backupCount)) {
      patch.backupCount = body.backupCount
    }
    if (Object.keys(patch).length === 0) {
      return fail(c, 400, 'VALIDATION_ERROR', '没有可修改的字段')
    }
    const settings = await core.settings.update(patch)
    options.onChanged()
    options.onSettingsChanged?.(settings)
    const { apiToken, ...safe } = settings
    void apiToken
    return ok(c, safe)
  })

  app.notFound((c) => fail(c, 404, 'NOT_FOUND', '接口不存在'))

  app.onError((error, c) => {
    const status = error instanceof AppError ? (error.status as ContentfulStatusCode) : 500
    return c.json({ ok: false, error: toApiError(error) }, status)
  })

  return app
}

export async function startApiServer(core: AppCore, options: ApiAppOptions): Promise<ApiServer> {
  const app = createApiApp(core, options)
  let lastError: unknown = null

  for (let port = options.port; port < options.port + 10; port += 1) {
    try {
      const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port })
      await new Promise<void>((resolve, reject) => {
        server.once('listening', () => resolve())
        server.once('error', (error) => reject(error))
      })
      options.log?.(`[api] listening on http://127.0.0.1:${port}`)
      return {
        port,
        app,
        close: () =>
          new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()))
          })
      }
    } catch (error) {
      lastError = error
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
      options.log?.(`[api] port ${port} in use, trying ${port + 1}`)
    }
  }

  throw new AppError(
    'INTERNAL_ERROR',
    `API 端口 ${options.port}-${options.port + 9} 都被占用`,
    500,
    '请在设置中换一个端口',
    lastError
  )
}
