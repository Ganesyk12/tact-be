/**
 * Sinkronisasi event → performance.
 *
 * Satu kategori event (video-call, meet-greet, 2-shot, ...) dipetakan menjadi
 * SATU baris performance (kartu master). Semua event pada kategori tersebut
 * ditautkan ke performance itu sebagai sesi/jadwal (one-to-many).
 *
 * Aturan field (sesuai permintaan):
 *   performance.section     = key kategori event
 *   performance.name        = title event pertama
 *   performance.performedAt = startsAt event pertama
 *   performance.endDate     = null (end date per sesi ada di events.endsAt)
 *   performance.note        = key kategori event (dipakai filter di AboutView)
 *
 * Jalankan:
 *   bun run scripts/sync-event-performances.ts
 *
 * Script idempoten: aman dijalankan berulang.
 */
import { prisma } from '../src/prisma.ts'

async function main() {
  const categories = await prisma.rekapCategory.findMany({
    where: { scope: 'event' },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  })

  if (!categories.length) {
    console.log('Tidak ada kategori event.')
    return
  }

  for (const category of categories) {
    if (!category.key) {
      console.log(`- ${category.label}: dilewati (key kosong)`)
      continue
    }

    const events = await prisma.event.findMany({
      where: { categoryId: category.id },
      orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      select: { id: true, title: true, startsAt: true },
    })

    if (!events.length) {
      console.log(`- ${category.label}: belum ada event, dilewati`)
      continue
    }

    const first = events.find((event) => event.startsAt) ?? events[0]!

    const data = {
      categoryId: category.id,
      section: category.key,
      name: first.title,
      performedAt: first.startsAt,
      endDate: null,
      note: category.key,
      sortOrder: category.sortOrder,
      isPublished: true,
    }

    const existing = await prisma.performance.findFirst({
      where: { categoryId: category.id, note: category.key },
      select: { id: true },
    })

    const performance = existing
      ? await prisma.performance.update({ where: { id: existing.id }, data })
      : await prisma.performance.create({ data })

    const linked = await prisma.event.updateMany({
      where: { categoryId: category.id },
      data: { performanceId: performance.id },
    })

    console.log(
      `- ${category.label}: performance #${performance.id} (${events.length} event, ${linked.count} ditautkan)`,
    )
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })