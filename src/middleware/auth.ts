import type { Request, RequestHandler } from 'express'
import { ApiError } from '../lib/http.ts'
import { verifySession, type SessionPayload } from '../lib/session.ts'

function bearerToken(req: { header(name: string): string | undefined }): string {
  const header = req.header('authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7).trim() : ''
}

/**
 * Proteksi endpoint admin.
 * Satu-satunya cara akses: token sesi hasil login (email + password).
 * Header: Authorization: Bearer <sessionToken>
 */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  const token = bearerToken(req)

  if (!token) {
    next(new ApiError(401, 'Belum login'))
    return
  }

  if (!verifySession(token)) {
    next(new ApiError(401, 'Sesi tidak valid atau sudah kedaluwarsa'))
    return
  }

  next()
}

/** Sama seperti requireAdmin, tapi ALSO menyimpan payload sesi di req.admin. */
export const requireAdminSession: RequestHandler = (req, _res, next) => {
  const token = bearerToken(req)
  const session = token ? verifySession(token) : null

  if (!session) {
    next(new ApiError(401, 'Sesi tidak valid atau sudah kedaluwarsa'))
    return
  }

  ;(req as Request & { admin?: SessionPayload }).admin = session
  next()
}
