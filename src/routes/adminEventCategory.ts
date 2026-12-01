import { Router } from 'express'
import { ApiError, asyncHandler, pathParam, requireString } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

/**
 * Master kategori event.
 *
 * Dipakai tabel yang sama dengan kategori rekap (`rekap_categories`) dengan
 * penanda `scope = 'event'` — jadi tidak ada tabel master terpisah.
 */
export const adminEventCategoryRouter = Router()

const EVENT_SCOPE = 'event'

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

async function uniqueKey(base: string, ignoreId?: number): Promise<string | null> {
  const key = base || null
  if (!key) return null
  let candidate = key
  let n = 2
  for (;;) {
    const found = await prisma.rekapCategory.findUnique({ where: { key: candidate } })
    if (!found || found.id === ignoreId) return candidate
    candidate = `${key}-${n++}`
  }
}

// GET /api/admin/event-category
adminEventCategoryRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await prisma.rekapCategory.findMany({
      where: { scope: EVENT_SCOPE },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      include: { _count: { select: { events: true } } },
    })
    res.json({ items })
  }),
)

// POST /api/admin/event-category { label, key?, description? }
adminEventCategoryRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const label = requireString(body.label, 'label', { min: 2, max: 60 }).trim()
    const keyBase = typeof body.key === 'string' && body.key.trim() ? slugify(body.key) : slugify(label)
    const key = await uniqueKey(keyBase)
    const description = typeof body.description === 'string' ? body.description.trim() || null : null

    const max = await prisma.rekapCategory.aggregate({
      where: { scope: EVENT_SCOPE },
      _max: { sortOrder: true },
    })
    const created = await prisma.rekapCategory.create({
      data: {
        key,
        label,
        description,
        scope: EVENT_SCOPE,
        sortOrder: (max._max.sortOrder ?? 99) + 1,
        isPublished: body.isPublished === undefined ? true : Boolean(body.isPublished),
      },
      include: { _count: { select: { events: true } } },
    })

    res.status(201).json(created)
  }),
)

// PATCH /api/admin/event-category/:id
adminEventCategoryRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const existing = await prisma.rekapCategory.findUnique({ where: { id } })
    if (!existing || existing.scope !== EVENT_SCOPE) {
      throw new ApiError(404, 'Kategori event tidak ditemukan')
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const data: Record<string, unknown> = {}

    if (body.label !== undefined) {
      data.label = requireString(body.label, 'label', { min: 2, max: 60 }).trim()
    }
    if (body.key !== undefined) {
      data.key =
        typeof body.key === 'string' && body.key.trim()
          ? await uniqueKey(slugify(body.key), id)
          : null
    }
    if (body.description !== undefined) {
      data.description = typeof body.description === 'string' ? body.description.trim() || null : null
    }
    if (body.sortOrder !== undefined) {
      data.sortOrder = Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 0
    }
    if (body.isPublished !== undefined) data.isPublished = Boolean(body.isPublished)

    const updated = await prisma.rekapCategory.update({
      where: { id },
      data,
      include: { _count: { select: { events: true } } },
    })
    res.json(updated)
  }),
)

// DELETE /api/admin/event-category/:id — ditolak kalau masih dipakai event.
adminEventCategoryRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const existing = await prisma.rekapCategory.findUnique({
      where: { id },
      include: { _count: { select: { events: true } } },
    })
    if (!existing || existing.scope !== EVENT_SCOPE) {
      throw new ApiError(404, 'Kategori event tidak ditemukan')
    }
    if (existing._count.events > 0) {
      throw new ApiError(
        409,
        `Kategori masih dipakai ${existing._count.events} event. Pindahkan atau hapus eventnya dulu.`,
      )
    }
    await prisma.rekapCategory.delete({ where: { id } })
    res.status(204).end()
  }),
)
