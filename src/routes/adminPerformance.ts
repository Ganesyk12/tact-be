import { Router } from 'express'
import { ApiError, asyncHandler, paginated, parsePagination, pathParam, requireString } from '../lib/http.ts'
import { prisma } from '../prisma.ts'

export const adminPerformanceRouter = Router()

/** Section yang dipakai di rekap (lihat prisma/data/rekap.json). */
export const PERFORMANCE_SECTIONS = [
  'backdancer',
  'theater',
  'special',
  'offair',
  'onair',
  'idn-live',
  'event-ofc',
  'concert',
] as const

/** Jenis teater untuk penampilan show (category "show"). */
export const PERFORMANCE_THEATER_TYPES = ['theater', 'theater-fx', 'theater-temp'] as const

export const PERFORMANCE_SONG_ROLES = ['main', 'unit', 'bonus', 'encore'] as const

function assertSection(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !PERFORMANCE_SECTIONS.includes(value as (typeof PERFORMANCE_SECTIONS)[number])) {
    throw new ApiError(400, `section harus salah satu dari: ${PERFORMANCE_SECTIONS.join(', ')}`)
  }
  return value
}

function assertTheaterType(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (
    typeof value !== 'string' ||
    !PERFORMANCE_THEATER_TYPES.includes(value as (typeof PERFORMANCE_THEATER_TYPES)[number])
  ) {
    throw new ApiError(400, `theaterType harus salah satu dari: ${PERFORMANCE_THEATER_TYPES.join(', ')}`)
  }
  return value
}

function assertRole(value: unknown): string {
  const role = typeof value === 'string' && value.trim() ? value.trim() : 'main'
  if (!PERFORMANCE_SONG_ROLES.includes(role as (typeof PERFORMANCE_SONG_ROLES)[number])) {
    throw new ApiError(400, `role lagu harus salah satu dari: ${PERFORMANCE_SONG_ROLES.join(', ')}`)
  }
  return role
}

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

const detailInclude = {
  category: { select: { id: true, key: true, label: true } },
  setlist: { select: { id: true, title: true } },
  songs: {
    orderBy: { sortOrder: 'asc' as const },
    include: { song: { select: { id: true, title: true } } },
  },
  members: {
    orderBy: { member: { name: 'asc' as const } },
    include: { member: { select: { id: true, name: true } } },
  },
  _count: { select: { events: true, timelineEvents: true } },
}

type SongInput = { songId?: number; title?: string; role: string }
type MemberInput = { memberId?: number; name?: string }

function parseSongs(value: unknown): SongInput[] {
  if (!Array.isArray(value)) return []
  const seenIds = new Set<number>()
  const seenTitles = new Set<string>()
  const out: SongInput[] = []
  for (const raw of value) {
    const item = (raw ?? {}) as { songId?: unknown; title?: unknown; role?: unknown }
    const role = assertRole(item.role)
    const songId = toId(item.songId, 'songId')
    if (songId) {
      if (seenIds.has(songId)) continue
      seenIds.add(songId)
      out.push({ songId, role })
      continue
    }

    const title = optionalString(item.title, 200)
    if (!title) continue
    const key = title.toLowerCase()
    if (seenTitles.has(key)) continue
    seenTitles.add(key)
    out.push({ title, role })
  }
  return out
}

function parseMembers(value: unknown): MemberInput[] {
  if (!Array.isArray(value)) return []
  const seenIds = new Set<number>()
  const seenNames = new Set<string>()
  const out: MemberInput[] = []
  for (const raw of value) {
    const item = (raw ?? {}) as { memberId?: unknown; name?: unknown }
    const memberId = toId(item.memberId, 'memberId')
    if (memberId) {
      if (seenIds.has(memberId)) continue
      seenIds.add(memberId)
      out.push({ memberId })
      continue
    }

    const name = optionalString(item.name, 120)
    if (!name) continue
    const key = name.toLowerCase()
    if (seenNames.has(key)) continue
    seenNames.add(key)
    out.push({ name })
  }
  return out
}

type ResolvedSong = { songId: number; role: string }
type ResolvedMember = { memberId: number }

/** Cari lagu berdasarkan judul (case-insensitive); buat baru kalau belum ada. */
async function resolveSongs(songs: SongInput[]): Promise<ResolvedSong[]> {
  const out: ResolvedSong[] = []
  for (const song of songs) {
    if (song.songId) {
      out.push({ songId: song.songId, role: song.role })
      continue
    }
    if (!song.title) continue

    const existing = await prisma.song.findFirst({
      where: { title: { equals: song.title, mode: 'insensitive' } },
      select: { id: true },
    })
    const row = existing ?? (await prisma.song.create({ data: { title: song.title } }))
    out.push({ songId: row.id, role: song.role })
  }
  return out
}

/** Cari member berdasarkan nama; buat baru kalau belum ada. */
async function resolveMembers(members: MemberInput[]): Promise<ResolvedMember[]> {
  const out: ResolvedMember[] = []
  for (const member of members) {
    if (member.memberId) {
      out.push({ memberId: member.memberId })
      continue
    }
    if (!member.name) continue

    const existing = await prisma.member.findFirst({
      where: { name: { equals: member.name, mode: 'insensitive' } },
      select: { id: true },
    })
    const row = existing ?? (await prisma.member.create({ data: { name: member.name } }))
    out.push({ memberId: row.id })
  }
  return out
}

// GET /api/admin/performance/meta — referensi untuk form
adminPerformanceRouter.get(
  '/meta',
  asyncHandler(async (_req, res) => {
    const [categories, setlists, songs, members, sections] = await Promise.all([
      prisma.rekapCategory.findMany({
        where: { scope: 'rekap' },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, key: true, label: true },
      }),
      prisma.setlist.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, title: true } }),
      prisma.song.findMany({ orderBy: { title: 'asc' }, select: { id: true, title: true } }),
      prisma.member.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      Promise.resolve(PERFORMANCE_SECTIONS),
    ])
    res.json({ categories, setlists, songs, members, sections })
  }),
)

