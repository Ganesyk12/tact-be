import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { env } from './env.ts'

const createClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.databaseUrl }),
    log: env.isProd ? ['error'] : ['warn', 'error'],
  })

// Reuse satu instance saat hot-reload di development
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma = globalForPrisma.prisma ?? createClient()

if (!env.isProd) globalForPrisma.prisma = prisma
