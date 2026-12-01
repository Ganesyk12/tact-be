// Konfigurasi Prisma 7
import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    // Tanpa folder migrations: schema disinkronkan dengan `prisma db push`.
    seed: 'bun prisma/seed.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
})
