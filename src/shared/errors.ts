import type { ApiError } from './types'

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'CONFIRM_REQUIRED'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'BUSY'
  | 'UNSUPPORTED_PLATFORM'
  | 'DESKTOP_BACKEND_UNAVAILABLE'
  | 'DESKTOP_ACCESS_DENIED'
  | 'DESKTOP_LISTVIEW_NOT_FOUND'
  | 'COORDINATE_OUT_OF_RANGE'
  | 'APPLY_FAILED'
  | 'SAVE_VIEW_STATE_FAILED'
  | 'STORAGE_ERROR'
  | 'PATH_OUTSIDE_ROOT'
  | 'INTERNAL_ERROR'

export class AppError extends Error {
  constructor(
    public code: ErrorCode | string,
    message: string,
    public status = 400,
    public hint?: string,
    public details?: unknown
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      hint: error.hint,
      details: error.details
    }
  }
  if (error instanceof Error) {
    return {
      code: 'INTERNAL_ERROR',
      message: error.message
    }
  }
  return {
    code: 'INTERNAL_ERROR',
    message: typeof error === 'string' ? error : '未知错误'
  }
}
