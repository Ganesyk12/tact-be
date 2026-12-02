import { Router } from 'express'
import type { Prisma } from '@prisma/client'
import { asyncHandler, paginated, parsePagination, pathParam } from '../lib/http.ts'
import { prisma } from '../prisma.ts'
import { PERFORMANCE_THEATER_TYPES } from './adminPerformance.ts'

export const rekapRouter = Router()

// Label & urutan sub-tabel (section) per kategori rekap.
const SECTION_META: Record<string, { key: string; label: string }[]> = {
  show: [
    { key: 'theater', label: 'Theater Show' },
    { key: 'backdancer', label: 'Backdancers' },
    { key: 'special', label: 'Special & Bonus Song' },
  ],
  live: [
    { key: 'idn-live', label: 'Live & IDN Live' },
    { key: 'event-ofc', label: 'Event OFC' },
  ],
  offair: [
    { key: 'offair', label: 'Off Air' },
    { key: 'onair', label: 'On Air' },
  ],
  konser: [{ key: 'concert', label: 'Konser' }],
}

const performanceInclude = {
  setlist: { select: { id: true, title: true } },
  songs: {
    orderBy: { sortOrder: 'asc' },
    include: { song: { select: { id: true, title: true } } },
  },
  members: {
    include: { member: { select: { id: true, name: true } } },
  },
  _count: { select: { events: true, timelineEvents: true } },
} satisfies Prisma.PerformanceInclude

type PerformanceRow = Prisma.PerformanceGetPayload<{ include: typeof performanceInclude }>

function serialize(p: PerformanceRow) {
  return {
    id: p.id,
    section: p.section,
    theaterType: p.theaterType,
    name: p.name,
    stageType: p.stageType,
    performedAt: p.performedAt,
    endDate: p.endDate,
    location: p.location,
    channel: p.channel,
    note: p.note,
    sortOrder: p.sortOrder,
    setlist: p.setlist ? { id: p.setlist.id, title: p.setlist.title } : null,
    setlistLabel: p.setlistLabel,
    songs: p.songs.map((s) => ({ id: s.song.id, title: s.song.title, role: s.role })),
    members: p.members.map((m) => ({ id: m.member.id, name: m.member.name })),
    // Berapa event & timeline yang tertaut ke performance ini
    linked: { events: p._count.events, timeline: p._count.timelineEvents },
  }
}

function serializeCategory(c: {
  id: number
  key: string | null
  label: string
  description: string | null
  sourcePdf: string | null
  archiveFiles: { key: string; label: string; fileUrl: string }[]
}) {
  return {
    id: c.id,
    // Kategori rekap selalu punya key (kategori event tidak, tapi tidak
    // pernah ikut ke endpoint ini).
    key: c.key ?? '',
    label: c.label,
    description: c.description,
    sourcePdf: c.sourcePdf,
    archive: c.archiveFiles.map((a) => ({
      key: a.key,
      label: a.label,
      fileUrl: a.fileUrl,
    })),
  }
}

// GET /api/rekap — daftar kategori rekap (Show, Live, Off Air, Konser)
rekapRouter.get(
  '/rekap',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.rekapCategory.findMany({
      // Hanya kategori rekap (scope "rekap"); kategori event (scope "event")
      // tidak boleh muncul di halaman rekap publik.
      where: { isPublished: true, scope: 'rekap' },
      orderBy: { sortOrder: 'asc' },
      include: {
        archiveFiles: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { performances: true } },
      },
    })

    // Rincian jumlah show per jenis teater (Theater / Theater FX / Theater Sementara).
    const showCategory = categories.find((c) => c.key === 'show')
    const theaterCounts = new Map<string, number>()
    if (showCategory) {
      const grouped = await prisma.performance.groupBy({
        by: ['theaterType'],
        where: { categoryId: showCategory.id, theaterType: { not: null } },
        _count: { _all: true },
      })
      for (const row of grouped) {
        if (row.theaterType) theaterCounts.set(row.theaterType, row._count._all)
      }
    }

    res.json({
      categories: categories.map((c) => ({
        ...serializeCategory(c),
        total: c._count.performances,
        sections: SECTION_META[c.key ?? ''] ?? [],
        theaterTypes:
          c.key === 'show'
            ? PERFORMANCE_THEATER_TYPES.map((type) => ({
                type,
                count: theaterCounts.get(type) ?? 0,
              }))
            : [],
      })),
    })
  }),
)

type PerfWithCategory = PerformanceRow & { category: { key: string; label: string } }

