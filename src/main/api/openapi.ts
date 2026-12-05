export function buildOpenApi(port: number): Record<string, unknown> {
  const errorSchema = {
    type: 'object',
    properties: {
      ok: { type: 'boolean', enum: [false] },
      error: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          message: { type: 'string' },
          hint: { type: 'string' },
          details: {}
        },
        required: ['code', 'message']
      }
    }
  }
  const genericOk = {
    type: 'object',
    properties: {
      ok: { type: 'boolean', enum: [true] },
      data: {}
    },
    required: ['ok', 'data']
  }
  const layoutRef = { $ref: '#/components/schemas/LayoutProfile' }

  return {
    openapi: '3.1.0',
    info: {
      title: '桌序 API',
      version: '0.1.0',
      description:
        '本地桌面图标布局管理 API。只监听 127.0.0.1；除 /health 和 /openapi.json 外都需要 Bearer token。'
    },
    servers: [{ url: `http://127.0.0.1:${port}` }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' }
      },
      schemas: {
        LayoutProfile: {
          type: 'object',
          properties: {
            schemaVersion: { type: 'number', enum: [1] },
            id: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
            topology: { type: 'object' },
            snapshot: { type: 'object' },
            icons: { type: 'array', items: { type: 'object' } },
            autoSwitch: { type: 'boolean' }
          }
        }
      }
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': {
        get: {
          security: [],
          summary: '健康检查',
          responses: { 200: { description: 'OK', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/openapi.json': {
        get: {
          security: [],
          summary: 'OpenAPI 文档',
          responses: { 200: { description: 'OpenAPI JSON' } }
        }
      },
      '/api/v1/status': {
        get: {
          summary: '当前桌面状态',
          description: '显示器拓扑、图标数量、后端状态、布局数量、自动切换状态。',
          responses: { 200: { description: '状态', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/layouts': {
        get: {
          summary: '布局摘要列表',
          responses: { 200: { description: '布局列表', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/layouts/capture': {
        post: {
          summary: '抓取当前桌面布局',
          description: '只读桌面图标名称/坐标，不移动图标。',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string' },
                    description: { type: 'string' },
                    autoSwitch: { type: 'boolean' }
                  }
                }
              }
            }
          },
          responses: { 200: { description: '新布局', content: { 'application/json': { schema: layoutRef } } } }
        }
      },
      '/api/v1/layouts/{id}': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        get: { summary: '获取布局', responses: { 200: { description: '布局', content: { 'application/json': { schema: layoutRef } } } } },
        patch: {
          summary: '修改布局名称/描述/自动切换',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    description: { type: 'string' },
                    autoSwitch: { type: 'boolean' }
                  }
                }
              }
            }
          },
          responses: { 200: { description: '更新后的布局', content: { 'application/json': { schema: layoutRef } } } }
        },
        delete: {
          summary: '删除布局',
          description: '只删除布局记录，不删除桌面文件。',
          responses: { 200: { description: '已删除', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/layouts/{id}/apply': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        post: {
          summary: '应用布局',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    dryRun: { type: 'boolean' },
                    missingMonitorPolicy: { type: 'string', enum: ['skip', 'primary'] }
                  }
                }
              }
            }
          },
          responses: { 200: { description: 'ApplyPlan 或 ApplyResult', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/undo': {
        post: {
          summary: '撤销最近一次应用',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['confirm'], properties: { confirm: { type: 'boolean', enum: [true] } } }
              }
            }
          },
          responses: { 200: { description: '撤销结果', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/history': {
        get: { summary: '撤销历史', responses: { 200: { description: '历史列表', content: { 'application/json': { schema: genericOk } } } } }
      },
      '/api/v1/display': {
        get: { summary: '显示器拓扑', responses: { 200: { description: '拓扑', content: { 'application/json': { schema: genericOk } } } } }
      },
      '/api/v1/auto-switch': {
        post: {
          summary: '开关自动切换',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } } }
              }
            }
          },
          responses: { 200: { description: '设置', content: { 'application/json': { schema: genericOk } } } }
        }
      },
      '/api/v1/settings': {
        get: { summary: '读取设置', responses: { 200: { description: '设置', content: { 'application/json': { schema: genericOk } } } } },
        patch: {
          summary: '修改设置',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    autoSwitch: { type: 'boolean' },
                    autoStart: { type: 'boolean' },
                    closeToTray: { type: 'boolean' },
                    hotkeysEnabled: { type: 'boolean' },
                    startupRepair: { type: 'boolean' },
                    advancedTools: { type: 'boolean' },
                    theme: { type: 'string', enum: ['system', 'dark', 'light'] },
                    backupCount: { type: 'number' }
                  }
                }
              }
            }
          },
          responses: { 200: { description: '设置', content: { 'application/json': { schema: genericOk } } } }
        }
      }
    }
  }
}
