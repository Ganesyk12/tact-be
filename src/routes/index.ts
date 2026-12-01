import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'
import { adminRouter } from './admin.ts'
import { authRouter } from './auth.ts'
import { botRouter } from './bot.ts'
import { cornerRouter } from './corner.ts'
import { galleryRouter } from './gallery.ts'
import { gamesRouter } from './games.ts'
import { newsRouter } from './news.ts'
import { profileRouter } from './profile.ts'
import { rekapRouter } from './rekap.ts'
import { siteRouter } from './site.ts'
import { timelineRouter } from './timeline.ts'
import { wallRouter } from './wall.ts'

export const apiRouter = Router()

// GET /api/health
apiRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const startedAt = performance.now()
    await prisma.$queryRaw`select 1`
    res.json({
      status: 'ok',
      database: 'up',
      latencyMs: Math.round(performance.now() - startedAt),
      time: new Date().toISOString(),
    })
  }),
)

// Konten publik
apiRouter.use(siteRouter)
apiRouter.use(profileRouter)
apiRouter.use(timelineRouter)
apiRouter.use(newsRouter)
apiRouter.use(cornerRouter)
apiRouter.use(rekapRouter)
apiRouter.use(galleryRouter)
apiRouter.use(botRouter)
apiRouter.use(wallRouter)
apiRouter.use(gamesRouter)

// Moderasi / admin
// Login (POST /admin/login) & sesi (GET /admin/me) dipasang lebih dulu,
// sisanya dilindungi requireAdmin di dalam adminRouter.
apiRouter.use('/admin', authRouter)
apiRouter.use('/admin', adminRouter)
