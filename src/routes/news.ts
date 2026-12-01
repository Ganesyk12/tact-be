import { Router } from 'express'
import { asyncHandler, notFound, paginated, parsePagination, pathParam } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const newsRouter = Router()

const listSelect = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  coverUrl: true,
  publishedAt: true,
  displayNumber: true,
  views: true,
  tag: { select: { slug: true, label: true, color: true } },
} as const

// GET /api/news/tags
newsRouter.get(
  '/news/tags',
  asyncHandler(async (_req, res) => {
    const items = await prisma.newsTag.findMany({ orderBy: { label: 'asc' } })
    res.json({ items })
  }),
)

// GET /api/news?page=1&limit=9&tag=show&q=trisha
newsRouter.get(
  '/news',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 9,
    })
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const where = {
      status: 'published',
      ...(tag ? { tag: { slug: tag } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' as const } },
              { excerpt: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.newsPost.findMany({
        where,
        select: listSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      prisma.newsPost.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// GET /api/news/:slug — detail + paragraf + berita terkait
newsRouter.get(
  '/news/:slug',
  asyncHandler(async (req, res) => {
    const slug = pathParam(req.params.slug)
    const post = await prisma.newsPost.findFirst({
      where: { slug, status: 'published' },
      include: {
        tag: { select: { slug: true, label: true, color: true } },
        paragraphs: { orderBy: { sortOrder: 'asc' } },
      },
    })
    if (!post) throw notFound('Berita')

    // Berita terkait: utamakan yang tag sama, lalu lengkapi dengan berita
    // terbaru lainnya. Tanpa langkah kedua, berita dengan tag unik
    // (mis. Merch/Event) bisa jadi tidak punya saran sama sekali.
    const RELATED_TAKE = 6

    const sameTag = post.tagId
      ? await prisma.newsPost.findMany({
          where: { slug: { not: slug }, status: 'published', tagId: post.tagId },
          select: listSelect,
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          take: RELATED_TAKE,
        })
      : []

    let related = sameTag

    if (related.length < RELATED_TAKE) {
      const picked = related.map((item) => item.slug)
      const fillers = await prisma.newsPost.findMany({
        where: {
          status: 'published',
          slug: picked.length ? { not: slug, notIn: picked } : { not: slug },
        },
        select: listSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: RELATED_TAKE - related.length,
      })
      related = [...related, ...fillers]
    }

    // Hitungan view tidak perlu menahan response
    void prisma.newsPost
      .update({ where: { id: post.id }, data: { views: { increment: 1 } } })
      .catch(() => {})

    res.json({ ...post, related })
  }),
)
