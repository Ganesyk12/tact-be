import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const timelineRouter = Router()

// GET /api/timeline
timelineRouter.get(
  '/timeline',
  asyncHandler(async (_req, res) => {
    const items = await prisma.timelineEvent.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        // Momen timeline bisa tertaut ke baris rekap (performance).
        performance: {
          select: {
            id: true,
            name: true,
            stageType: true,
            performedAt: true,
            section: true,
            category: { select: { key: true, label: true } },
            setlist: { select: { id: true, title: true } },
          },
        },
      },
    })
    res.json({ items })
  }),
)
