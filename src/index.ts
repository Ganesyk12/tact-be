import { createApp } from './app.ts'
import { env } from './env.ts'
import { prisma } from './prisma.ts'

const app = createApp()

const server = app.listen(env.port, () => {
  console.log(`TACT.id API berjalan di http://localhost:${env.port} (${env.nodeEnv})`)
})

async function shutdown(signal: string) {
  console.log(`\n${signal} diterima, mematikan server...`)
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
  // Paksa berhenti kalau koneksi menggantung
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
