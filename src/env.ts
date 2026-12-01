import 'dotenv/config'

function required(key: string): string {
  const value = process.env[key]
  if (!value) throw new Error(`Environment variable ${key} belum diset`)
  return value
}

const nodeEnv = process.env.NODE_ENV ?? 'development'
const isProd = nodeEnv === 'production'

export const env = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  corsOrigins: (process.env.CORS_ORIGIN ?? '*')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Kunci penandatangan token sesi login (HMAC). Wajib di production:
  // dipakai untuk menandatangani & memverifikasi token sesi admin.
  sessionSecret: process.env.SESSION_SECRET ?? (isProd ? required('SESSION_SECRET') : 'dev-session-secret-change-me'),
}
