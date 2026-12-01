import { Router } from 'express'
import { ApiError, asyncHandler, paginated, parsePagination, requireString } from '../lib/http.ts'
import { clearBannedWordsCache } from '../lib/moderation.ts'
import { requireAdmin } from '../middleware/auth.ts'
import { prisma } from '../prisma.ts'
import { adminEventRouter } from './adminEvent.ts'
import { adminEventCategoryRouter } from './adminEventCategory.ts'
import { adminNewsRouter } from './adminNews.ts'
import { adminPerformanceRouter } from './adminPerformance.ts'

export const adminRouter = Router()

adminRouter.use(requireAdmin)

// Kelola berita (CRUD)
adminRouter.use('/news', adminNewsRouter)

// Kelola rekap pertunjukan (CRUD)
adminRouter.use('/performance', adminPerformanceRouter)

// Master kategori event + agenda event (CRUD)
adminRouter.use('/event-category', adminEventCategoryRouter)
adminRouter.use('/event', adminEventRouter)

const WALL_STATUSES = ['pending', 'approved', 'rejected'] as const
type WallStatus = (typeof WALL_STATUSES)[number]

function assertStatus(value: unknown): WallStatus {
  if (typeof value !== 'string' || !WALL_STATUSES.includes(value as WallStatus)) {
    throw new ApiError(400, `status harus salah satu dari: ${WALL_STATUSES.join(', ')}`)
  }
  return value as WallStatus
}

// GET /api/admin/wall?status=pending&page=1
adminRouter.get(
  '/wall',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 20,
      maxLimit: 100,
    })
    const status = typeof req.query.status === 'string' ? req.query.status : 'pending'
    if (!WALL_STATUSES.includes(status as WallStatus)) assertStatus(status)

    const where = { status }
    const [items, total] = await Promise.all([
      prisma.wallMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.wallMessage.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// PATCH /api/admin/wall/:id { status }
adminRouter.patch(
  '/wall/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const status = assertStatus((req.body as { status?: unknown })?.status)

    const updated = await prisma.wallMessage.update({
      where: { id },
      data: { status, approvedAt: status === 'approved' ? new Date() : null },
    })

    res.json(updated)
  }),
)

// DELETE /api/admin/wall/:id
adminRouter.delete(
  '/wall/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    await prisma.wallMessage.delete({ where: { id } })
    res.status(204).end()
  }),
)

// GET /api/admin/banned-words
adminRouter.get(
  '/banned-words',
  asyncHandler(async (_req, res) => {
    const items = await prisma.bannedWord.findMany({ orderBy: { word: 'asc' } })
    res.json({ items })
  }),
)

// POST /api/admin/banned-words { word }
adminRouter.post(
  '/banned-words',
  asyncHandler(async (req, res) => {
    const word = requireString((req.body as { word?: unknown })?.word, 'word', {
      min: 1,
      max: 40,
    }).toLowerCase()

    const created = await prisma.bannedWord.create({ data: { word } })
    clearBannedWordsCache()
    res.status(201).json(created)
  }),
)

// DELETE /api/admin/banned-words/:id
adminRouter.delete(
  '/banned-words/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    await prisma.bannedWord.delete({ where: { id } })
    clearBannedWordsCache()
    res.status(204).end()
  }),
)

// GET /api/admin/stats
adminRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const [wallPending, wallApproved, wallRejected, news, scores, gallery] = await Promise.all([
      prisma.wallMessage.count({ where: { status: 'pending' } }),
      prisma.wallMessage.count({ where: { status: 'approved' } }),
      prisma.wallMessage.count({ where: { status: 'rejected' } }),
      prisma.newsPost.count(),
      prisma.gameScore.count(),
      prisma.galleryPhoto.count(),
    ])

    res.json({
      wall: { pending: wallPending, approved: wallApproved, rejected: wallRejected },
      news,
      scores,
      gallery,
    })
  }),
)
