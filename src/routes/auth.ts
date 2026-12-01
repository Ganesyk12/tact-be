import { Router } from 'express'
import type { Request } from 'express'
import { ApiError, asyncHandler, requireString } from '../lib/http.ts'
import { hashPassword, verifyPassword } from '../lib/password.ts'
import { rateLimit } from '../lib/rate-limit.ts'
import { SESSION_TTL_SECONDS, signSession } from '../lib/session.ts'
import { requireAdminSession } from '../middleware/auth.ts'
import { prisma } from '../prisma.ts'

export const authRouter = Router()

// Login dibatasi 10 percobaan / 5 menit per IP.
const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  message: 'Terlalu banyak percobaan login, coba lagi beberapa menit lagi',
})

// POST /api/admin/login { email, password }
authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { email?: unknown; password?: unknown }
    const email = requireString(body.email, 'email', { min: 3, max: 160 }).toLowerCase()
    const password = requireString(body.password, 'password', { min: 1, max: 200 })

    const admin = await prisma.admin.findUnique({ where: { email } })

    // Pesan error sama untuk email tidak ada maupun password salah.
    if (!admin || !(await verifyPassword(password, admin.passwordHash))) {
      throw new ApiError(401, 'Email atau password salah')
    }

    const { token, expiresAt } = signSession({
      sub: admin.id,
      email: admin.email,
      role: admin.role,
    })

    res.json({
      token,
      expiresAt,
      user: { id: admin.id, email: admin.email, role: admin.role },
      expiresIn: SESSION_TTL_SECONDS,
    })
  }),
)

// GET /api/admin/me — cek sesi login yang sedang dipakai.
authRouter.get(
  '/me',
  requireAdminSession,
  asyncHandler(async (req, res) => {
    const session = (req as Request & { admin?: { sub: number; email: string; role: string } }).admin!

    res.json({
      user: { id: session.sub, email: session.email, role: session.role },
    })
  }),
)

// POST /api/admin/password { currentPassword, newPassword }
// Admin yang sedang login mengganti passwordnya sendiri.
authRouter.post(
  '/password',
  requireAdminSession,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown }
    const currentPassword = requireString(body.currentPassword, 'currentPassword', {
      min: 1,
      max: 200,
    })
    const newPassword = requireString(body.newPassword, 'newPassword', { min: 8, max: 200 })

    const session = (req as Request & { admin?: { sub: number } }).admin!
    const admin = await prisma.admin.findUnique({ where: { id: session.sub } })
    if (!admin) throw new ApiError(404, 'Akun admin tidak ditemukan')

    if (!(await verifyPassword(currentPassword, admin.passwordHash))) {
      throw new ApiError(401, 'Password lama salah')
    }
    if (currentPassword === newPassword) {
      throw new ApiError(400, 'Password baru harus berbeda dari password lama')
    }

    await prisma.admin.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(newPassword) },
    })

    res.json({ ok: true, message: 'Password berhasil diperbarui' })
  }),
)
