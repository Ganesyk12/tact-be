import type { RequestHandler } from 'express'
import { ApiError } from './http.ts'

const buckets = new Map<string, number[]>()

type RateLimitOptions = {
  windowMs: number
  max: number
  message?: string
}

/**
 * Rate limit in-memory (per proses). Cukup untuk satu instance;
 * kalau nanti multi-instance, pindah ke Redis.
 */
export function rateLimit({ windowMs, max, message }: RateLimitOptions): RequestHandler {
  return (req, _res, next) => {
    const key = `${req.ip ?? 'unknown'}:${req.path}`
    const now = Date.now()
    const hits = (buckets.get(key) ?? []).filter((time) => now - time < windowMs)

    if (hits.length >= max) {
      next(new ApiError(429, message ?? 'Terlalu banyak permintaan, coba lagi nanti'))
      return
    }

    hits.push(now)
    buckets.set(key, hits)

    // Bersihkan bucket yang sudah kosong sesekali
    if (buckets.size > 5000) {
      for (const [bucketKey, times] of buckets) {
        if (times.every((time) => now - time >= windowMs)) buckets.delete(bucketKey)
      }
    }

    next()
  }
}
