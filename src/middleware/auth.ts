import { timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import { env } from '../env.ts'
import { ApiError } from '../lib/http.ts'

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/** Proteksi endpoint moderasi: Authorization: Bearer <ADMIN_TOKEN> */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  const header = req.header('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''

  if (!token || !safeEqual(token, env.adminToken)) {
    next(new ApiError(401, 'Token admin tidak valid'))
    return
  }

  next()
}
