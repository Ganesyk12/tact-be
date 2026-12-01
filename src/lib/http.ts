import type { NextFunction, Request, RequestHandler, Response } from 'express'

export class ApiError extends Error {
  status: number
  details?: unknown

  constructor(status: number, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

export const notFound = (what = 'Data') => new ApiError(404, `${what} tidak ditemukan`)

/** Bungkus handler async agar error otomatis diteruskan ke error handler. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next)
  }
}

export function parsePagination(
  query: Record<string, unknown>,
  { defaultLimit = 20, maxLimit = 100 } = {},
) {
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || defaultLimit))
  return { page, limit, skip: (page - 1) * limit, take: limit }
}

export function paginated<T>(items: T[], total: number, page: number, limit: number) {
  return {
    items,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}

export function requireString(value: unknown, field: string, { min = 1, max = 5000 } = {}): string {
  if (typeof value !== 'string') throw new ApiError(400, `${field} wajib diisi`)
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(400, `${field} harus ${min}-${max} karakter`)
  }
  return trimmed
}

/** Express 5 mengetik param sebagai string | string[]; ambil nilai tunggalnya. */
export function pathParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}
