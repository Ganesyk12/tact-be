import { Router } from 'express'
import { ApiError, asyncHandler, notFound, pathParam, requireString } from '../lib/http.ts'
import { rateLimit } from '../lib/rate-limit.ts'
import { prisma } from '../prisma.ts'

export const gamesRouter = Router()

// GET /api/games
gamesRouter.get(
  '/games',
  asyncHandler(async (_req, res) => {
    const items = await prisma.game.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    })
    res.json({ items })
  }),
)

// GET /api/games/:slug/scores?limit=10
gamesRouter.get(
  '/games/:slug/scores',
  asyncHandler(async (req, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10))
    const game = await prisma.game.findUnique({ where: { slug: pathParam(req.params.slug) } })
    if (!game) throw notFound('Game')

    const items = await prisma.gameScore.findMany({
      where: { gameId: game.id },
      orderBy: [{ score: 'desc' }, { playedAt: 'asc' }],
      take: limit,
      select: { id: true, playerName: true, score: true, playedAt: true },
    })

    res.json({ game: { slug: game.slug, title: game.title }, items })
  }),
)

// POST /api/games/:slug/scores { playerName, score }
gamesRouter.post(
  '/games/:slug/scores',
  rateLimit({ windowMs: 60_000, max: 20 }),
  asyncHandler(async (req, res) => {
    const game = await prisma.game.findUnique({ where: { slug: pathParam(req.params.slug) } })
    if (!game) throw notFound('Game')

    const body = req.body as { playerName?: unknown; score?: unknown }
    const playerName = requireString(body?.playerName, 'Nama pemain', { min: 2, max: 30 })
    const score = Number(body?.score)
    if (!Number.isFinite(score) || score < 0 || score > 1_000_000_000) {
      throw new ApiError(400, 'Score tidak valid')
    }

    const created = await prisma.gameScore.create({
      data: { gameId: game.id, playerName, score: Math.round(score) },
      select: { id: true, playerName: true, score: true, playedAt: true },
    })

    res.status(201).json({ data: created })
  }),
)
