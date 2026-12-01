import { createHash } from 'node:crypto'
import { Router } from 'express'
import { ApiError, asyncHandler, notFound, paginated, parsePagination, requireString } from '../lib/http.ts'
import { containsBannedWord, getBannedWords } from '../lib/moderation.ts'
import { rateLimit } from '../lib/rate-limit.ts'
import { prisma } from '../prisma.ts'

export const wallRouter = Router()

const HASH_SALT = process.env.IP_HASH_SALT ?? 'tact-wall'

function hashIp(ip: string | undefined): string | null {
  if (!ip) return null
  return createHash('sha256').update(`${HASH_SALT}:${ip}`).digest('hex').slice(0, 32)
}

// GET /api/wall?q=&page=1&limit=20 — hanya pesan approved
wallRouter.get(
  '/wall',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 20,
      maxLimit: 50,
    })
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const where = {
      status: 'approved',
      ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
    }

    const [items, total] = await Promise.all([
      prisma.wallMessage.findMany({
        where,
        select: { id: true, name: true, message: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.wallMessage.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// POST /api/wall { name, message }
wallRouter.post(
  '/wall',
  rateLimit({
    windowMs: 10 * 60_000,
    max: 5,
    message: 'Terlalu banyak mengirim pesan, coba lagi nanti',
  }),
  asyncHandler(async (req, res) => {
    const body = req.body as { name?: unknown; message?: unknown }
    const name = requireString(body?.name, 'Nama', { min: 2, max: 40 })
    const message = requireString(body?.message, 'Pesan', { min: 3, max: 500 })

    const banned = await getBannedWords()
    if (containsBannedWord(name, banned) || containsBannedWord(message, banned)) {
      throw new ApiError(422, 'Pesan mengandung kata yang tidak pantas')
    }

    const created = await prisma.wallMessage.create({
      data: {
        name,
        message,
        status: 'pending',
        ipHash: hashIp(req.ip),
        userAgent: req.header('user-agent')?.slice(0, 255) ?? null,
      },
      select: { id: true, status: true, createdAt: true },
    })

    res.status(201).json({
      message: 'Pesan terkirim dan menunggu moderasi',
      data: created,
    })
  }),
)

// GET /api/wall/:id
wallRouter.get(
  '/wall/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')

    const item = await prisma.wallMessage.findFirst({
      where: { id, status: 'approved' },
      select: { id: true, name: true, message: true, createdAt: true },
    })
    if (!item) throw notFound('Pesan')
    res.json(item)
  }),
)
