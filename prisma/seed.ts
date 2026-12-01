/**
 * Seed database dari snapshot konten (prisma/data/content.json).
 * Idempoten: seluruh tabel konten dikosongkan lebih dulu, lalu diisi ulang.
 *
 *   bun run db:seed
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password.ts'
import { parseEventLine, parseIdDate, slugify } from './lib/parse.ts'

type Content = {
  site: Record<string, any>
  nav: { label: string; to: string }[]
  socials: { label: string; url: string; icon: string }[]
  hashtags: {
    tag: string
    description: string
    searchQuery: string | null
    showInFooter: boolean
    sortOrder: number
  }[]
  profile: {
    bio: string[]
    biodata: { icon: string; label: string }[]
    funfacts: string[]
    journey: { year: string; title: string; image: string; text: string }[]
    rekapStats: { label: string; value: number }[]
    setlists: {
      title: string
      imageUrl: string
      frontLabel: string
      showCount: number
      shonichiDate: string | null
      globalCenterDate: string | null
      sortOrder: number
      details: { label: string; value: string; sortOrder: number }[]
    }[]
    heroSlides: { label: string; title: string; lines: string[]; image: string }[]
  }
  timeline: { title: string; desc: string; img: string }[]
  news: {
    slug: string
    n: number
    title: string
    date: string
    tag: string
    image: string
    excerpt: string
    body: string[]
  }[]
  corner: {
    games: { title: string; image: string; href: string; desc: string }[]
    videos: string[]
    books: { image: string; url: string }[]
    archivePdfs: { key: string; label: string; file: string }[]
  }
  gallery: {
    categories: { key: string; label: string; photos: number[] }[]
    total: number
  }
  bot: Record<string, string>
  bannedWords: string[]
}

type Rekap = {
  categories: {
    key: string
    label: string
    description?: string
    sourcePdf?: string
    sortOrder: number
  }[]
  members: string[]
  performances: {
    category: string
    section?: string
    name?: string | null
    stageType?: string | null
    performedAt?: string | null
    endDate?: string | null
    location?: string | null
    channel?: string | null
    setlist?: string | null
    sortOrder?: number
    sourceNo?: number
    with?: string[]
    songs?: { title: string; role: string }[]
  }[]
}

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL belum diset')

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
const ROOT = path.resolve(import.meta.dir, '..')

function toDate(value: string | null): Date | null {
  return value ? new Date(value) : null
}

// Label semantik karena sumber data hanya menyimpan ikon + nilai.
const BIODATA_LABELS = [
  'Tanggal lahir',
  'Tinggi badan',
  'Golongan darah',
  'Domisili',
  'Zodiak',
  'Hobi',
]

async function resetContent() {
  // Catatan: `wall_messages` SENGAJA tidak dihapus.
  // Pesan dinding = data dinamis dari pengguna, bukan konten seed.
  // Kalau tabelnya kosong, contoh pesan dibuat di bawah.
  await prisma.$transaction([
    prisma.performanceSong.deleteMany(),
    prisma.performanceMember.deleteMany(),
    prisma.performance.deleteMany(),
    prisma.song.deleteMany(),
    prisma.member.deleteMany(),
    // Event dulu (FK ke rekap_categories), baru kategori-nya.
    prisma.event.deleteMany(),
    prisma.rekapCategory.deleteMany(),
    prisma.newsParagraph.deleteMany(),
    prisma.newsPost.deleteMany(),
    prisma.newsTag.deleteMany(),
    prisma.setlistDetail.deleteMany(),
    prisma.setlist.deleteMany(),
    prisma.rekapStat.deleteMany(),
    prisma.timelineEvent.deleteMany(),
    prisma.funfact.deleteMany(),
    prisma.biodataItem.deleteMany(),
    prisma.profileBio.deleteMany(),
    prisma.journeyMilestone.deleteMany(),
    prisma.gameScore.deleteMany(),
    prisma.game.deleteMany(),
    prisma.video.deleteMany(),
    prisma.book.deleteMany(),
    prisma.archiveFile.deleteMany(),
    prisma.galleryPhoto.deleteMany(),
    prisma.galleryCategory.deleteMany(),
    prisma.botAnswer.deleteMany(),
    prisma.bannedWord.deleteMany(),
    prisma.hashtag.deleteMany(),
    prisma.socialLink.deleteMany(),
    prisma.navItem.deleteMany(),
    prisma.siteSetting.deleteMany(),
  ])
}

async function main() {
  const raw = await readFile(path.join(ROOT, 'prisma/data/content.json'), 'utf8')
  const content = JSON.parse(raw) as Content

  await resetContent()

  const s = content.site
  await prisma.siteSetting.create({
    data: {
      id: 1,
      brand: s.brand,
      domain: s.domain,
      tagline: s.tagline,
      memberName: s.member,
      memberShort: s.memberShort,
      generation: s.generation,
      team: s.team,
      heroVideoUrl: s.heroVideoUrl,
      heroCaption: s.heroCaption,
      birthdayAt: new Date(s.birthdayAt),
      calendarEmbedUrl: s.calendarEmbedUrl,
    },
  })

  await prisma.navItem.createMany({
    data: content.nav.map((item, i) => ({ label: item.label, path: item.to, sortOrder: i })),
  })

  await prisma.socialLink.createMany({
    data: content.socials.map((item, i) => ({
      label: item.label,
      url: item.url,
      iconUrl: item.icon,
      sortOrder: i,
    })),
  })

  await prisma.hashtag.createMany({
    data: content.hashtags.map((h) => ({
      tag: h.tag,
      description: h.description,
      searchQuery: h.searchQuery,
      showInFooter: h.showInFooter,
      sortOrder: h.sortOrder,
    })),
  })

  await prisma.profileBio.createMany({
    data: content.profile.bio.map((body, i) => ({ body, sortOrder: i })),
  })

  await prisma.biodataItem.createMany({
    data: content.profile.biodata.map((item, i) => ({
      label: BIODATA_LABELS[i] ?? `Info ${i + 1}`,
      value: item.label,
      icon: item.icon,
      sortOrder: i,
    })),
  })

  await prisma.funfact.createMany({
    data: content.profile.funfacts.map((body, i) => ({ body, sortOrder: i })),
  })

  await prisma.journeyMilestone.createMany({
    data: content.profile.journey.map((item, i) => ({
      year: item.year,
      title: item.title,
      body: item.text,
      imageUrl: item.image,
      sortOrder: i,
    })),
  })

  // ---- Master kategori event ----
  // Pakai tabel yang sama dengan kategori rekap (rekap_categories) dengan
  // penanda scope = "event", supaya tidak ada tabel master terpisah.
  const eventCategoryLabels = [...new Set(content.profile.heroSlides.map((s) => s.label))]
  const EVENT_CATEGORY_DESCRIPTIONS: Record<string, string> = {
    'Video Call': 'Video call / video message untuk fans.',
    'Meet & Greet': 'Pertemuan fans (MNG) bersama Trisha.',
    '2-Shot': 'Sesi foto berdua dengan Trisha.',
  }

  const eventCategoryIds = new Map<string, number>()
  for (const [i, label] of eventCategoryLabels.entries()) {
    const key = slugify(label)
    const created = await prisma.rekapCategory.upsert({
      where: { key },
      update: {
        label,
        description: EVENT_CATEGORY_DESCRIPTIONS[label] ?? null,
        scope: 'event',
        sortOrder: 100 + i,
      },
      create: {
        key,
        label,
        description: EVENT_CATEGORY_DESCRIPTIONS[label] ?? null,
        scope: 'event',
        sortOrder: 100 + i,
      },
    })
    eventCategoryIds.set(label, created.id)
  }

  const events = content.profile.heroSlides.flatMap((slide) =>
    slide.lines.map((line) => {
      const { startsAt, endsAt } = parseEventLine(line)
      return {
        categoryId: eventCategoryIds.get(slide.label)!,
        title: slide.title,
        imageUrl: slide.image,
        startsAt: startsAt ? new Date(startsAt) : null,
        endsAt: endsAt ? new Date(endsAt) : null,
      }
    }),
  )
  await prisma.event.createMany({ data: events })

  await prisma.rekapStat.createMany({
    data: content.profile.rekapStats.map((stat, i) => ({
      label: stat.label,
      value: stat.value,
      sortOrder: i,
    })),
  })

  for (const setlist of content.profile.setlists) {
    await prisma.setlist.create({
      data: {
        title: setlist.title,
        imageUrl: setlist.imageUrl,
        frontLabel: setlist.frontLabel,
        showCount: setlist.showCount,
        shonichiDate: setlist.shonichiDate ? new Date(setlist.shonichiDate) : null,
        globalCenterDate: setlist.globalCenterDate ? new Date(setlist.globalCenterDate) : null,
        sortOrder: setlist.sortOrder,
        details: { create: setlist.details },
      },
    })
  }

  // ---- Rekap Trishaland (dari public/pdf → prisma/data/rekap.json) ----
  const rekapRaw = await readFile(path.join(ROOT, 'prisma/data/rekap.json'), 'utf8')
  const rekap = JSON.parse(rekapRaw) as Rekap

  const rekapCategoryIds = new Map<string, number>()
  for (const cat of rekap.categories) {
    const created = await prisma.rekapCategory.create({
      data: {
        key: cat.key,
        label: cat.label,
        description: cat.description ?? null,
        sourcePdf: cat.sourcePdf ?? null,
        sortOrder: cat.sortOrder,
      },
    })
    rekapCategoryIds.set(cat.key, created.id)
  }

  await prisma.member.createMany({ data: rekap.members.map((name) => ({ name })) })
  const memberIds = new Map((await prisma.member.findMany()).map((m) => [m.name, m.id]))

  const songTitles = [
    ...new Set(rekap.performances.flatMap((p) => (p.songs ?? []).map((s) => s.title))),
  ]
  const songIds = new Map<string, number>()
  for (const title of songTitles) {
    const created = await prisma.song.create({ data: { title } })
    songIds.set(title, created.id)
  }

  // Beberapa setlist di PDF memakai singkatan; petakan ke judul lengkap.
  const SETLIST_ALIASES: Record<string, string> = {
    ramune: 'Cara Meminum Ramune',
    cmr: 'Cara Meminum Ramune',
    'kira kira girls': 'Kira kira girls',
    twt: 'Sambil Menggandeng Erat Tanganku',
    rkj: 'Renai Kinshi Jourei',
  }
  const setlistsByKey = new Map(
    (await prisma.setlist.findMany()).map((s) => [s.title.toLowerCase(), s.id]),
  )
  // Setlist yang belum ada di data profil tapi muncul di rekap
  for (const title of ['Renai Kinshi Jourei']) {
    if (!setlistsByKey.has(title.toLowerCase())) {
      const created = await prisma.setlist.create({ data: { title } })
      setlistsByKey.set(created.title.toLowerCase(), created.id)
    }
  }
  const resolveSetlist = (raw?: string | null): number | null => {
    if (!raw) return null
    const key = raw.toLowerCase()
    const target = SETLIST_ALIASES[key] ?? raw
    return setlistsByKey.get(target.toLowerCase()) ?? null
  }

  for (const perf of rekap.performances) {
    await prisma.performance.create({
      data: {
        categoryId: rekapCategoryIds.get(perf.category)!,
        section: perf.section ?? null,
        name: perf.name ?? null,
        stageType: perf.stageType ?? null,
        performedAt: perf.performedAt ? new Date(perf.performedAt) : null,
        endDate: perf.endDate ? new Date(perf.endDate) : null,
        location: perf.location ?? null,
        channel: perf.channel ?? null,
        sortOrder: perf.sortOrder ?? 0,
        setlistId: resolveSetlist(perf.setlist),
        setlistLabel: perf.setlist ?? null,
        songs: perf.songs?.length
          ? {
              create: perf.songs.map((song, i) => ({
                songId: songIds.get(song.title)!,
                role: song.role,
                sortOrder: i,
              })),
            }
          : undefined,
        members: perf.with?.length
          ? { create: perf.with.map((name) => ({ memberId: memberIds.get(name)! })) }
          : undefined,
      },
    })
  }

  await prisma.timelineEvent.createMany({
    data: content.timeline.map((item, i) => {
      const bold = item.desc.match(/<b>(.*?)<\/b>/)?.[1] ?? ''
      return {
        title: item.title,
        descHtml: item.desc,
        eventDate: toDate(parseIdDate(bold)),
        imageUrl: item.img,
        sortOrder: i,
      }
    }),
  })

  // ---- Relasi timeline -> performance ----
  // Momen timeline biasanya berpadanan dengan satu baris rekap pada tanggal
  // yang sama. Pencocokan:
  //   1. tanggal cocok dengan tepat satu performance  -> langsung ditautkan
  //   2. tanggal cocok beberapa performance            -> pilih yang judulnya
  //      paling mirip (mis. "Center Aitakatta" -> setlist "Aitakatta")
  // Kalau tetap ambigu, tidak ditautkan (bisa dirangkai manual dari admin).
  const TIMELINE_STOPWORDS = new Set([
    'shonichi',
    'center',
    'first',
    'second',
    'third',
    'event',
    'mng',
    'mv',
    'birthday',
    'trisha',
    'announcement',
    'anniv',
    'debut',
    'festival',
    'gen',
  ])

  const tokenize = (value: string): string[] =>
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !TIMELINE_STOPWORDS.has(t))

  const perfIdsByDate = new Map<string, number[]>()
  for (const perf of await prisma.performance.findMany({ select: { id: true, performedAt: true } })) {
    if (!perf.performedAt) continue
    const key = perf.performedAt.toISOString().slice(0, 10)
    perfIdsByDate.set(key, [...(perfIdsByDate.get(key) ?? []), perf.id])
  }

  let linkedTimeline = 0
  for (const tl of await prisma.timelineEvent.findMany({ where: { performanceId: null } })) {
    if (!tl.eventDate) continue
    const day = tl.eventDate.toISOString().slice(0, 10)
    const candidateIds = perfIdsByDate.get(day) ?? []
    if (!candidateIds.length) continue

    let targetId: number | null = null

    if (candidateIds.length === 1) {
      targetId = candidateIds[0] ?? null
    } else {
      const candidates = await prisma.performance.findMany({
        where: { id: { in: candidateIds } },
        select: { id: true, name: true, stageType: true, setlistLabel: true },
      })
      const titleTokens = tokenize(tl.title)
      let best: { id: number; score: number } | null = null
      let tied = false
      for (const cand of candidates) {
        const labels = tokenize([cand.name, cand.stageType, cand.setlistLabel].filter(Boolean).join(' '))
        const score = titleTokens.filter((tok) => labels.includes(tok)).length
        if (!best || score > best.score) {
          best = { id: cand.id, score }
          tied = false
        } else if (score === best.score) {
          tied = true
        }
      }
      if (best && best.score > 0 && !tied) targetId = best.id
    }

    if (!targetId) continue
    await prisma.timelineEvent.update({
      where: { id: tl.id },
      data: { performanceId: targetId },
    })
    linkedTimeline++
  }

  // ---- Relasi event -> performance ----
  // Event hero (MNG / 2-shot / video call) dicocokkan ke performance dengan
  // tanggal & nama yang sama persis. Sisa event dibiarkan null dan bisa
  // ditautkan manual dari dashboard admin.
  let linkedEvent = 0
  for (const ev of await prisma.event.findMany({ where: { performanceId: null } })) {
    if (!ev.startsAt) continue
    const day = ev.startsAt.toISOString().slice(0, 10)
    const candidates = await prisma.performance.findMany({
      where: { performedAt: { gte: new Date(`${day}T00:00:00Z`), lt: new Date(`${day}T23:59:59Z`) } },
      select: { id: true, name: true },
    })
    const exact = candidates.find((p) => p.name && ev.title.includes(p.name))
    const target = exact ?? (candidates.length === 1 ? candidates[0] : null)
    if (!target) continue
    await prisma.event.update({ where: { id: ev.id }, data: { performanceId: target.id } })
    linkedEvent++
  }

  // Tag berita unik dari artikel
  const tagLabels = [...new Set(content.news.map((a) => a.tag))]
  const tagIds = new Map<string, number>()
  for (const label of tagLabels) {
    const tag = await prisma.newsTag.create({
      data: { slug: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label },
    })
    tagIds.set(label, tag.id)
  }

  for (const article of content.news) {
    await prisma.newsPost.create({
      data: {
        slug: article.slug,
        title: article.title,
        excerpt: article.excerpt,
        coverUrl: article.image,
        tagId: tagIds.get(article.tag) ?? null,
        publishedAt: toDate(parseIdDate(article.date)) ?? new Date('2026-01-01'),
        displayNumber: article.n,
        paragraphs: {
          create: article.body.map((body, i) => ({ body, sortOrder: i })),
        },
      },
    })
  }

  const gameIds = new Map<string, number>()
  for (const [i, game] of content.corner.games.entries()) {
    const slug = game.href.split('/').filter(Boolean).pop() ?? `game-${i}`
    const created = await prisma.game.create({
      data: {
        slug,
        title: game.title,
        description: game.desc,
        imageUrl: game.image,
        routePath: game.href,
        sortOrder: i,
      },
    })
    gameIds.set(slug, created.id)
  }

  await prisma.video.createMany({
    data: content.corner.videos.map((youtubeId, i) => ({ youtubeId, sortOrder: i })),
  })

  await prisma.book.createMany({
    data: content.corner.books.map((book, i) => ({
      coverUrl: book.image,
      fileUrl: book.url,
      sortOrder: i,
    })),
  })

  await prisma.archiveFile.createMany({
    data: content.corner.archivePdfs.map((item, i) => ({
      key: item.key,
      label: item.label,
      fileUrl: item.file,
      sortOrder: i,
      categoryId: rekapCategoryIds.get(item.key) ?? null,
    })),
  })

  for (const [i, category] of content.gallery.categories.entries()) {
    const created = await prisma.galleryCategory.create({
      data: { key: category.key, label: category.label, sortOrder: i },
    })
    await prisma.galleryPhoto.createMany({
      data: category.photos.map((n) => ({
        categoryId: created.id,
        fileUrl: `/images/galeri${n}.webp`,
        sortOrder: n,
      })),
    })
  }

  await prisma.botAnswer.createMany({
    data: Object.entries(content.bot).map(([question, answer], i) => ({
      question,
      answer,
      priority: i,
    })),
  })

  await prisma.bannedWord.createMany({
    data: content.bannedWords.map((word) => ({ word })),
  })

  // Contoh pesan dinding (approved) untuk uji tampilan.
  // Hanya dibuat kalau tabel masih kosong — pesan asli dari pengguna /
  // hasil `bun run wall:import` tidak boleh ditimpa.
  if ((await prisma.wallMessage.count()) === 0) {
    await prisma.wallMessage.createMany({
      data: [
        {
          name: 'Trishalover',
          message: 'Semangat terus Trisha! Kami selalu dukung dari jauh 💖',
          status: 'approved',
          approvedAt: new Date(),
        },
        {
          name: 'ShaFan',
          message: 'Karya lukisanmu keren banget, ditunggu karya berikutnya!',
          status: 'approved',
          approvedAt: new Date(),
        },
        {
          name: 'TACT Team',
          message: 'Selamat ulang tahun Trisha! Keep shining ✨',
          status: 'approved',
          approvedAt: new Date(),
        },
      ],
    })
  }

  // Contoh leaderboard
  const monopoli = gameIds.get('monopoli')
  if (monopoli) {
    await prisma.gameScore.createMany({
      data: [
        { gameId: monopoli, playerName: 'Alya', score: 9800 },
        { gameId: monopoli, playerName: 'Rian', score: 7450 },
        { gameId: monopoli, playerName: 'Nadia', score: 6120 },
      ],
    })
  }

  // ---- Akun admin dummy untuk login dashboard ----
  // Kredensial di-hardcode di sini (bukan di .env) supaya tidak bocor lewat
  // konfigurasi environment. Ganti password-nya dengan:
  //   bun run db:seed:admin -- set-password <email> <password>
  // atau dari dashboard admin (menu akun -> Ubah Password).
  const dummyAdmins = [
    { email: 'admin@tact.id', password: 'tact12345', role: 'admin' },
    { email: 'editor@tact.id', password: 'tact12345', role: 'editor' },
  ]

  for (const dummy of dummyAdmins) {
    const existing = await prisma.admin.findUnique({ where: { email: dummy.email } })
    if (existing) {
      // Akun sudah ada -> jangan sentuh passwordnya (bisa sudah diganti user).
      await prisma.admin.update({ where: { id: existing.id }, data: { role: dummy.role } })
      continue
    }
    await prisma.admin.create({
      data: {
        email: dummy.email,
        passwordHash: await hashPassword(dummy.password),
        role: dummy.role,
      },
    })
  }

  const counts = {
    nav: await prisma.navItem.count(),
    hashtag: await prisma.hashtag.count(),
    news: await prisma.newsPost.count(),
    timeline: await prisma.timelineEvent.count(),
    setlist: await prisma.setlist.count(),
    gallery: await prisma.galleryPhoto.count(),
    bot: await prisma.botAnswer.count(),
    bannedWord: await prisma.bannedWord.count(),
    wall: await prisma.wallMessage.count(),
    performance: await prisma.performance.count(),
    song: await prisma.song.count(),
    member: await prisma.member.count(),
  }
  console.table(counts)
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (err) => {
    console.error(err)
    await prisma.$disconnect()
    process.exit(1)
  })
