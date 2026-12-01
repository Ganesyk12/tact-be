import { Router } from 'express'
import { ApiError, asyncHandler, paginated, parsePagination, pathParam, requireString } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const adminEventRouter = Router()

const detailInclude = {
  category: { select: { id: true, key: true, label: true, scope: true } },
  performance: {
    select: {
      id: true,
      name: true,
      stageType: true,
      performedAt: true,
      section: true,
      category: { select: { id: true, key: true, label: true } },
      setlist: { select: { id: true, title: true } },
    },
  },
} as const

function optionalString(value: unknown, max = 300): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

function toDate(value: unknown): Date | null {
  if (typeof value === 'string' && value.trim()) {
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return d
  }
  return null
}

function toId(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, `${field} tidak valid`)
  return id
}

async function assertCategory(categoryId: number): Promise<void> {
  const category = await prisma.rekapCategory.findUnique({ where: { id: categoryId } })
  if (!category || category.scope !== 'event') {
    throw new ApiError(400, 'Kategori event tidak ditemukan')
  }
}

// GET /api/admin/event/meta — kategori event + daftar performance untuk form
adminEventRouter.get(
  '/meta',
  asyncHandler(async (_req, res) => {
    const [categories, performances] = await Promise.all([
      prisma.rekapCategory.findMany({
        where: { scope: 'event' },
        orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
        include: { _count: { select: { events: true } } },
      }),
      prisma.performance.findMany({
        orderBy: [{ performedAt: { sort: 'desc', nulls: 'last' } }],
        take: 300,
        select: {
          id: true,
          name: true,
          stageType: true,
          performedAt: true,
          section: true,
          category: { select: { key: true, label: true } },
          setlist: { select: { title: true } },
        },
      }),
    ])

    res.json({
      categories,
      performances: performances.map((p) => ({
        id: p.id,
        label: [
          p.performedAt ? p.performedAt.toISOString().slice(0, 10) : null,
          p.category.label,
          p.name ?? p.stageType ?? p.setlist?.title ?? `#${p.id}`,
        ]
          .filter(Boolean)
          .join(' — '),
      })),
    })
  }),
)

// GET /api/admin/event?page=&limit=&category=&q=
adminEventRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 20,
      maxLimit: 100,
    })
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : ''
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const where = {
      ...(category
        ? /^\d+$/.test(category)
          ? { categoryId: Number(category) }
          : { category: { key: category } }
        : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' as const } },
              { location: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.event.findMany({
        where,
        orderBy: [{ startsAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
        skip,
        take,
        include: detailInclude,
      }),
      prisma.event.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// GET /api/admin/event/:id
adminEventRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const item = await prisma.event.findUnique({ where: { id }, include: detailInclude })
    if (!item) throw new ApiError(404, 'Event tidak ditemukan')
    res.json(item)
  }),
)

// POST /api/admin/event
adminEventRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const title = requireString(body.title, 'title', { min: 3, max: 200 }).trim()
    const categoryId = toId(body.categoryId, 'categoryId')
    if (!categoryId) throw new ApiError(400, 'categoryId wajib diisi')
    await assertCategory(categoryId)

    const created = await prisma.event.create({
      data: {
        categoryId,
        title,
        imageUrl: optionalString(body.imageUrl, 300),
        startsAt: toDate(body.startsAt),
        endsAt: toDate(body.endsAt),
        location: optionalString(body.location),
        isPublished: body.isPublished === undefined ? true : Boolean(body.isPublished),
        performanceId: toId(body.performanceId, 'performanceId'),
      },
      include: detailInclude,
    })

    res.status(201).json(created)
  }),
)

// PATCH /api/admin/event/:id
adminEventRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const existing = await prisma.event.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'Event tidak ditemukan')

    const body = (req.body ?? {}) as Record<string, unknown>
    const data: Record<string, unknown> = {}

    if (body.title !== undefined) {
      data.title = requireString(body.title, 'title', { min: 3, max: 200 }).trim()
    }
    if (body.categoryId !== undefined) {
      const categoryId = toId(body.categoryId, 'categoryId')
      if (!categoryId) throw new ApiError(400, 'categoryId wajib diisi')
      await assertCategory(categoryId)
      data.categoryId = categoryId
    }
    if (body.imageUrl !== undefined) data.imageUrl = optionalString(body.imageUrl, 300)
    if (body.startsAt !== undefined) data.startsAt = toDate(body.startsAt)
    if (body.endsAt !== undefined) data.endsAt = toDate(body.endsAt)
    if (body.location !== undefined) data.location = optionalString(body.location)
    if (body.isPublished !== undefined) data.isPublished = Boolean(body.isPublished)
    if (body.performanceId !== undefined) data.performanceId = toId(body.performanceId, 'performanceId')

    const updated = await prisma.event.update({ where: { id }, data, include: detailInclude })
    res.json(updated)
  }),
)

// DELETE /api/admin/event/:id
adminEventRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    await prisma.event.delete({ where: { id } })
    res.status(204).end()
  }),
)
