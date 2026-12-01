import { Router } from 'express'
import { asyncHandler, pathParam } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const galleryRouter = Router()

// GET /api/gallery — kategori + foto (terbaru dulu)
galleryRouter.get(
  '/gallery',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.galleryCategory.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        photos: {
          where: { isVisible: true },
          orderBy: { sortOrder: 'desc' },
        },
      },
    })

    const total = await prisma.galleryPhoto.count({ where: { isVisible: true } })
    res.json({ categories, total })
  }),
)

// GET /api/gallery/:key
galleryRouter.get(
  '/gallery/:key',
  asyncHandler(async (req, res) => {
    const category = await prisma.galleryCategory.findUnique({
      where: { key: pathParam(req.params.key) },
      include: {
        photos: { where: { isVisible: true }, orderBy: { sortOrder: 'desc' } },
      },
    })
    if (!category) {
      res.status(404).json({ error: { message: 'Kategori galeri tidak ditemukan' } })
      return
    }
    res.json(category)
  }),
)
