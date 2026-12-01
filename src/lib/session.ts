import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../env.ts'

export type SessionPayload = {
  /** id admin */
  sub: number
  email: string
  role: string
  /** waktu kedaluwarsa (detik epoch) */
  exp: number
}

export const SESSION_TTL_SECONDS = 60 * 60 * 12 // 12 jam

function sign(body: string): string {
  return createHmac('sha256', env.sessionSecret).update(body).digest('base64url')
}

/** Buat token sesi (stateless, tanpa tabel session di database). */
export function signSession(
  payload: Omit<SessionPayload, 'exp'> & { exp?: number },
  ttlSeconds: number = SESSION_TTL_SECONDS,
): { token: string; expiresAt: string } {
  const exp = payload.exp ?? Math.floor(Date.now() / 1000) + ttlSeconds
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url')
  return {
    token: `${body}.${sign(body)}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  }
}

/** Verifikasi token sesi. Return null kalau invalid / kedaluwarsa. */
export function verifySession(token: string): SessionPayload | null {
  if (!token) return null

  const separator = token.lastIndexOf('.')
  if (separator <= 0) return null

  const body = token.slice(0, separator)
  const signature = token.slice(separator + 1)

  const expected = Buffer.from(sign(body))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null

  let payload: unknown
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }

  if (!payload || typeof payload !== 'object') return null
  const data = payload as Partial<SessionPayload>
  if (typeof data.sub !== 'number' || typeof data.email !== 'string') return null
  if (typeof data.exp !== 'number' || data.exp * 1000 <= Date.now()) return null

  return {
    sub: data.sub,
    email: data.email,
    role: typeof data.role === 'string' ? data.role : 'editor',
    exp: data.exp,
  }
}
