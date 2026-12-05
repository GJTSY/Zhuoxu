import type { ZhuoxuApi } from '../shared/ipc'

declare global {
  interface Window {
    zhuoxu: ZhuoxuApi
  }
}

export {}