function scheduleTitle(key: string, p: PerformanceRow): { title: string; subtitle: string } {
  switch (key) {
    case 'show':
      return {
        title: p.setlist?.title || p.setlistLabel || 'Theater Show',
        subtitle: p.stageType ?? (p.section === 'backdancer' ? 'Backdancers' : ''),
      }
    case 'live':
      return { title: p.name ?? 'Live', subtitle: p.channel ?? '' }
    case 'offair':
      return { title: p.name ?? 'Off Air', subtitle: p.stageType ?? '' }
    case 'konser':
      return { title: p.name ?? 'Konser', subtitle: '' }
    default:
      return { title: p.name ?? p.stageType ?? 'Event', subtitle: '' }
  }
}

function serializeSchedule(p: PerfWithCategory) {
  const { title, subtitle } = scheduleTitle(p.category.key, p)
  return {
    id: p.id,
    category: p.category.key,
    categoryLabel: p.category.label,
    section: p.section,
    date: p.performedAt,
    endDate: p.endDate,
    title,
    subtitle,
    location: p.location,
    channel: p.channel,
    setlist: p.setlist ? { id: p.setlist.id, title: p.setlist.title } : null,
    songs: p.songs.map((s) => s.song.title),
    memberCount: p.members.length,
  }
}

const scheduleInclude = {
  ...performanceInclude,
  category: { select: { key: true, label: true } },
} satisfies Prisma.PerformanceInclude

// GET /api/schedule/years — tahun yang punya data + jumlahnya
rekapRouter.get(
  '/schedule/years',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.performance.findMany({
      where: { isPublished: true, performedAt: { not: null } },
      select: { performedAt: true },
    })
    const counts = new Map<number, number>()
    for (const r of rows) {
      const year = r.performedAt!.getUTCFullYear()
      counts.set(year, (counts.get(year) ?? 0) + 1)
    }
    const years = [...counts.entries()]
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => b.year - a.year)
    res.json({ years })
  }),
)

// GET /api/schedule?year=&month=&category= — event pada satu bulan
rekapRouter.get(
  '/schedule',
  asyncHandler(async (req, res) => {
    const now = new Date()
    const year = Number(req.query.year) || now.getUTCFullYear()
    const month = Number(req.query.month) || now.getUTCMonth() + 1
    const category = typeof req.query.category === 'string' ? req.query.category : undefined

    const start = new Date(Date.UTC(year, month - 1, 1))
    const end = new Date(Date.UTC(year, month, 1))

    const rows = (await prisma.performance.findMany({
      where: {
        isPublished: true,
        performedAt: { gte: start, lt: end },
        ...(category ? { category: { key: category } } : {}),
      },
      orderBy: [{ performedAt: 'asc' }, { sortOrder: 'asc' }],
      include: scheduleInclude,
    })) as PerfWithCategory[]

    res.json({
      year,
      month,
      events: rows.map(serializeSchedule),
    })
  }),
)

// GET /api/rekap/:key — meta kategori + daftar section (tanpa baris data)
//   ?section=<key>&page=&limit=  → satu section dengan paginasi
rekapRouter.get(
  '/rekap/:key',
  asyncHandler(async (req, res) => {
    const key = pathParam(req.params.key)
    const category = await prisma.rekapCategory.findUnique({
      where: { key },
      include: { archiveFiles: { orderBy: { sortOrder: 'asc' } } },
    })

    if (!category || !category.isPublished || category.scope !== 'rekap') {
      res.status(404).json({ error: { message: `Rekap "${key}" tidak ditemukan` } })
      return
    }

    const meta = SECTION_META[category.key ?? ''] ?? []
    const grouped = await prisma.performance.groupBy({
      by: ['section'],
      where: { categoryId: category.id, isPublished: true },
      _count: { _all: true },
    })
    const counts = new Map(grouped.map((g) => [g.section, g._count._all]))
    const sections = meta
      .map((m) => ({ ...m, total: counts.get(m.key) ?? 0 }))
      .filter((m) => m.total > 0)

    const sectionKey = typeof req.query.section === 'string' ? req.query.section : undefined

    if (!sectionKey) {
      res.json({
        category: serializeCategory(category),
        total: sections.reduce((sum, s) => sum + s.total, 0),
        sections,
      })
      return
    }

    const section = sections.find((s) => s.key === sectionKey)
    if (!section) {
      res.status(404).json({ error: { message: `Section "${sectionKey}" tidak ditemukan` } })
      return
    }

    const { page, limit, skip, take } = parsePagination(req.query, {
      defaultLimit: 25,
      maxLimit: 100,
    })
    const where = { categoryId: category.id, isPublished: true, section: sectionKey }

    const [total, rows] = await Promise.all([
      prisma.performance.count({ where }),
      prisma.performance.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { performedAt: 'asc' }],
        skip,
        take,
        include: performanceInclude,
      }),
    ])

    res.json({
      category: serializeCategory(category),
      section,
      items: rows.map(serialize),
      meta: paginated([], total, page, limit).meta,
    })
  }),
)
