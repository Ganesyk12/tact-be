import { Router } from 'express'
import { asyncHandler } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const siteRouter = Router()

// GET /api/site — identitas situs, navigasi, sosial, hashtag
siteRouter.get(
  '/site',
  asyncHandler(async (_req, res) => {
    const [settings, nav, socials, hashtags] = await Promise.all([
      prisma.siteSetting.findUnique({ where: { id: 1 } }),
      prisma.navItem.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.socialLink.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.hashtag.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
    ])

    res.json({
      settings,
      nav,
      socials,
      hashtags,
      footerHashtags: hashtags.filter((tag) => tag.showInFooter),
    })
  }),
)
