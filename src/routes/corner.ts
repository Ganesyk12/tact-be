import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const cornerRouter = Router()

// GET /api/corner — game, video, buku, arsip
cornerRouter.get(
  '/corner',
  asyncHandler(async (_req, res) => {
    const [games, videos, books, archives] = await Promise.all([
      prisma.game.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      prisma.video.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.book.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.archiveFile.findMany({ orderBy: { sortOrder: 'asc' } }),
    ])

    res.json({ games, videos, books, archives })
  }),
)
