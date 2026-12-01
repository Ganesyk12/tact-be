import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const timelineRouter = Router()

// GET /api/timeline
timelineRouter.get(
  '/timeline',
  asyncHandler(async (_req, res) => {
    const items = await prisma.timelineEvent.findMany({ orderBy: { sortOrder: 'asc' } })
    res.json({ items })
  }),
)
