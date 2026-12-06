import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCore, type AppCore } from '../../src/core'
import { MockDesktopBackend } from '../../src/core/platform/MockDesktopBackend'
import { createApiApp } from '../../src/main/api/server'

let tempDir = ''
let core: AppCore
let app: ReturnType<typeof createApiApp>

const auth = { authorization: 'Bearer test-token', 'content-type': 'application/json' }

async function read(response: Response): Promise<any> {
  return (await response.json()) as any
}

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zhuoxu-api-'))
  core = await createCore({
    dataDir: tempDir,
    backend: new MockDesktopBackend({ iconCount: 6 })
  })
  app = createApiApp(core, {
    token: 'test-token',
    port: 17321,
    onChanged: () => undefined
  })
})

afterEach(async () => {
  await core.backend.dispose()
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('REST API', () => {
  it('serves health and OpenAPI without auth', async () => {
    const health = await app.request('/health')
    expect(health.status).toBe(200)
    expect((await read(health)).ok).toBe(true)

    const openapi = await app.request('/openapi.json')
    expect(openapi.status).toBe(200)
    expect((await read(openapi)).openapi).toBe('3.1.0')
  })

  it('rejects missing bearer token', async () => {
    const response = await app.request('/api/v1/status')
    expect(response.status).toBe(401)
    expect((await read(response)).error.code).toBe('UNAUTHORIZED')
  })

  it('rejects browser Origin requests', async () => {
    const response = await app.request('/health', {
      headers: { origin: 'https://example.com' }
    })
    expect(response.status).toBe(403)
    expect((await read(response)).error.code).toBe('CORS_FORBIDDEN')
  })

  it('returns status, captures and lists layouts', async () => {
    const status = await app.request('/api/v1/status', { headers: auth })
    const statusBody = await read(status)
    expect(statusBody.ok).toBe(true)
    expect(statusBody.data.backend).toBe('mock')
    expect(statusBody.data.snapshot.items.length).toBe(6)

    const capture = await app.request('/api/v1/layouts/capture', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: 'API 测试布局' })
    })
    expect(capture.status).toBe(200)
    const captured = await read(capture)
    expect(captured.data.name).toBe('API 测试布局')

    const list = await app.request('/api/v1/layouts', { headers: auth })
    const listBody = await read(list)
    expect(listBody.data).toHaveLength(1)
    expect(listBody.data[0].iconCount).toBe(6)
  })

  it('returns a dry-run plan without moving icons', async () => {
    const capture = await app.request('/api/v1/layouts/capture', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: '计划布局' })
    })
    const captured = await read(capture)
    const id = captured.data.id
    const response = await app.request(`/api/v1/layouts/${id}/apply`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ dryRun: true })
    })
    expect(response.status).toBe(200)
    const body = await read(response)
    expect(body.ok).toBe(true)
    expect(Array.isArray(body.data.moves)).toBe(true)
    expect(body.data.moves).toHaveLength(0)
  })

  it('requires confirmation for real apply', async () => {
    const capture = await app.request('/api/v1/layouts/capture', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: '应用确认布局' })
    })
    const captured = await read(capture)
    const response = await app.request(`/api/v1/layouts/${captured.data.id}/apply`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({})
    })
    expect(response.status).toBe(400)
    expect((await read(response)).error.code).toBe('CONFIRM_REQUIRED')

    const dryRun = await app.request(`/api/v1/layouts/${captured.data.id}/apply`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ dryRun: true })
    })
    expect(dryRun.status).toBe(200)
  })

  it('requires confirmation for delete and undo', async () => {
    const capture = await app.request('/api/v1/layouts/capture', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: '待删除布局' })
    })
    const captured = await read(capture)

    const remove = await app.request(`/api/v1/layouts/${captured.data.id}`, {
      method: 'DELETE',
      headers: auth,
      body: JSON.stringify({})
    })
    expect(remove.status).toBe(400)
    expect((await read(remove)).error.code).toBe('CONFIRM_REQUIRED')

    const undo = await app.request('/api/v1/undo', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({})
    })
    expect(undo.status).toBe(400)
    expect((await read(undo)).error.code).toBe('CONFIRM_REQUIRED')
  })

  it('updates settings without exposing the token', async () => {
    const response = await app.request('/api/v1/settings', {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ autoSwitch: true })
    })
    const body = await read(response)
    expect(body.ok).toBe(true)
    expect(body.data.autoSwitch).toBe(true)
    expect(body.data.apiToken).toBeUndefined()
  })
})
