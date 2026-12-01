import { Router } from 'express'
import { ApiError, asyncHandler, paginated, parsePagination, pathParam, requireString } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const adminNewsRouter = Router()

const NEWS_STATUSES = ['published', 'draft'] as const
type NewsStatus = (typeof NEWS_STATUSES)[number]

function assertStatus(value: unknown): NewsStatus {
  if (typeof value !== 'string' || !NEWS_STATUSES.includes(value as NewsStatus)) {
    throw new ApiError(400, `status harus salah satu dari: ${NEWS_STATUSES.join(', ')}`)
  }
  return value as NewsStatus
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

async function uniqueSlug(base: string, ignoreId?: number): Promise<string> {
  let slug = base || 'berita'
  let n = 2
  for (;;) {
    const found = await prisma.newsPost.findUnique({ where: { slug } })
    if (!found || found.id === ignoreId) return slug
    slug = `${base}-${n++}`
  }
}

function parseBody(value: unknown, field: string, { min = 1, max = 5000 } = {}): string {
  return requireString(value, field, { min, max })
}

function toDate(value: unknown, fallback?: Date): Date {
  if (typeof value === 'string' && value.trim()) {
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return d
  }
  return fallback ?? new Date()
}

const detailInclude = {
  tag: { select: { id: true, slug: true, label: true, color: true } },
  paragraphs: { orderBy: { sortOrder: 'asc' as const } },
}

// GET /api/admin/news?page=&limit=&status=&q=
adminNewsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 20,
      maxLimit: 100,
    })
    const status = typeof req.query.status === 'string' ? req.query.status : undefined
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const where = {
      ...(status && NEWS_STATUSES.includes(status as NewsStatus) ? { status } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' as const } },
              { slug: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.newsPost.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
        include: {
          tag: { select: { id: true, slug: true, label: true, color: true } },
          _count: { select: { paragraphs: true } },
        },
      }),
      prisma.newsPost.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// GET /api/admin/news/tags
adminNewsRouter.get(
  '/tags',
  asyncHandler(async (_req, res) => {
    const items = await prisma.newsTag.findMany({
      orderBy: { label: 'asc' },
      include: { _count: { select: { posts: true } } },
    })
    res.json({ items })
  }),
)

// POST /api/admin/news/tags { label, color? }
adminNewsRouter.post(
  '/tags',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { label?: unknown; color?: unknown }
    const label = parseBody(body.label, 'label', { min: 1, max: 60 }).trim()
    const slug = slugify(label)
    const color = typeof body.color === 'string' ? body.color : null
    const tag = await prisma.newsTag.upsert({
      where: { slug },
      update: { label, ...(color ? { color } : {}) },
      create: { slug, label, color },
    })
    res.status(201).json(tag)
  }),
)

// GET /api/admin/news/:id
adminNewsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const post = await prisma.newsPost.findUnique({ where: { id }, include: detailInclude })
    if (!post) throw new ApiError(404, 'Berita tidak ditemukan')
    res.json(post)
  }),
)

async function resolveTag(tagId: unknown, tagLabel: unknown): Promise<number | null> {
  if (tagId !== undefined && tagId !== null && tagId !== '') {
    const id = Number(tagId)
    if (!Number.isInteger(id)) throw new ApiError(400, 'tagId tidak valid')
    return id
  }
  if (typeof tagLabel === 'string' && tagLabel.trim()) {
    const label = tagLabel.trim()
    const slug = slugify(label)
    const tag = await prisma.newsTag.upsert({
      where: { slug },
      update: {},
      create: { slug, label },
    })
    return tag.id
  }
  return null
}

// POST /api/admin/news
adminNewsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const title = parseBody(body.title, 'title', { min: 3, max: 200 }).trim()
    const slugBase = typeof body.slug === 'string' && body.slug.trim() ? slugify(body.slug) : slugify(title)
    const slug = await uniqueSlug(slugBase)
    const paragraphs = Array.isArray(body.paragraphs)
      ? (body.paragraphs as unknown[]).map((p) => String(p).trim()).filter(Boolean)
      : []

    const post = await prisma.newsPost.create({
      data: {
        title,
        slug,
        excerpt: typeof body.excerpt === 'string' ? body.excerpt.trim() || null : null,
        coverUrl: typeof body.coverUrl === 'string' ? body.coverUrl.trim() || null : null,
        tagId: await resolveTag(body.tagId, body.tagLabel),
        status: body.status ? assertStatus(body.status) : 'draft',
        publishedAt: toDate(body.publishedAt),
        displayNumber: Number.isInteger(Number(body.displayNumber)) ? Number(body.displayNumber) : null,
        paragraphs: {
          create: paragraphs.map((text, i) => ({ body: text, sortOrder: i })),
        },
      },
      include: detailInclude,
    })

    res.status(201).json(post)
  }),
)

// PATCH /api/admin/news/:id
adminNewsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const existing = await prisma.newsPost.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'Berita tidak ditemukan')

    const body = (req.body ?? {}) as Record<string, unknown>
    const data: Record<string, unknown> = {}

    if (body.title !== undefined) {
      const title = parseBody(body.title, 'title', { min: 3, max: 200 }).trim()
      data.title = title
      const slugBase =
        typeof body.slug === 'string' && body.slug.trim() ? slugify(body.slug) : slugify(title)
      data.slug = await uniqueSlug(slugBase, id)
    } else if (typeof body.slug === 'string' && body.slug.trim()) {
      data.slug = await uniqueSlug(slugify(body.slug), id)
    }

    if (body.excerpt !== undefined) {
      data.excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim() || null : null
    }
    if (body.coverUrl !== undefined) {
      data.coverUrl = typeof body.coverUrl === 'string' ? body.coverUrl.trim() || null : null
    }
    if (body.status !== undefined) data.status = assertStatus(body.status)
    if (body.publishedAt !== undefined) data.publishedAt = toDate(body.publishedAt, existing.publishedAt)
    if (body.displayNumber !== undefined) {
      data.displayNumber = Number.isInteger(Number(body.displayNumber))
        ? Number(body.displayNumber)
        : null
    }
    if (body.tagId !== undefined || body.tagLabel !== undefined) {
      data.tagId = await resolveTag(body.tagId, body.tagLabel)
    }

    if (Array.isArray(body.paragraphs)) {
      const paragraphs = (body.paragraphs as unknown[]).map((p) => String(p).trim()).filter(Boolean)
      await prisma.newsParagraph.deleteMany({ where: { postId: id } })
      data.paragraphs = { create: paragraphs.map((text, i) => ({ body: text, sortOrder: i })) }
    }

    const post = await prisma.newsPost.update({ where: { id }, data, include: detailInclude })
    res.json(post)
  }),
)

// DELETE /api/admin/news/:id
adminNewsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    await prisma.newsPost.delete({ where: { id } })
    res.status(204).end()
  }),
)
