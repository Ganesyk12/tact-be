import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const profileRouter = Router()

// GET /api/profile — seluruh data profil + rekap + event
profileRouter.get(
  '/profile',
  asyncHandler(async (_req, res) => {
    const [bio, biodata, funfacts, journey, rekapStats, setlists, events] = await Promise.all([
      prisma.profileBio.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.biodataItem.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.funfact.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.journeyMilestone.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.rekapStat.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.setlist.findMany({
        where: { isPublished: true },
        include: { details: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.event.findMany({
        where: { isPublished: true },
        orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
        include: {
          category: { select: { id: true, key: true, label: true } },
          performance: {
            select: {
              id: true,
              name: true,
              stageType: true,
              performedAt: true,
              category: { select: { key: true, label: true } },
              setlist: { select: { id: true, title: true } },
            },
          },
        },
      }),
    ])

    res.json({
      bio,
      biodata,
      funfacts,
      journey,
      rekap: { stats: rekapStats, setlists },
      events,
    })
  }),
)

// GET /api/profile/setlists
profileRouter.get(
  '/profile/setlists',
  asyncHandler(async (_req, res) => {
    const setlists = await prisma.setlist.findMany({
      where: { isPublished: true },
      include: { details: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    })
    res.json({ items: setlists })
  }),
)

// GET /api/events?upcoming=1
profileRouter.get(
  '/events',
  asyncHandler(async (req, res) => {
    const upcoming = req.query.upcoming === '1' || req.query.upcoming === 'true'
    const events = await prisma.event.findMany({
      where: {
        isPublished: true,
        ...(upcoming ? { startsAt: { gte: new Date() } } : {}),
      },
      orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      include: {
        category: { select: { id: true, key: true, label: true } },
        performance: {
          select: {
            id: true,
            name: true,
            stageType: true,
            performedAt: true,
            category: { select: { key: true, label: true } },
            setlist: { select: { id: true, title: true } },
          },
        },
      },
    })
    res.json({ items: events })
  }),
)

// GET /api/event-performances — kartu event (satu performance = satu tipe event)
// Semua sesi/jadwalnya ada di relasi `events` (start & end date per sesi).
profileRouter.get(
  '/event-performances',
  asyncHandler(async (_req, res) => {
    const items = await prisma.performance.findMany({
      where: {
        isPublished: true,
        note: { not: null },
        category: { scope: 'event', isPublished: true },
      },
      orderBy: [{ sortOrder: 'asc' }, { performedAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      include: {
        category: { select: { id: true, key: true, label: true } },
        events: {
          where: { isPublished: true },
          orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
          select: {
            id: true,
            title: true,
            imageUrl: true,
            startsAt: true,
            endsAt: true,
            location: true,
          },
        },
      },
    })

    res.json({ items })
  }),
)
