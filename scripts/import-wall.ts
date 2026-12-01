/**
 * Import pesan dinding dari JSON (hasil export lama), menggantikan isi tabel.
 *
 *   bun run scripts/import-wall.ts [path-json]
 *
 * Default: ../fanbase-project/dist-ssr/message.json
 * Format tiap entri: { tanggal, nama, pesan }
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

type LegacyMessage = { tanggal?: string; nama: string; pesan: string }

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL belum diset')

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
const ROOT = path.resolve(import.meta.dir, '..')
const file = process.argv[2] ?? path.join(ROOT, '..', 'fanbase-project', 'dist-ssr', 'message.json')

async function main() {
  const raw = await readFile(file, 'utf8')
  const rows = JSON.parse(raw) as LegacyMessage[]
  if (!Array.isArray(rows)) throw new Error('JSON harus berupa array')

  const data = rows
    .filter((r) => r?.nama?.trim() && r?.pesan?.trim())
    .map((r) => {
      const at = r.tanggal ? new Date(r.tanggal) : null
      const valid = at && !Number.isNaN(at.getTime()) ? at : null
      return {
        name: r.nama.trim(),
        message: r.pesan.trim(),
        status: 'approved',
        createdAt: valid ?? new Date(),
        approvedAt: valid ?? new Date(),
      }
    })

  const deleted = await prisma.wallMessage.deleteMany()
  await prisma.wallMessage.createMany({ data })

  console.log(`Sumber: ${file}`)
  console.log(`Terhapus: ${deleted.count} · Dimasukkan: ${data.length}`)
  console.table({ wall: await prisma.wallMessage.count() })
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err)
    await prisma.$disconnect()
    process.exit(1)
  })
