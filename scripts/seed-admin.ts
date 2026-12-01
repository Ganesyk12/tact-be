/**
 * Kelola akun admin (login dashboard).
 *
 *   bun run db:seed:admin -- list
 *   bun run db:seed:admin -- create <email> <password> [admin|editor]
 *   bun run db:seed:admin -- set-password <email> <password>
 *   bun run db:seed:admin -- set-role <email> <admin|editor>
 *   bun run db:seed:admin -- remove <email>
 *
 * Shortcut (tanpa subcommand): bun run db:seed:admin -- <email> <password> [role]
 *   -> sama seperti "create" (upsert).
 *
 * Password di-hash dengan scrypt (src/lib/password.ts).
 */
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password.ts'

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL belum diset')

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })

const MIN_PASSWORD = 8
const ROLES = ['admin', 'editor'] as const
type Role = (typeof ROLES)[number]

const args = process.argv.slice(2)
const command = args[0] && !args[0].includes('@') ? args[0] : 'create'
const rest = args[0] && !args[0].includes('@') ? args.slice(1) : args

function usage(): never {
  console.log(`Kelola akun admin TACT.id

  bun run db:seed:admin -- list
  bun run db:seed:admin -- create <email> <password> [${ROLES.join('|')}]
  bun run db:seed:admin -- set-password <email> <password>
  bun run db:seed:admin -- set-role <email> <${ROLES.join('|')}>
  bun run db:seed:admin -- remove <email>
`)
  process.exit(1)
}

function normalizeEmail(value: string | undefined): string {
  const email = (value ?? '').trim().toLowerCase()
  if (!email || !email.includes('@')) {
    console.error('Email tidak valid')
    usage()
  }
  return email
}

function checkPassword(value: string | undefined): string {
  const password = value ?? ''
  if (password.length < MIN_PASSWORD) {
    console.error(`Password minimal ${MIN_PASSWORD} karakter`)
    process.exit(1)
  }
  return password
}

function normalizeRole(value: string | undefined): Role {
  const role = (value ?? 'admin').trim().toLowerCase()
  if (!ROLES.includes(role as Role)) {
    console.error(`Role harus salah satu dari: ${ROLES.join(', ')}`)
    process.exit(1)
  }
  return role as Role
}

switch (command) {
  case 'list': {
    const admins = await prisma.admin.findMany({ orderBy: { id: 'asc' } })
    console.table(
      admins.map((a) => ({
        id: a.id,
        email: a.email,
        role: a.role,
        dibuat: a.createdAt.toISOString().slice(0, 10),
      })),
    )
    console.log(`Total: ${admins.length} akun`)
    break
  }

  case 'create': {
    const email = normalizeEmail(rest[0])
    const password = checkPassword(rest[1])
    const role = normalizeRole(rest[2])
    const passwordHash = await hashPassword(password)

    const admin = await prisma.admin.upsert({
      where: { email },
      update: { passwordHash, role },
      create: { email, passwordHash, role },
    })
    console.log(`[admin] akun disimpan: ${admin.email} (role: ${admin.role})`)
    break
  }

  case 'set-password': {
    const email = normalizeEmail(rest[0])
    const password = checkPassword(rest[1])
    const admin = await prisma.admin.findUnique({ where: { email } })
    if (!admin) {
      console.error(`[admin] akun "${email}" tidak ditemukan`)
      process.exit(1)
    }
    await prisma.admin.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(password) },
    })
    console.log(`[admin] password diperbarui: ${admin.email}`)
    break
  }

  case 'set-role': {
    const email = normalizeEmail(rest[0])
    const role = normalizeRole(rest[1])
    const admin = await prisma.admin.findUnique({ where: { email } })
    if (!admin) {
      console.error(`[admin] akun "${email}" tidak ditemukan`)
      process.exit(1)
    }
    await prisma.admin.update({ where: { id: admin.id }, data: { role } })
    console.log(`[admin] role diperbarui: ${admin.email} -> ${role}`)
    break
  }

  case 'remove': {
    const email = normalizeEmail(rest[0])
    const admin = await prisma.admin.findUnique({ where: { email } })
    if (!admin) {
      console.error(`[admin] akun "${email}" tidak ditemukan`)
      process.exit(1)
    }
    await prisma.admin.delete({ where: { id: admin.id } })
    console.log(`[admin] akun dihapus: ${email}`)
    break
  }

  default:
    usage()
}

await prisma.$disconnect()
