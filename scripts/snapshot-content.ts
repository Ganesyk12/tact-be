/**
 * Mengambil konten dari aplikasi Vue (fanbase-project/src/data/*.ts)
 * lalu menyimpannya sebagai snapshot JSON untuk proses seed database.
 *
 * Jalankan ulang setiap kali konten di fanbase-project berubah:
 *   bun run content:snapshot
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { articles } from '../../fanbase-project/src/data/news.ts'
import { profile, galleryCategories, galleryTotal } from '../../fanbase-project/src/data/profile.ts'
import { games, videos, books, archivePdfs } from '../../fanbase-project/src/data/corner.ts'
import { timelineEvents } from '../../fanbase-project/src/data/timeline.ts'
import { fanbaseHashtags, hashtags, nav, site, socials } from '../../fanbase-project/src/data/site.ts'
import { botResponses } from '../../fanbase-project/src/data/bot.ts'
import { parseIdDate } from '../prisma/lib/parse.ts'

const ROOT = path.resolve(import.meta.dir, '..')
const OUT_DIR = path.join(ROOT, 'prisma/data')
const OUT_FILE = path.join(OUT_DIR, 'content.json')

async function readBannedWords(): Promise<string[]> {
  const file = path.join(ROOT, '../fanbase-project/src/components/MessageWall.vue')
  const source = await readFile(file, 'utf8')
  const block = source.match(/const kataTerlarang = \[([\s\S]*?)\]/)?.[1] ?? ''
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]!)
}

async function main() {
  const footerTags = new Set(fanbaseHashtags)
  const setlists = profile.rekap.cards.map((card, index) => {
    const detail = (label: string) =>
      card.details.find((d) => d[0]?.toLowerCase().startsWith(label.toLowerCase()))?.[1]
    return {
      title: card.title,
      imageUrl: card.image,
      frontLabel: card.front,
      showCount: Number((detail('Show') ?? '').match(/\d+/)?.[0] ?? 0),
      shonichiDate: parseIdDate(detail('Shonichi') ?? ''),
      globalCenterDate: parseIdDate(detail('Global Center') ?? ''),
      sortOrder: index,
      details: card.details.map(([label, value], i) => ({ label, value, sortOrder: i })),
    }
  })

  const content = {
    site: {
      ...site,
      heroVideoUrl: null,
      heroCaption: `${site.member} · ${site.team} · 2026`,
      birthdayAt: '2027-02-16T00:00:00+07:00',
      calendarEmbedUrl:
        'https://calendar.google.com/calendar/embed?src=trishalandd%40gmail.com&ctz=Asia%2FJakarta&mode=MONTH',
    },
    nav,
    socials,
    hashtags: hashtags.map((h, i) => ({
      tag: h.tag,
      description: h.desc,
      searchQuery: h.query ?? null,
      showInFooter: footerTags.has(h.tag),
      sortOrder: i,
    })),
    profile: {
      bio: profile.bio,
      biodata: profile.biodata,
      funfacts: profile.funfacts,
      journey: profile.journey,
      rekapStats: profile.rekap.stats,
      setlists,
      heroSlides: profile.heroSlides,
    },
    timeline: timelineEvents,
    news: articles,
    corner: { games, videos, books, archivePdfs },
    gallery: { categories: galleryCategories, total: galleryTotal },
    bot: botResponses,
    bannedWords: await readBannedWords(),
  }

  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(OUT_FILE, JSON.stringify(content, null, 2) + '\n')
  console.log(
    `snapshot ditulis: prisma/data/content.json ` +
      `(${articles.length} berita, ${timelineEvents.length} timeline, ${setlists.length} setlist, ` +
      `${Object.keys(botResponses).length} jawaban bot, ${content.bannedWords.length} kata terlarang)`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