// GET /api/admin/performance?page=&limit=&category=&section=&q=
adminPerformanceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, take } = parsePagination(req.query as Record<string, unknown>, {
      defaultLimit: 20,
      maxLimit: 100,
    })
    const categoryKey = typeof req.query.category === 'string' ? req.query.category.trim() : ''
    const section = typeof req.query.section === 'string' ? req.query.section.trim() : ''
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const where = {
      ...(categoryKey ? { category: { key: categoryKey } } : {}),
      ...(section ? { section } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' as const } },
              { stageType: { contains: q, mode: 'insensitive' as const } },
              { location: { contains: q, mode: 'insensitive' as const } },
              { channel: { contains: q, mode: 'insensitive' as const } },
              { setlistLabel: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.performance.findMany({
        where,
        orderBy: [{ performedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
        skip,
        take,
        include: detailInclude,
      }),
      prisma.performance.count({ where }),
    ])

    res.json(paginated(items, total, page, limit))
  }),
)

// GET /api/admin/performance/:id
adminPerformanceRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const item = await prisma.performance.findUnique({ where: { id }, include: detailInclude })
    if (!item) throw new ApiError(404, 'Performance tidak ditemukan')
    res.json(item)
  }),
)

// POST /api/admin/performance
adminPerformanceRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const categoryId = toId(body.categoryId, 'categoryId')
    if (!categoryId) throw new ApiError(400, 'categoryId wajib diisi')

    const songs = await resolveSongs(parseSongs(body.songs))
    const members = await resolveMembers(parseMembers(body.members))
    const section = assertSection(body.section)

    // sort_order tidak diisi manual dari form: otomatis lanjut dari urutan terakhir
    // pada kategori + section yang sama.
    let sortOrder: number | null = Number.isInteger(Number(body.sortOrder))
      ? Number(body.sortOrder)
      : null
    if (sortOrder === null) {
      const last = await prisma.performance.findFirst({
        where: { categoryId, section },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      })
      sortOrder = (last?.sortOrder ?? 0) + 1
    }

    const created = await prisma.performance.create({
      data: {
        categoryId,
        section,
        theaterType: assertTheaterType(body.theaterType),
        name: optionalString(body.name, 200),
        stageType: optionalString(body.stageType, 120),
        performedAt: toDate(body.performedAt),
        endDate: toDate(body.endDate),
        location: optionalString(body.location),
        channel: optionalString(body.channel),
        note: optionalString(body.note, 1000),
        setlistId: toId(body.setlistId, 'setlistId'),
        setlistLabel: optionalString(body.setlistLabel, 200),
        sortOrder,
        isPublished: body.isPublished === undefined ? true : Boolean(body.isPublished),
        songs: { create: songs.map((s, i) => ({ songId: s.songId, role: s.role, sortOrder: i })) },
        members: { create: members.map((m) => ({ memberId: m.memberId })) },
      },
      include: detailInclude,
    })

    res.status(201).json(created)
  }),
)

// PATCH /api/admin/performance/:id
adminPerformanceRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    const existing = await prisma.performance.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'Performance tidak ditemukan')

    const body = (req.body ?? {}) as Record<string, unknown>
    const data: Record<string, unknown> = {}

    if (body.categoryId !== undefined) {
      const categoryId = toId(body.categoryId, 'categoryId')
      if (!categoryId) throw new ApiError(400, 'categoryId wajib diisi')
      data.categoryId = categoryId
    }
    if (body.section !== undefined) data.section = assertSection(body.section)
    if (body.theaterType !== undefined) data.theaterType = assertTheaterType(body.theaterType)
    if (body.name !== undefined) data.name = optionalString(body.name, 200)
    if (body.stageType !== undefined) data.stageType = optionalString(body.stageType, 120)
    if (body.performedAt !== undefined) data.performedAt = toDate(body.performedAt)
    if (body.endDate !== undefined) data.endDate = toDate(body.endDate)
    if (body.location !== undefined) data.location = optionalString(body.location)
    if (body.channel !== undefined) data.channel = optionalString(body.channel)
    if (body.note !== undefined) data.note = optionalString(body.note, 1000)
    if (body.setlistId !== undefined) data.setlistId = toId(body.setlistId, 'setlistId')
    if (body.setlistLabel !== undefined) data.setlistLabel = optionalString(body.setlistLabel, 200)
    if (body.sortOrder !== undefined) {
      data.sortOrder = Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 0
    }
    if (body.isPublished !== undefined) data.isPublished = Boolean(body.isPublished)

    if (Array.isArray(body.songs)) {
      const songs = await resolveSongs(parseSongs(body.songs))
      await prisma.performanceSong.deleteMany({ where: { performanceId: id } })
      data.songs = { create: songs.map((s, i) => ({ songId: s.songId, role: s.role, sortOrder: i })) }
    }

    if (Array.isArray(body.members)) {
      const members = await resolveMembers(parseMembers(body.members))
      await prisma.performanceMember.deleteMany({ where: { performanceId: id } })
      data.members = { create: members.map((m) => ({ memberId: m.memberId })) }
    }

    const updated = await prisma.performance.update({ where: { id }, data, include: detailInclude })
    res.json(updated)
  }),
)

// DELETE /api/admin/performance/:id
adminPerformanceRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(pathParam(req.params.id))
    if (!Number.isInteger(id)) throw new ApiError(400, 'ID tidak valid')
    await prisma.performance.delete({ where: { id } })
    res.status(204).end()
  }),
)
